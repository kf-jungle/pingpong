package com.pingpong.api.agent;

import com.pingpong.api.agent.PendingCommands.Pending;
import com.pingpong.api.agent.VoiceCommandInterpreter.Command;
import com.pingpong.api.agent.VoiceCommandInterpreter.InviteCodeCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.PlayerCommand;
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
import com.pingpong.api.websocket.RoomEventPublisher;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

/**
 * 말로 한 명령을 해석해 실행한다. 대상이 분명하지 않으면 되묻고, 방 전체가 바뀌는 명령은 확인을 받는다.
 *
 * <p>처리한 요청은 서버 메모리에 둔다. 답을 기다리는 명령은 {@link PendingCommands} 가 맡는다.
 */
@Service
class VoiceCommandService {

    private static final Logger log = LoggerFactory.getLogger(VoiceCommandService.class);

    /** 워커는 응답을 10초까지 기다리고 연결이 끊기면 한 번 다시 보낸다. 그보다 넉넉히 기억한다. */
    private static final Duration KEEP_EVENTS = Duration.ofMinutes(1);

    /**
     * 누구에게 할지 되물은 명령
     *
     * @param aliases 참여자 ID 마다 용어집에 등록한 별명
     * @param candidates 답이 될 수 있는 사람들. 질문을 들려주는 동안 말로 부르는 이름을 만든다.
     */
    record Question(
            String commandId,
            RoomParticipant me,
            Lang lang,
            PlayerChange change,
            List<RoomParticipantResponse> others,
            Map<String, List<String>> aliases,
            Future<List<VoiceAnswer.Candidate>> candidates)
            implements Pending {

        @Override
        public String command() {
            return change.command();
        }
    }

    /**
     * 저장해도 되는지 확인받는 용어
     *
     * @param translations 묻는 동안 만드는 언어별 번역
     */
    record Confirmation(
            String commandId,
            RoomParticipant me,
            Lang lang,
            SpokenTerms.Draft draft,
            CompletableFuture<Map<Lang, String>> translations)
            implements Pending {

        @Override
        public String command() {
            return "upsert_room_glossary";
        }
    }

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
    private final ClientCommands screen;
    private final RoomEventPublisher publisher;
    private final RoomParticipation participation;
    private final AiQuota quota;
    private final PendingCommands pending;
    private final SpokenTerms terms;
    private final RoomTermService glossary;
    private final Map<Event, CompletableFuture<VoiceCommandResponse>> events =
            new ConcurrentHashMap<>();
    private final ExecutorService background = Executors.newVirtualThreadPerTaskExecutor();
    private final ScheduledExecutorService timers =
            Executors.newSingleThreadScheduledExecutor(
                    Thread.ofPlatform().daemon().name("voice-command-timer").factory());

    VoiceCommandService(
            VoiceCommandInterpreter interpreter,
            ClientCommands screen,
            RoomEventPublisher publisher,
            RoomParticipation participation,
            AiQuota quota,
            PendingCommands pending,
            SpokenTerms terms,
            RoomTermService glossary) {
        this.interpreter = interpreter;
        this.screen = screen;
        this.publisher = publisher;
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

    /** 같은 {@code event_id} 는 한 번만 처리한다. 처리 중에 다시 오면 끝나기를 기다려 같은 응답을 돌려준다. */
    VoiceCommandResponse receive(VoiceCommandRequest request) {
        var me = new RoomParticipant(request.roomId(), request.participantId());
        var event = new Event(me, request.eventId());
        var response = new CompletableFuture<VoiceCommandResponse>();
        var earlier = events.putIfAbsent(event, response);
        if (earlier != null) return earlier.join();
        timers.schedule(() -> events.remove(event), KEEP_EVENTS.toMillis(), TimeUnit.MILLISECONDS);
        try {
            response.complete(handle(me, request));
        } catch (RuntimeException ex) {
            response.completeExceptionally(ex);
            throw ex;
        }
        return response.join();
    }

    private VoiceCommandResponse handle(RoomParticipant me, VoiceCommandRequest request) {
        var held = pending.find(me);
        if (request.commandId() != null) {
            if (held == null || !held.pending().commandId().equals(request.commandId())) {
                return expired(request.commandId());
            }
            return answer(held, request.text())
                    .orElseGet(() ->
                            new VoiceCommandResponse(
                                    request.commandId(),
                                    switch (held.pending()) {
                                        case Question question -> VoiceCommandState.CLARIFYING;
                                        case Confirmation confirmation ->
                                                VoiceCommandState.NEEDS_CONFIRM;
                                    },
                                    ErrorCode.COMMAND_NOT_FOUND.name(),
                                    null));
        }
        if (held != null) {
            // 질문 중에 다시 불러 한 말은 답일 수도, 새 명령일 수도 있다.
            var answered = answer(held, request.text());
            if (answered.isPresent()) return answered.get();
            pending.replace(held);
        }
        return start(me, request.lang(), request.text());
    }

    private VoiceCommandResponse start(RoomParticipant me, Lang lang, String text) {
        var commandId = "cmd_" + UUID.randomUUID().toString().replace("-", "");
        var personId = participation.findPersonId(me.roomId(), me.participantId());
        if (personId.isEmpty()) {
            return new VoiceCommandResponse(
                    commandId,
                    VoiceCommandState.REJECTED,
                    ErrorCode.ROOM_TOKEN_INVALID.name(),
                    null);
        }
        // 음성 명령과 닉네임을 OpenAI 로 보낸다고 알리기 전에 입장한 사람의 말과 닉네임은 보내지 않는다.
        var agreed = participation.findAgreed(me.roomId(), Instant.now());
        if (!agreed.contains(me.participantId())) {
            return fail(commandId, me, lang, ErrorCode.CONSENT_REQUIRED);
        }
        var others =
                participation.findParticipants(me.roomId()).stream()
                        .filter(it -> !it.participantId().equals(me.participantId()))
                        .toList();
        var aliases = glossary.findAliases(me.roomId());
        Optional<Command> understood;
        long started = System.nanoTime();
        try {
            quota.use(personId.get());
            understood = interpreter.interpret(text, lang, others, agreed, aliases);
        } catch (ApiException ex) {
            return fail(commandId, me, lang, ex.errorCode());
        } finally {
            // 명령의 글은 남기지 않는다.
            log.info("음성 명령 해석 command_id={} duration_ms={}", commandId, millisSince(started));
        }
        if (understood.isEmpty()) {
            return new VoiceCommandResponse(
                    commandId,
                    VoiceCommandState.REJECTED,
                    ErrorCode.COMMAND_NOT_FOUND.name(),
                    null);
        }
        return switch (understood.get()) {
            case PlayerCommand command ->
                    changePlayer(commandId, me, lang, command, others, aliases);
            case InviteCodeCommand command -> tellRoomCode(commandId, me, lang);
            case TermCommand(var word, var meaning) ->
                    confirmTerm(commandId, me, lang, word, meaning);
        };
    }

    private VoiceCommandResponse changePlayer(
            String commandId,
            RoomParticipant me,
            Lang lang,
            PlayerCommand command,
            List<RoomParticipantResponse> others,
            Map<String, List<String>> aliases) {
        if (others.isEmpty()) {
            return finish(
                    commandId,
                    me,
                    lang,
                    VoiceCommandState.REJECTED,
                    ErrorCode.NOT_FOUND,
                    VoiceCommandTexts.noOneElse(lang));
        }
        var target =
                command.unsaid()
                        ? onlyChoice(me, command.change(), others)
                        : command.number().map(it -> find(others, it));
        if (target.isPresent()) {
            return run(commandId, me, lang, command.change(), target.get());
        }
        var question =
                new Question(
                        commandId,
                        me,
                        lang,
                        command.change(),
                        others,
                        aliases,
                        background.submit(() -> candidates(me, lang, others, aliases)));
        return ask(question, VoiceCommandTexts.askWho(lang, command.change()));
    }

    /** 방 코드는 방장에게만 알려 준다. 코드가 없어도 새로 만들지 않는다. */
    private VoiceCommandResponse tellRoomCode(String commandId, RoomParticipant me, Lang lang) {
        String code;
        try {
            code = participation.currentInviteCode(me);
        } catch (ApiException ex) {
            return fail(commandId, me, lang, ex.errorCode());
        }
        publisher.publishAgentReply(
                me.roomId(),
                me.participantId(),
                new AgentReply(
                        commandId,
                        VoiceCommandState.DONE,
                        "get_invite_code",
                        new RoomCode(code),
                        null,
                        VoiceCommandTexts.roomCode(lang, code)));
        // 여섯 자리 수로 읽지 않고 한 자리씩 읽게 한다.
        var digits = code == null ? null : String.join(", ", code.split(""));
        return new VoiceCommandResponse(
                commandId,
                VoiceCommandState.DONE,
                null,
                new VoiceCommandReply(VoiceCommandTexts.roomCode(lang, digits), lang));
    }

    /** 방 전체의 통역이 바뀌므로 저장하기 전에 묻는다. 번역은 묻고 답하는 동안 만든다. */
    private VoiceCommandResponse confirmTerm(
            String commandId, RoomParticipant me, Lang lang, String word, String meaning) {
        SpokenTerms.Draft draft;
        try {
            draft = terms.draft(me, word, lang, meaning);
        } catch (ApiException ex) {
            return failTerm(commandId, me, lang, ex.errorCode());
        }
        var confirmation = new Confirmation(commandId, me, lang, draft, new CompletableFuture<>());
        var held = pending.hold(confirmation);
        showDraft(confirmation, null);
        background.submit(() -> translate(held, confirmation));
        return new VoiceCommandResponse(
                commandId,
                VoiceCommandState.NEEDS_CONFIRM,
                null,
                new VoiceCommandReply(VoiceCommandTexts.confirmTerm(lang, word, meaning), lang));
    }

    private void translate(PendingCommands.Held held, Confirmation confirmation) {
        try {
            // 해석을 기다리는 동안 동의를 거두거나 나갔을 수 있어 보내기 바로 전에 다시 확인한다.
            var me = confirmation.me();
            if (!participation
                    .findAgreed(me.roomId(), Instant.now())
                    .contains(me.participantId())) {
                throw new ApiException(ErrorCode.CONSENT_REQUIRED);
            }
            var translations = terms.translate(confirmation.draft());
            confirmation.translations().complete(translations);
            if (pending.isWaiting(held)) showDraft(confirmation, translations);
        } catch (RuntimeException ex) {
            confirmation.translations().completeExceptionally(ex);
            // 저장할 번역이 없으니 답을 기다리지 않고 바로 알린다.
            if (pending.take(held)) {
                var failed = failTerm(confirmation, ex);
                pending.notifyWorker(confirmation, failed.reply());
            }
        }
    }

    private void showDraft(Confirmation confirmation, @Nullable Map<Lang, String> translations) {
        var draft = confirmation.draft();
        publisher.publishAgentConfirmRequest(
                confirmation.me().roomId(),
                confirmation.me().participantId(),
                new AgentConfirmRequest(
                        confirmation.commandId(),
                        confirmation.command(),
                        new TermToConfirm(
                                draft.sourceText(),
                                draft.oldMeaning(),
                                draft.meaning(),
                                translations)));
    }

    /** 화면에서 답했다. 뒤에 온 말이나 타이머가 앞서지 않게 질문은 바로 끝내고, 번역을 기다려 저장하는 일만 연결을 막지 않게 따로 한다. */
    @EventListener
    void onScreenAnswer(AgentConfirm answer) {
        var held = pending.find(answer.me());
        if (held == null
                || !(held.pending() instanceof Confirmation confirmation)
                || !confirmation.commandId().equals(answer.commandId())
                || !pending.take(held)) {
            return;
        }
        background.submit(() -> {
            // 저장이 끝나기 전에 알려야 그 사람의 다음 말이 답으로 빠지지 않는다.
            pending.notifyWorker(confirmation, null);
            settle(confirmation, answer.yes());
        });
    }

    private VoiceCommandResponse settle(Confirmation confirmation, boolean yes) {
        var commandId = confirmation.commandId();
        var me = confirmation.me();
        var lang = confirmation.lang();
        if (!yes) {
            return finish(
                    commandId,
                    me,
                    lang,
                    VoiceCommandState.CANCELLED,
                    null,
                    VoiceCommandTexts.cancelled(lang));
        }
        var draft = confirmation.draft();
        try {
            terms.save(me, draft, confirmation.translations().join());
        } catch (CompletionException ex) {
            return failTerm(confirmation, ex.getCause());
        } catch (RuntimeException ex) {
            return failTerm(confirmation, ex);
        }
        var text = VoiceCommandTexts.termSaved(lang, draft.sourceText(), draft.meaning());
        publisher.publishAgentReply(
                me.roomId(),
                me.participantId(),
                new AgentReply(
                        commandId,
                        VoiceCommandState.DONE,
                        confirmation.command(),
                        new SavedTerm(draft.sourceText(), draft.meaning()),
                        null,
                        text));
        // 소리로 들을지는 화면이 실행 결과와 함께 알려 준다. 서버에서 끝나는 명령은 알 수 없어 늘 들려준다.
        return new VoiceCommandResponse(
                commandId, VoiceCommandState.DONE, null, new VoiceCommandReply(text, lang));
    }

    private VoiceCommandResponse failTerm(Confirmation confirmation, Throwable cause) {
        var code = ErrorCode.INTERNAL_ERROR;
        if (cause instanceof ApiException known) {
            code = known.errorCode();
        } else {
            log.warn("음성 명령의 용어를 저장하지 못했습니다: {}", cause.getClass().getSimpleName());
        }
        return failTerm(confirmation.commandId(), confirmation.me(), confirmation.lang(), code);
    }

    private VoiceCommandResponse failTerm(
            String commandId, RoomParticipant me, Lang lang, ErrorCode code) {
        return finish(
                commandId, me, lang, failure(code), code, VoiceCommandTexts.termFailed(lang, code));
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
    private Optional<VoiceCommandResponse> answer(PendingCommands.Held held, String text) {
        return switch (held.pending()) {
            case Question question ->
                    switch (VoiceAnswer.read(text, candidates(question))) {
                        case VoiceAnswer.NotAnswer no -> Optional.empty();
                        case VoiceAnswer.Picked(var numbers) ->
                                Optional.of(end(held, () -> pick(question, numbers)));
                        case VoiceAnswer.Cancelled no ->
                                Optional.of(end(held, () -> cancel(question)));
                    };
            case Confirmation confirmation ->
                    VoiceAnswer.readYesNo(text)
                            .map(yes -> end(held, () -> settle(confirmation, yes)));
        };
    }

    /** 시간이 지나 질문이 끝나는 것과 답이 겹치면 먼저 끝낸 쪽만 처리한다. */
    private VoiceCommandResponse end(
            PendingCommands.Held held, Supplier<VoiceCommandResponse> next) {
        return pending.take(held) ? next.get() : expired(held.pending().commandId());
    }

    private VoiceCommandResponse cancel(Question question) {
        return finish(
                question.commandId(),
                question.me(),
                question.lang(),
                VoiceCommandState.CANCELLED,
                null,
                VoiceCommandTexts.cancelled(question.lang()));
    }

    /** 첫 해석을 기다리는 동안 동의를 거둘 수 있어 보내기 바로 전에 다시 확인한다. */
    private List<VoiceAnswer.Candidate> candidates(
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
    private static List<VoiceAnswer.Candidate> candidates(Question question) {
        var named = question.candidates();
        if (named.state() == Future.State.SUCCESS) return named.resultNow();
        if (named.state() == Future.State.FAILED) {
            log.warn(
                    "음성 명령의 답에 쓸 이름을 만들지 못했습니다: {}",
                    named.exceptionNow().getClass().getSimpleName());
        }
        return VoiceCommandInterpreter.candidates(question.others(), question.aliases(), List.of());
    }

    private VoiceCommandResponse pick(Question question, List<Integer> numbers) {
        var people = numbers.stream().map(it -> find(question.others(), it)).toList();
        return switch (people.size()) {
            case 0 -> ask(question, VoiceCommandTexts.askWho(question.lang(), question.change()));
            case 1 ->
                    run(
                            question.commandId(),
                            question.me(),
                            question.lang(),
                            question.change(),
                            people.getFirst());
            default -> ask(question, VoiceCommandTexts.askNumber(question.lang(), people));
        };
    }

    private static RoomParticipantResponse find(List<RoomParticipantResponse> people, int number) {
        return people.stream().filter(it -> it.number() == number).findFirst().orElseThrow();
    }

    private VoiceCommandResponse ask(Question question, String text) {
        pending.hold(question);
        show(
                question.commandId(),
                question.me(),
                question.change(),
                VoiceCommandState.CLARIFYING,
                null,
                null,
                text);
        return new VoiceCommandResponse(
                question.commandId(),
                VoiceCommandState.CLARIFYING,
                null,
                new VoiceCommandReply(text, question.lang()));
    }

    private VoiceCommandResponse run(
            String commandId,
            RoomParticipant me,
            Lang lang,
            PlayerChange change,
            RoomParticipantResponse target) {
        if (!(change instanceof OriginalChange)) return change(commandId, me, lang, change, target);
        // 되묻고 답을 듣는 사이에 말하는 언어를 바꾸거나 나갈 수 있다.
        var now =
                participation.findParticipants(me.roomId()).stream()
                        .filter(it -> it.participantId().equals(target.participantId()))
                        .findFirst();
        if (now.isEmpty()) return fail(commandId, me, lang, ErrorCode.NOT_FOUND);
        var spoken = now.get().speakLang();
        if (participation
                .findListenLang(me.roomId(), me.participantId())
                .equals(Optional.of(spoken))) {
            return finish(
                    commandId,
                    me,
                    lang,
                    VoiceCommandState.REJECTED,
                    ErrorCode.INVALID_REQUEST,
                    VoiceCommandTexts.notInterpreted(lang, spoken));
        }
        return change(commandId, me, lang, change, now.get());
    }

    private VoiceCommandResponse change(
            String commandId,
            RoomParticipant me,
            Lang lang,
            PlayerChange change,
            RoomParticipantResponse target) {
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
            result = screen.run(me, commandId, change.command(), args);
        } catch (ApiException ex) {
            return fail(commandId, me, lang, ex.errorCode());
        } finally {
            log.info("음성 명령 실행 command_id={} duration_ms={}", commandId, millisSince(started));
        }
        if (!result.ok()) {
            if (ErrorCode.INVALID_REQUEST.name().equals(result.code())) {
                return finish(
                        commandId,
                        me,
                        lang,
                        VoiceCommandState.REJECTED,
                        ErrorCode.INVALID_REQUEST,
                        VoiceCommandTexts.originalOnly(lang));
            }
            // 그 밖에 화면이 바꾸지 못하는 이유는 대상이 나간 것뿐이다.
            var code =
                    ErrorCode.NOT_FOUND.name().equals(result.code())
                            ? ErrorCode.NOT_FOUND
                            : ErrorCode.RESULT_UNKNOWN;
            return fail(commandId, me, lang, code);
        }
        Levels levels = null;
        String text;
        switch (change) {
            case VolumeChange volume -> {
                var values = result.values();
                if (values == null
                        || !values.path("before").isInt()
                        || !values.path("after").isInt()) {
                    return fail(commandId, me, lang, ErrorCode.RESULT_UNKNOWN);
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
        show(commandId, me, change, VoiceCommandState.DONE, levels, null, text);
        return new VoiceCommandResponse(
                commandId,
                VoiceCommandState.DONE,
                null,
                // 결과를 소리로 들을지는 사람마다 기기에서 정한다. 질문과 실패는 늘 들려준다.
                Boolean.FALSE.equals(result.readAloud())
                        ? null
                        : new VoiceCommandReply(text, lang));
    }

    private VoiceCommandResponse fail(
            String commandId, RoomParticipant me, Lang lang, ErrorCode code) {
        return finish(
                commandId, me, lang, failure(code), code, VoiceCommandTexts.failed(lang, code));
    }

    /** 다시 해도 같은 까닭으로 막히면 거절, 지금만 안 된 것이면 실패로 알린다. */
    private static VoiceCommandState failure(ErrorCode code) {
        return switch (code) {
            case CONSENT_REQUIRED, AI_LIMIT_REACHED, FORBIDDEN, INVALID_REQUEST ->
                    VoiceCommandState.REJECTED;
            default -> VoiceCommandState.FAILED;
        };
    }

    private VoiceCommandResponse finish(
            String commandId,
            RoomParticipant me,
            Lang lang,
            VoiceCommandState state,
            @Nullable ErrorCode code,
            @Nullable String text) {
        var name = code == null ? null : code.name();
        publisher.publishAgentReply(
                me.roomId(),
                me.participantId(),
                new AgentReply(commandId, state, null, null, name, text));
        return new VoiceCommandResponse(
                commandId, state, name, text == null ? null : new VoiceCommandReply(text, lang));
    }

    /** 이미 끝난 질문에 답했다. 워커가 시간이 지났다고 말해 준다. */
    private static VoiceCommandResponse expired(String commandId) {
        return new VoiceCommandResponse(
                commandId, VoiceCommandState.CANCELLED, ErrorCode.CONFIRM_EXPIRED.name(), null);
    }

    private void show(
            String commandId,
            RoomParticipant me,
            PlayerChange change,
            VoiceCommandState state,
            @Nullable Levels values,
            @Nullable String code,
            @Nullable String text) {
        publisher.publishAgentReply(
                me.roomId(),
                me.participantId(),
                new AgentReply(commandId, state, change.command(), values, code, text));
    }

    private static long millisSince(long started) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);
    }
}
