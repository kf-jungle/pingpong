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
import com.pingpong.api.room.HostCommands;
import com.pingpong.api.room.RoomParticipantResponse;
import com.pingpong.api.room.RoomParticipation;
import com.pingpong.api.websocket.ClientCommands;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.function.BiFunction;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** 방을 만들고, 들을 언어를 바꾸고, 친구를 부르고, 방장이 방을 관리하는 명령. 남에게 영향을 주면 보여 주고 확인을 받는다. */
@Service
class SharedCommands {

    /** 명령을 해석한 뒤에 이어 부른다. 둘을 합쳐 워커가 기다리는 10초를 넘기지 않게 짧게 둔다. */
    private static final Duration DRAFT_TIMEOUT = Duration.ofSeconds(4);

    /** 한 번에 보여 줄 친구 수. 더 많으면 이름으로 찾는다. */
    private static final int MAX_SHOWN_FRIENDS = 5;

    private record ListenArgs(Lang listenLang) {}

    private record Friend(String nickname, String tag) {}

    /**
     * @param changesInvite 게스트라서 내보내면 초대 링크와 방 코드도 바뀐다.
     */
    private record Removal(String participantId, String nickname, boolean changesInvite) {}

    private record GameChange(@Nullable String oldGame, String newGame) {}

    private final CommandReplies replies;
    private final RoomDraftService drafts;
    private final AiQuota quota;
    private final ClientCommands screen;
    private final RoomParticipation participation;
    private final RoomFriendInvites friends;
    private final HostCommands host;
    private final boolean friendInviteOn;

    SharedCommands(
            CommandReplies replies,
            RoomDraftService drafts,
            AiQuota quota,
            ClientCommands screen,
            RoomParticipation participation,
            RoomFriendInvites friends,
            HostCommands host,
            // 받은 초대 카드로 방에 들어가는 API(R139, R140)가 생기면 켠다.
            @Value("${pingpong.friend-invite-command.enabled:false}") boolean friendInviteOn) {
        this.replies = replies;
        this.drafts = drafts;
        this.quota = quota;
        this.screen = screen;
        this.participation = participation;
        this.friends = friends;
        this.host = host;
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
        var me = turn.me();
        // 첫 해석을 기다리는 동안 동의를 거두거나 나갔을 수 있어 보내기 바로 전에 확인한다.
        if (!participation.findAgreed(me.roomId(), Instant.now()).contains(me.participantId())) {
            return replies.fail(turn, ErrorCode.CONSENT_REQUIRED);
        }
        DraftRoomResponse draft;
        try {
            quota.use(personId);
            draft = drafts.read(sentence, DRAFT_TIMEOUT);
        } catch (ApiException ex) {
            return replies.fail(turn, ex.errorCode());
        }
        return draft.game() == null
                ? askGame(turn, "create_room", (now, game) -> confirmRoom(now, draft.playing(game)))
                : confirmRoom(turn, draft);
    }

    private Outcome askGame(Turn turn, String command, BiFunction<Turn, String, Outcome> run) {
        var games = Games.choices();
        var text = SharedCommandTexts.askGame(turn.lang());
        var choices =
                IntStream.range(0, games.size())
                        .mapToObj(it ->
                                new Numbered<>(
                                        it + 1, Games.name(games.get(it).game(), turn.lang())))
                        .toList();
        return replies.ask(
                new Question(
                        turn,
                        command,
                        text + " " + SharedCommandTexts.numbered(turn.lang(), choices),
                        text,
                        () ->
                                IntStream.range(0, games.size())
                                        .mapToObj(it ->
                                                new VoiceAnswer.Candidate(
                                                        it + 1, games.get(it).names()))
                                        .toList(),
                        numbers -> text,
                        (now, number) -> run.apply(now, games.get(number - 1).game())));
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

    /** 방장이 아니면 거절하는 답. 방장이면 비어 있다. */
    Optional<Outcome> refuseUnlessHost(Turn turn) {
        var me = turn.me();
        return participation.isHost(me.roomId(), me.participantId())
                ? Optional.empty()
                : Optional.of(failHostCommand(turn, ErrorCode.FORBIDDEN));
    }

    private Outcome failHostCommand(Turn turn, ErrorCode code) {
        return code == ErrorCode.FORBIDDEN
                ? replies.fail(turn, code, SharedCommandTexts.hostOnly(turn.lang()))
                : replies.fail(turn, code);
    }

    Outcome confirmRemoval(Turn turn, RoomParticipantResponse target) {
        // 누구인지 고르는 사이에 방장이 바뀔 수 있다.
        var refused = refuseUnlessHost(turn);
        if (refused.isPresent()) return refused.get();
        boolean guest =
                participation.findMemberId(turn.me().roomId(), target.participantId()).isEmpty();
        return replies.confirm(
                new Confirmation(turn, "remove_participant", now -> remove(now, target)),
                new Removal(target.participantId(), target.nickname(), guest),
                SharedCommandTexts.confirmRemoval(turn.lang(), target.nickname()));
    }

    private Outcome remove(Turn turn, RoomParticipantResponse target) {
        try {
            host.remove(turn.me(), target.participantId());
        } catch (ApiException ex) {
            if (ex.errorCode() != ErrorCode.NOT_FOUND) {
                return failHostCommand(turn, ex.errorCode());
            }
            return replies.finish(
                    turn,
                    VoiceCommandState.REJECTED,
                    ErrorCode.NOT_FOUND,
                    SharedCommandTexts.alreadyLeft(turn.lang(), target.nickname()));
        }
        return replies.done(
                turn,
                "remove_participant",
                null,
                SharedCommandTexts.removed(turn.lang(), target.nickname()));
    }

    Outcome changeGame(Turn turn, Optional<String> game) {
        var refused = refuseUnlessHost(turn);
        if (refused.isPresent()) return refused.get();
        return game.isPresent()
                ? confirmGame(turn, game.get())
                : askGame(turn, "change_game", this::confirmGame);
    }

    private Outcome confirmGame(Turn turn, String game) {
        var refused = refuseUnlessHost(turn);
        if (refused.isPresent()) return refused.get();
        var lang = turn.lang();
        var current = participation.findGame(turn.me().roomId());
        var name = Games.name(game, lang);
        if (current.equals(game)) {
            return replies.done(
                    turn,
                    "change_game",
                    new GameChange(game, game),
                    SharedCommandTexts.alreadyPlaying(lang, name));
        }
        var change = new GameChange(Games.supports(current, null) ? current : null, game);
        return replies.confirm(
                new Confirmation(turn, "change_game", now -> switchGame(now, change)),
                change,
                SharedCommandTexts.confirmGame(lang, name));
    }

    private Outcome switchGame(Turn turn, GameChange change) {
        try {
            host.changeGame(turn.me(), change.newGame());
        } catch (ApiException ex) {
            return failHostCommand(turn, ex.errorCode());
        }
        return replies.done(
                turn,
                "change_game",
                change,
                SharedCommandTexts.gameChanged(
                        turn.lang(), Games.name(change.newGame(), turn.lang())));
    }

    private Outcome reject(Turn turn, String text) {
        return replies.finish(turn, VoiceCommandState.REJECTED, ErrorCode.INVALID_REQUEST, text);
    }
}
