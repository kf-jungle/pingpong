package com.pingpong.api.agent;

import com.pingpong.api.agent.PendingCommands.Confirmation;
import com.pingpong.api.agent.PendingCommands.Held;
import com.pingpong.api.agent.PendingCommands.Question;
import com.pingpong.api.agent.VoiceCommandInterpreter.ChangeGameCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.Command;
import com.pingpong.api.agent.VoiceCommandInterpreter.CreateRoomCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.InviteCodeCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.InviteFriendCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.ListenCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.PlayerCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.RemoveCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.TermCommand;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.glossary.RoomTermService;
import com.pingpong.api.glossary.SpokenTerms;
import com.pingpong.api.room.RoomParticipantResponse;
import com.pingpong.api.room.RoomParticipation;
import com.pingpong.api.websocket.AgentConfirm;
import com.pingpong.api.websocket.ClientCommands;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.BiFunction;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

/**
 * 방에서 말하거나 적은 명령을 해석해 실행한다. 대상이 분명하지 않으면 되묻고, 다른 사람에게 영향을 주는 명령은 확인을 받는다.
 *
 * <p>말과 글은 {@link #handle} 부터 같은 길을 간다. 다른 것은 답을 기다리는 시간과, 글이 {@code /} 로 시작하면 AI 없이 읽는 것뿐이다.
 *
 * <p>처리한 요청은 서버 메모리에 둔다. 답을 기다리는 명령은 {@link PendingCommands} 가 맡는다.
 */
@Service
class VoiceCommandService {

    private static final Logger log = LoggerFactory.getLogger(VoiceCommandService.class);

    /** 워커는 연결이 끊기면 곧바로 다시 보내지만, 사람은 연결이 돌아온 뒤에 다시 시도를 누른다. */
    private static final Duration KEEP_EVENTS = Duration.ofMinutes(10);

    /** 요청 ID 가 겹쳐도 다른 사람의 응답이 나가지 않게 사람까지 함께 본다. */
    private record Event(RoomParticipant me, String id) {}

    private record VolumeArgs(String targetParticipantId, VolumeChange.Mode mode, int value) {}

    private record MuteArgs(String targetParticipantId, boolean muted) {}

    private record OriginalArgs(Lang lang, boolean on) {}

    private record Levels(int before, int after) {}

    private record RoomCode(@Nullable String roomCode) {}

    private record TermToConfirm(
            String sourceText,
            @Nullable String oldMeaning,
            String newMeaning,
            @Nullable Map<Lang, String> translations) {}

    private record SavedTerm(String sourceText, String newMeaning) {}

    private final VoiceCommandInterpreter interpreter;
    private final SharedCommands shared;
    private final CommandReplies replies;
    private final ClientCommands screen;
    private final RoomParticipation participation;
    private final AiQuota quota;
    private final PendingCommands pending;
    private final SpokenTerms terms;
    private final RoomTermService glossary;
    private final Map<Event, CompletableFuture<Outcome>> events = new ConcurrentHashMap<>();
    private final ExecutorService background = Executors.newVirtualThreadPerTaskExecutor();
    private final ScheduledExecutorService timers =
            Executors.newSingleThreadScheduledExecutor(
                    Thread.ofPlatform().daemon().name("voice-command-timer").factory());

    VoiceCommandService(
            VoiceCommandInterpreter interpreter,
            SharedCommands shared,
            CommandReplies replies,
            ClientCommands screen,
            RoomParticipation participation,
            AiQuota quota,
            PendingCommands pending,
            SpokenTerms terms,
            RoomTermService glossary) {
        this.interpreter = interpreter;
        this.shared = shared;
        this.replies = replies;
        this.screen = screen;
        this.participation = participation;
        this.quota = quota;
        this.pending = pending;
        this.terms = terms;
        this.glossary = glossary;
    }

    @PreDestroy
    void stop() {
        timers.shutdownNow();
        background.shutdownNow();
    }

    /** 워커가 받아쓴 말 */
    VoiceCommandResponse receive(VoiceCommandRequest request) {
        var me = new RoomParticipant(request.roomId(), request.participantId());
        return once(
                        me,
                        request.eventId(),
                        () ->
                                handle(
                                        me,
                                        request.lang(),
                                        false,
                                        request.commandId(),
                                        request.text()))
                .forWorker();
    }

    /** 입력창에 적은 글 */
    AgentReply message(RoomParticipant me, AgentMessageRequest request) {
        var lang =
                participation.findParticipants(me.roomId()).stream()
                        .filter(it -> it.participantId().equals(me.participantId()))
                        .findFirst()
                        .map(RoomParticipantResponse::speakLang)
                        .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));
        return once(
                        me,
                        request.eventId(),
                        () -> handle(me, lang, true, request.commandId(), request.text().strip()))
                .shown();
    }

    /** 같은 {@code event_id} 는 한 번만 처리한다. 처리 중에 다시 오면 끝나기를 기다려 같은 응답을 돌려준다. */
    private Outcome once(RoomParticipant me, String eventId, Supplier<Outcome> next) {
        var event = new Event(me, eventId);
        var response = new CompletableFuture<Outcome>();
        var earlier = events.putIfAbsent(event, response);
        if (earlier != null) return earlier.join();
        timers.schedule(() -> events.remove(event), KEEP_EVENTS.toMillis(), TimeUnit.MILLISECONDS);
        try {
            response.complete(next.get());
        } catch (RuntimeException ex) {
            response.completeExceptionally(ex);
            throw ex;
        }
        return response.join();
    }

    private Outcome handle(
            RoomParticipant me, Lang lang, boolean typed, @Nullable String commandId, String text) {
        var held = pending.find(me);
        if (commandId != null
                && (held == null || !held.pending().turn().commandId().equals(commandId))) {
            return expired(commandId, lang, typed);
        }
        if (held != null) {
            // 질문 중에 온 말은 답일 수도, 새 명령일 수도 있다. "/yes"처럼 명령으로 적은 글은 답으로 읽지 않는다.
            boolean slash = typed && SlashCommand.matches(text);
            var answered = slash ? Optional.<Outcome>empty() : answer(held, text, typed);
            if (answered.isPresent()) return answered.get();
            // 말은 팀에 한 대화일 수 있어 질문을 남기고 돌려보낸다. 글은 나에게만 하는 말이라 새 명령이다.
            if (commandId != null && !typed) return notAnswer(held);
            pending.replace(held, typed);
        }
        return start(Turn.begin(me, lang, typed), text);
    }

    private Outcome start(Turn turn, String text) {
        var me = turn.me();
        var personId = participation.findPersonId(me.roomId(), me.participantId());
        if (personId.isEmpty()) return unseen(turn, ErrorCode.ROOM_TOKEN_INVALID, null);
        boolean slash = turn.typed() && SlashCommand.matches(text);
        var agreed = participation.findAgreed(me.roomId(), Instant.now());
        // 명령과 닉네임을 OpenAI 로 보낸다고 알리기 전에 입장한 사람의 말과 닉네임은 보내지 않는다.
        if (!slash && !agreed.contains(me.participantId())) {
            return replies.fail(turn, ErrorCode.CONSENT_REQUIRED);
        }
        var others =
                participation.findParticipants(me.roomId()).stream()
                        .filter(it -> !it.participantId().equals(me.participantId()))
                        .toList();
        var aliases = glossary.findAliases(me.roomId());
        Command command;
        if (slash) {
            var players = VoiceCommandInterpreter.candidates(others, aliases, List.of());
            switch (SlashCommand.read(text, others, players)) {
                case SlashCommand.Understood(var understood) -> command = understood;
                case SlashCommand.WrongForm(var wrong) -> {
                    var form = SharedCommandTexts.wrongForm(turn.lang(), wrong.form(turn.lang()));
                    return unseen(turn, ErrorCode.INVALID_REQUEST, form);
                }
                case SlashCommand.Unknown() -> {
                    return unseen(
                            turn,
                            ErrorCode.COMMAND_NOT_FOUND,
                            SharedCommandTexts.unknownCommand(turn.lang()));
                }
            }
            // 번역은 AI 가 만든다. 묻기 전에 알린다.
            if (command instanceof TermCommand && !agreed.contains(me.participantId())) {
                return replies.fail(turn, ErrorCode.CONSENT_REQUIRED);
            }
        } else {
            Optional<Command> understood;
            long started = System.nanoTime();
            try {
                quota.use(personId.get());
                understood = interpreter.interpret(text, turn.lang(), others, agreed, aliases);
            } catch (ApiException ex) {
                return replies.fail(turn, ex.errorCode());
            } finally {
                // 명령의 글은 남기지 않는다.
                log.info(
                        "명령 해석 command_id={} duration_ms={}",
                        turn.commandId(),
                        millisSince(started));
            }
            if (understood.isEmpty()) {
                // 말로 낸 명령은 워커가 알아듣지 못했다고 말해 준다.
                return unseen(
                        turn,
                        ErrorCode.COMMAND_NOT_FOUND,
                        turn.typed() ? SharedCommandTexts.notUnderstood(turn.lang()) : null);
            }
            command = understood.get();
        }
        return switch (command) {
            case PlayerCommand player -> changePlayer(turn, player, others, aliases);
            case InviteCodeCommand code -> tellRoomCode(turn);
            case TermCommand(var word, var meaning) -> confirmTerm(turn, word, meaning);
            case CreateRoomCommand(var sentence) ->
                    shared.createRoom(turn, personId.get(), sentence);
            case ListenCommand(var lang) -> shared.listen(turn, lang);
            case InviteFriendCommand(var name) -> shared.inviteFriend(turn, name);
            case RemoveCommand remove -> removePlayer(turn, remove, others, aliases);
            case ChangeGameCommand(var game) -> shared.changeGame(turn, game);
        };
    }

    private Outcome changePlayer(
            Turn turn,
            PlayerCommand command,
            List<RoomParticipantResponse> others,
            Map<String, List<String>> aliases) {
        var change = command.change();
        if (others.isEmpty()) return noOneElse(turn);
        var target =
                command.unsaid()
                        ? onlyChoice(turn.me(), change, others)
                        : command.number().map(it -> find(others, it));
        if (target.isPresent()) return run(turn, change, target.get());
        return replies.ask(
                whichPlayer(
                        turn,
                        change.command(),
                        VoiceCommandTexts.askWho(turn.lang(), change),
                        others,
                        aliases,
                        (now, chosen) -> run(now, change, chosen)));
    }

    /** 잘못 받아쓴 이름으로 엉뚱한 사람을 내보내지 않게, 정한 사람의 이름을 다시 말하고 확인을 받는다. */
    private Outcome removePlayer(
            Turn turn,
            RemoveCommand command,
            List<RoomParticipantResponse> others,
            Map<String, List<String>> aliases) {
        // 할 수 없는 사람에게 누구인지부터 묻지 않는다. 실행할 때 다시 확인한다.
        var refused = shared.refuseUnlessHost(turn);
        if (refused.isPresent()) return refused.get();
        if (others.isEmpty()) return noOneElse(turn);
        var target =
                command.unsaid() && others.size() == 1
                        ? Optional.of(others.getFirst())
                        : command.number().map(it -> find(others, it));
        if (target.isPresent()) return shared.confirmRemoval(turn, target.get());
        return replies.ask(
                whichPlayer(
                        turn,
                        "remove_participant",
                        SharedCommandTexts.askWhoToRemove(turn.lang()),
                        others,
                        aliases,
                        shared::confirmRemoval));
    }

    private Outcome noOneElse(Turn turn) {
        return replies.finish(
                turn,
                VoiceCommandState.REJECTED,
                ErrorCode.NOT_FOUND,
                VoiceCommandTexts.noOneElse(turn.lang()));
    }

    /**
     * 팀원 한 명을 고르게 하는 질문.
     *
     * <p>말로 물으면 들려주는 동안 말로 부르는 이름을 AI 로 만든다. 글로 물으면 번호와 닉네임을 보여 주므로 만들지 않는다.
     */
    private Question whichPlayer(
            Turn turn,
            String command,
            String text,
            List<RoomParticipantResponse> others,
            Map<String, List<String>> aliases,
            BiFunction<Turn, RoomParticipantResponse, Outcome> run) {
        var lang = turn.lang();
        Supplier<List<VoiceAnswer.Candidate>> written =
                () -> VoiceCommandInterpreter.candidates(others, aliases, List.of());
        Supplier<List<VoiceAnswer.Candidate>> candidates = written;
        if (!turn.typed()) {
            var spoken = background.submit(() -> spokenNames(turn.me(), lang, others, aliases));
            candidates = () -> ready(spoken).orElseGet(written);
        }
        return new Question(
                turn,
                command,
                turn.typed() ? VoiceCommandTexts.askWithList(lang, text, others) : text,
                text,
                candidates,
                numbers ->
                        VoiceCommandTexts.askNumber(
                                lang, numbers.stream().map(it -> find(others, it)).toList()),
                (now, number) -> run.apply(now, find(others, number)));
    }

    /** 방 코드는 방장에게만 알려 준다. 코드가 없어도 새로 만들지 않는다. */
    private Outcome tellRoomCode(Turn turn) {
        String code;
        try {
            code = participation.currentInviteCode(turn.me());
        } catch (ApiException ex) {
            return replies.fail(turn, ex.errorCode());
        }
        // 여섯 자리 수로 읽지 않고 한 자리씩 읽게 한다.
        var digits = code == null ? null : String.join(", ", code.split(""));
        return replies.done(
                turn,
                "get_invite_code",
                new RoomCode(code),
                VoiceCommandTexts.roomCode(turn.lang(), code),
                VoiceCommandTexts.roomCode(turn.lang(), digits));
    }

    /** 방 전체의 통역이 바뀌므로 저장하기 전에 묻는다. 번역은 묻고 답하는 동안 만든다. */
    private Outcome confirmTerm(Turn turn, String word, String meaning) {
        SpokenTerms.Draft draft;
        try {
            draft = terms.draft(turn.me(), word, turn.lang(), meaning);
        } catch (ApiException ex) {
            return failTerm(turn, ex);
        }
        var translations = new CompletableFuture<Map<Lang, String>>();
        var confirmation =
                new Confirmation(
                        turn, "upsert_room_glossary", now -> saveTerm(now, draft, translations));
        var held = pending.hold(confirmation);
        var asked = showDraft(confirmation, draft, null);
        background.submit(() -> translate(held, confirmation, draft, translations));
        return asked;
    }

    private void translate(
            Held held,
            Confirmation confirmation,
            SpokenTerms.Draft draft,
            CompletableFuture<Map<Lang, String>> translations) {
        try {
            // 해석을 기다리는 동안 동의를 거두거나 나갔을 수 있어 보내기 바로 전에 다시 확인한다.
            var me = confirmation.turn().me();
            if (!participation
                    .findAgreed(me.roomId(), Instant.now())
                    .contains(me.participantId())) {
                throw new ApiException(ErrorCode.CONSENT_REQUIRED);
            }
            var translated = terms.translate(draft);
            translations.complete(translated);
            if (pending.isWaiting(held)) showDraft(confirmation, draft, translated);
        } catch (RuntimeException ex) {
            translations.completeExceptionally(ex);
            // 저장할 번역이 없으니 답을 기다리지 않고 바로 알린다.
            if (pending.take(held)) {
                var failed = failTerm(confirmation.turn(), ex);
                pending.notifyWorker(confirmation, failed.spoken());
            }
        }
    }

    private Outcome showDraft(
            Confirmation confirmation,
            SpokenTerms.Draft draft,
            @Nullable Map<Lang, String> translations) {
        return replies.showConfirmation(
                confirmation.turn(),
                confirmation.command(),
                new TermToConfirm(
                        draft.sourceText(), draft.oldMeaning(), draft.meaning(), translations),
                VoiceCommandTexts.confirmTerm(
                        confirmation.turn().lang(), draft.sourceText(), draft.meaning()));
    }

    /** 화면에서 답했다. 뒤에 온 말이나 타이머가 앞서지 않게 질문은 바로 끝내고, 이어지는 일만 연결을 막지 않게 따로 한다. */
    @EventListener
    void onScreenAnswer(AgentConfirm answer) {
        var held = pending.find(answer.me());
        if (held == null
                || !(held.pending() instanceof Confirmation confirmation)
                || !confirmation.turn().commandId().equals(answer.commandId())
                || !pending.take(held)) {
            return;
        }
        background.submit(() -> {
            // 실행이 끝나기 전에 알려야 그 사람의 다음 말이 답으로 빠지지 않는다.
            pending.notifyWorker(confirmation, null);
            settle(confirmation, confirmation.turn().answered(true), answer.yes());
        });
    }

    private Outcome settle(Confirmation confirmation, Turn turn, boolean yes) {
        return yes ? confirmation.run().apply(turn) : replies.cancelled(turn);
    }

    private Outcome saveTerm(
            Turn turn, SpokenTerms.Draft draft, CompletableFuture<Map<Lang, String>> translations) {
        try {
            terms.save(turn.me(), draft, translations.join());
        } catch (CompletionException ex) {
            return failTerm(turn, ex.getCause());
        } catch (RuntimeException ex) {
            return failTerm(turn, ex);
        }
        // 소리로 들을지는 화면이 실행 결과와 함께 알려 준다. 서버에서 끝나는 명령은 알 수 없어 늘 들려준다.
        return replies.done(
                turn,
                "upsert_room_glossary",
                new SavedTerm(draft.sourceText(), draft.meaning()),
                VoiceCommandTexts.termSaved(turn.lang(), draft.sourceText(), draft.meaning()));
    }

    private Outcome failTerm(Turn turn, Throwable cause) {
        var code = ErrorCode.INTERNAL_ERROR;
        if (cause instanceof ApiException known) {
            code = known.errorCode();
        } else {
            log.warn("명령의 용어를 저장하지 못했습니다: {}", cause.getClass().getSimpleName());
        }
        return replies.fail(turn, code, VoiceCommandTexts.termFailed(turn.lang(), code));
    }

    /** 누구인지 말하지 않아도 분명하면 그 사람. 되물어야 하면 비운다. */
    private Optional<RoomParticipantResponse> onlyChoice(
            RoomParticipant me, PlayerChange change, List<RoomParticipantResponse> others) {
        if (others.size() == 1) return Optional.of(others.getFirst());
        if (!(change instanceof OriginalChange)) return Optional.empty();
        // 원음은 언어마다 켠다. 통역해서 듣는 언어가 하나뿐이면 누구를 골라도 같다.
        var listenLang = participation.findListenLang(me.roomId(), me.participantId());
        var interpreted =
                others.stream()
                        .filter(it -> !listenLang.equals(Optional.of(it.speakLang())))
                        .toList();
        if (interpreted.isEmpty()) return Optional.of(others.getFirst());
        return interpreted.stream().map(RoomParticipantResponse::speakLang).distinct().count() == 1
                ? Optional.of(interpreted.getFirst())
                : Optional.empty();
    }

    /** 답이 아니면 비운다. 질문은 그대로 남는다. */
    private Optional<Outcome> answer(Held held, String text, boolean typed) {
        // 이어지는 일과 다시 묻는 질문은 지금 답한 쪽으로 간다.
        var turn = held.pending().turn().answered(typed);
        return switch (held.pending()) {
            case Question question ->
                    switch (VoiceAnswer.read(text, question.candidates().get())) {
                        case VoiceAnswer.NotAnswer no -> Optional.empty();
                        case VoiceAnswer.Picked(var numbers) ->
                                Optional.of(
                                        end(held, typed, () -> pick(question.by(turn), numbers)));
                        case VoiceAnswer.Cancelled no ->
                                Optional.of(end(held, typed, () -> replies.cancelled(turn)));
                    };
            case Confirmation confirmation ->
                    VoiceAnswer.readYesNo(text, confirmation.command())
                            .map(yes -> end(held, typed, () -> settle(confirmation, turn, yes)));
        };
    }

    /** 시간이 지나 질문이 끝나는 것과 답이 겹치면 먼저 끝낸 쪽만 처리한다. */
    private Outcome end(Held held, boolean typed, Supplier<Outcome> next) {
        var turn = held.pending().turn();
        if (!pending.take(held)) return expired(turn.commandId(), turn.lang(), typed);
        // 말로 물은 질문에 글로 답하면 워커는 그 답을 모른다.
        if (typed) pending.notifyWorker(held.pending(), null);
        return next.get();
    }

    private Outcome pick(Question question, List<Integer> numbers) {
        return switch (numbers.size()) {
            case 0 -> replies.ask(question);
            case 1 -> question.run().apply(question.turn(), numbers.getFirst());
            default -> {
                var text = question.sameName().apply(numbers);
                yield replies.ask(question, text, text);
            }
        };
    }

    /** 첫 해석을 기다리는 동안 동의를 거둘 수 있어 보내기 바로 전에 다시 확인한다. */
    private List<VoiceAnswer.Candidate> spokenNames(
            RoomParticipant me,
            Lang lang,
            List<RoomParticipantResponse> others,
            Map<String, List<String>> aliases) {
        var agreed = participation.findAgreed(me.roomId(), Instant.now());
        return agreed.contains(me.participantId())
                ? interpreter.candidates(lang, others, agreed, aliases)
                : VoiceCommandInterpreter.candidates(others, aliases, List.of());
    }

    /**
     * 부르는 이름이 아직 없으면 기다리지 않고 닉네임, 별명, 번호로만 가린다.
     *
     * <p>질문을 다 듣기 전에 외친 말은 급한 말일 수 있다. 기다리는 만큼 통역이 늦고, 워커는 판단이 너무 늦으면 그 말을 통역하지 않는다.
     */
    private static Optional<List<VoiceAnswer.Candidate>> ready(
            Future<List<VoiceAnswer.Candidate>> spoken) {
        if (spoken.state() == Future.State.SUCCESS) return Optional.of(spoken.resultNow());
        if (spoken.state() == Future.State.FAILED) {
            log.warn(
                    "명령의 답에 쓸 이름을 만들지 못했습니다: {}", spoken.exceptionNow().getClass().getSimpleName());
        }
        return Optional.empty();
    }

    private static RoomParticipantResponse find(List<RoomParticipantResponse> people, int number) {
        return people.stream().filter(it -> it.number() == number).findFirst().orElseThrow();
    }

    private Outcome run(Turn turn, PlayerChange change, RoomParticipantResponse target) {
        if (!(change instanceof OriginalChange)) return change(turn, change, target);
        // 되묻고 답을 듣는 사이에 말하는 언어를 바꾸거나 나갈 수 있다.
        var me = turn.me();
        var now =
                participation.findParticipants(me.roomId()).stream()
                        .filter(it -> it.participantId().equals(target.participantId()))
                        .findFirst();
        if (now.isEmpty()) return replies.fail(turn, ErrorCode.NOT_FOUND);
        var spoken = now.get().speakLang();
        if (participation
                .findListenLang(me.roomId(), me.participantId())
                .equals(Optional.of(spoken))) {
            return replies.fail(
                    turn,
                    ErrorCode.INVALID_REQUEST,
                    VoiceCommandTexts.notInterpreted(turn.lang(), spoken));
        }
        return change(turn, change, now.get());
    }

    private Outcome change(Turn turn, PlayerChange change, RoomParticipantResponse target) {
        var lang = turn.lang();
        var args =
                switch (change) {
                    case VolumeChange(var mode, var value) ->
                            new VolumeArgs(target.participantId(), mode, value);
                    case MuteChange(var muted) -> new MuteArgs(target.participantId(), muted);
                    case OriginalChange(var on) -> new OriginalArgs(target.speakLang(), on);
                };
        ClientCommands.Result result;
        long started = System.nanoTime();
        try {
            result = screen.run(turn.me(), turn.commandId(), change.command(), args);
        } catch (ApiException ex) {
            return replies.fail(turn, ex.errorCode());
        } finally {
            log.info("명령 실행 command_id={} duration_ms={}", turn.commandId(), millisSince(started));
        }
        if (!result.ok()) {
            if (ErrorCode.INVALID_REQUEST.name().equals(result.code())) {
                return replies.fail(
                        turn, ErrorCode.INVALID_REQUEST, VoiceCommandTexts.originalOnly(lang));
            }
            // 그 밖에 화면이 바꾸지 못하는 이유는 대상이 나간 것뿐이다.
            return replies.fail(
                    turn,
                    ErrorCode.NOT_FOUND.name().equals(result.code())
                            ? ErrorCode.NOT_FOUND
                            : ErrorCode.RESULT_UNKNOWN);
        }
        Levels levels = null;
        String text;
        switch (change) {
            case VolumeChange volume -> {
                var values = result.values();
                if (values == null
                        || !values.path("before").isInt()
                        || !values.path("after").isInt()) {
                    return replies.fail(turn, ErrorCode.RESULT_UNKNOWN);
                }
                levels =
                        new Levels(
                                values.path("before").intValue(), values.path("after").intValue());
                text =
                        VoiceCommandTexts.volumeChanged(
                                lang, target.nickname(), levels.before(), levels.after());
                if (values.path("muted").asBoolean(false)) {
                    text += VoiceCommandTexts.stillMuted(lang);
                }
            }
            case MuteChange(var muted) ->
                    text = VoiceCommandTexts.muteChanged(lang, target.nickname(), muted);
            case OriginalChange(var on) ->
                    text = VoiceCommandTexts.originalChanged(lang, target.speakLang(), on);
        }
        // 결과를 소리로 들을지는 사람마다 기기에서 정한다. 질문과 실패는 늘 들려준다.
        return replies.done(
                turn,
                change.command(),
                levels,
                text,
                Boolean.FALSE.equals(result.readAloud()) ? null : text);
    }

    /** 명령이 아니어서 시작하지 않았다. 요청한 쪽에만 답하고 다른 화면에는 알리지 않는다. */
    private static Outcome unseen(Turn turn, ErrorCode code, @Nullable String text) {
        return silent(turn.commandId(), VoiceCommandState.REJECTED, code, text);
    }

    private static Outcome notAnswer(Held held) {
        var state =
                switch (held.pending()) {
                    case Question question -> VoiceCommandState.CLARIFYING;
                    case Confirmation confirmation -> VoiceCommandState.NEEDS_CONFIRM;
                };
        return silent(held.pending().turn().commandId(), state, ErrorCode.COMMAND_NOT_FOUND, null);
    }

    /** 이미 끝난 질문에 답했다. 말로 답했으면 워커가 시간이 지났다고 말해 준다. */
    private static Outcome expired(String commandId, Lang lang, boolean typed) {
        return silent(
                commandId,
                VoiceCommandState.CANCELLED,
                ErrorCode.CONFIRM_EXPIRED,
                typed ? SharedCommandTexts.tooLate(lang) : null);
    }

    private static Outcome silent(
            String commandId, VoiceCommandState state, ErrorCode code, @Nullable String text) {
        return new Outcome(new AgentReply(commandId, state, null, null, code.name(), text), null);
    }

    private static long millisSince(long started) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);
    }
}
