package com.pingpong.api.agent;

import com.pingpong.api.agent.PendingCommands.Confirmation;
import com.pingpong.api.agent.PendingCommands.Question;
import com.pingpong.api.agent.SharedCommandTexts.Numbered;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.friend.RoomFriendInvites;
import com.pingpong.api.game.Games;
import com.pingpong.api.profile.UserResponse;
import com.pingpong.api.room.RoomParticipation;
import com.pingpong.api.websocket.ClientCommands;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** 방을 새로 만들고, 들을 언어를 바꾸고, 친구를 부르는 명령. 남에게 영향을 주면 보여 주고 확인을 받는다. */
@Service
class SharedCommands {

    /** 명령을 해석한 뒤에 이어 부른다. 둘을 합쳐 워커가 기다리는 10초를 넘기지 않게 짧게 둔다. */
    private static final Duration DRAFT_TIMEOUT = Duration.ofSeconds(4);

    /** 한 번에 보여 줄 친구 수. 더 많으면 이름으로 찾는다. */
    private static final int MAX_SHOWN_FRIENDS = 5;

    private record ListenArgs(Lang listenLang) {}

    private record Friend(String nickname, String tag) {}

    private final CommandReplies replies;
    private final RoomDraftService drafts;
    private final AiQuota quota;
    private final ClientCommands screen;
    private final RoomParticipation participation;
    private final RoomFriendInvites friends;
    private final boolean friendInviteOn;

    SharedCommands(
            CommandReplies replies,
            RoomDraftService drafts,
            AiQuota quota,
            ClientCommands screen,
            RoomParticipation participation,
            RoomFriendInvites friends,
            // 받은 초대 카드로 방에 들어가는 API(R139, R140)가 생기면 켠다.
            @Value("${pingpong.friend-invite-command.enabled:false}") boolean friendInviteOn) {
        this.replies = replies;
        this.drafts = drafts;
        this.quota = quota;
        this.screen = screen;
        this.participation = participation;
        this.friends = friends;
        this.friendInviteOn = friendInviteOn;
    }

    /** 지금 목록에 보여 줄 슬래시 명령 */
    List<SlashCommand> available() {
        return Stream.of(SlashCommand.values())
                .filter(it -> it != SlashCommand.INVITE || friendInviteOn)
                .toList();
    }

    /** 문장으로 방 초안을 만들고, 지금 방에서 나가도 되는지 묻는다. */
    Outcome createRoom(Turn turn, String personId, String sentence) {
        DraftRoomResponse draft;
        try {
            quota.use(personId);
            draft = drafts.read(sentence, DRAFT_TIMEOUT);
        } catch (ApiException ex) {
            return replies.fail(turn, ex.errorCode());
        }
        return draft.game() == null ? askGame(turn, draft) : confirmRoom(turn, draft);
    }

    private Outcome askGame(Turn turn, DraftRoomResponse draft) {
        var games = Games.choices();
        var text = SharedCommandTexts.askGame(turn.lang());
        var choices =
                IntStream.range(0, games.size())
                        .mapToObj(it -> new Numbered<>(it + 1, games.get(it).name()))
                        .toList();
        return replies.ask(
                new Question(
                        turn,
                        "create_room",
                        text + " " + SharedCommandTexts.numbered(turn.lang(), choices),
                        text,
                        () ->
                                IntStream.range(0, games.size())
                                        .mapToObj(it ->
                                                new VoiceAnswer.Candidate(
                                                        it + 1, games.get(it).names()))
                                        .toList(),
                        numbers -> text,
                        (now, number) ->
                                confirmRoom(now, draft.playing(games.get(number - 1).game()))));
    }

    private Outcome confirmRoom(Turn turn, DraftRoomResponse draft) {
        return replies.confirm(
                new Confirmation(turn, "create_room", now -> moveToNewRoom(now, draft)),
                draft,
                SharedCommandTexts.confirmRoom(turn.lang(), draft.name(), true));
    }

    /** 방에서 나가고 새로 만드는 일은 브라우저가 한다. 입장 정보와 마이크가 그 브라우저에 있다. */
    private Outcome moveToNewRoom(Turn turn, DraftRoomResponse draft) {
        try {
            if (!screen.run(turn.me(), turn.commandId(), "create_room", draft).ok()) {
                return replies.fail(turn, ErrorCode.RESULT_UNKNOWN);
            }
        } catch (ApiException ex) {
            return replies.fail(turn, ex.errorCode());
        }
        return replies.done(turn, "create_room", draft, SharedCommandTexts.movingRoom(turn.lang()));
    }

    Outcome listen(Turn turn, Optional<Lang> lang) {
        if (lang.isPresent()) return changeListenLang(turn, lang.get());
        var text = SharedCommandTexts.askListenLang(turn.lang());
        var languages = Lang.values();
        var choices =
                IntStream.range(0, languages.length)
                        .mapToObj(it ->
                                new Numbered<>(
                                        it + 1,
                                        VoiceCommandTexts.languageName(turn.lang(), languages[it])))
                        .toList();
        return replies.ask(
                new Question(
                        turn,
                        "set_listen_lang",
                        text + " " + SharedCommandTexts.numbered(turn.lang(), choices),
                        text,
                        () ->
                                IntStream.range(0, languages.length)
                                        .mapToObj(it ->
                                                new VoiceAnswer.Candidate(
                                                        it + 1,
                                                        VoiceCommandTexts.languageNames(
                                                                languages[it])))
                                        .toList(),
                        numbers -> text,
                        (now, number) -> changeListenLang(now, languages[number - 1])));
    }

    /** 통역 설정 버튼과 같은 저장을 그 사람의 화면이 한다. */
    private Outcome changeListenLang(Turn turn, Lang listen) {
        var me = turn.me();
        var lang = turn.lang();
        if (participation
                .findListenLang(me.roomId(), me.participantId())
                .equals(Optional.of(listen))) {
            return replies.done(
                    turn,
                    "set_listen_lang",
                    null,
                    SharedCommandTexts.alreadyListening(lang, listen));
        }
        ClientCommands.Result result;
        try {
            result = screen.run(me, turn.commandId(), "set_listen_lang", new ListenArgs(listen));
        } catch (ApiException ex) {
            return replies.fail(turn, ex.errorCode());
        }
        if (!result.ok()) return replies.fail(turn, ErrorCode.RESULT_UNKNOWN);
        var text = SharedCommandTexts.listenLangChanged(lang, listen);
        return replies.done(
                turn,
                "set_listen_lang",
                null,
                text,
                Boolean.FALSE.equals(result.readAloud()) ? null : text);
    }

    /** 친구의 이름은 OpenAI 로 보내지 않는다. 글자가 다르면(“미나”와 “Mina”) 번호로 고르게 한다. */
    Outcome inviteFriend(Turn turn, Optional<String> name) {
        var lang = turn.lang();
        if (!friendInviteOn) return reject(turn, SharedCommandTexts.inviteNotReady(lang));
        var me = turn.me();
        var memberId = participation.findMemberId(me.roomId(), me.participantId());
        if (memberId.isEmpty()) {
            return replies.fail(turn, ErrorCode.FORBIDDEN, SharedCommandTexts.membersOnly(lang));
        }
        var found = friends.friends(memberId.get());
        if (found.isEmpty()) return reject(turn, SharedCommandTexts.noFriends(lang));
        var numbered =
                IntStream.range(0, found.size())
                        .mapToObj(it -> new Numbered<>(it + 1, found.get(it)))
                        .toList();
        var matched = name.map(it -> VoiceAnswer.named(it, candidates(numbered))).orElse(List.of());
        if (matched.size() == 1) return confirmInvite(turn, found.get(matched.getFirst() - 1));
        var shown = matched.isEmpty() ? numbered : pick(numbered, matched);
        return replies.ask(
                new Question(
                        turn,
                        "invite_friend",
                        askFriend(lang, shown),
                        askFriend(lang, shown),
                        () -> candidates(numbered),
                        numbers ->
                                askFriend(
                                        lang,
                                        numbers.isEmpty() ? numbered : pick(numbered, numbers)),
                        (now, number) -> confirmInvite(now, found.get(number - 1))));
    }

    private static String askFriend(Lang lang, List<Numbered<UserResponse>> shown) {
        return SharedCommandTexts.askFriend(lang)
                + " "
                + SharedCommandTexts.list(lang, shown.stream().limit(MAX_SHOWN_FRIENDS).toList());
    }

    private static List<Numbered<UserResponse>> pick(
            List<Numbered<UserResponse>> friends, List<Integer> numbers) {
        return friends.stream().filter(it -> numbers.contains(it.number())).toList();
    }

    private static List<VoiceAnswer.Candidate> candidates(List<Numbered<UserResponse>> friends) {
        return friends.stream()
                .map(it -> {
                    var friend = it.value();
                    return new VoiceAnswer.Candidate(
                            it.number(),
                            List.of(friend.nickname(), friend.nickname() + friend.tag()));
                })
                .toList();
    }

    private Outcome confirmInvite(Turn turn, UserResponse friend) {
        if (participation.isActiveMember(turn.me().roomId(), friend.userId())) {
            return reject(turn, SharedCommandTexts.alreadyHere(turn.lang(), friend.nickname()));
        }
        return replies.confirm(
                new Confirmation(turn, "invite_friend", now -> sendInvite(now, friend)),
                new Friend(friend.nickname(), friend.tag()),
                SharedCommandTexts.confirmInvite(turn.lang(), friend.nickname()));
    }

    private Outcome sendInvite(Turn turn, UserResponse friend) {
        try {
            friends.send(turn.me(), friend.userId(), turn.requestId());
        } catch (ApiException ex) {
            return replies.fail(turn, ex.errorCode(), SharedCommandTexts.inviteFailed(turn.lang()));
        }
        return replies.done(
                turn,
                "invite_friend",
                new Friend(friend.nickname(), friend.tag()),
                SharedCommandTexts.invited(turn.lang(), friend.nickname()));
    }

    private Outcome reject(Turn turn, String text) {
        return replies.finish(turn, VoiceCommandState.REJECTED, ErrorCode.INVALID_REQUEST, text);
    }
}
