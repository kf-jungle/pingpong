package com.pingpong.api.agent;

import com.pingpong.api.agent.VoiceCommandInterpreter.PlayerCommand;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomParticipantResponse;
import com.pingpong.api.room.RoomParticipation;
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
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * 말로 한 명령을 해석해 실행하고, 대상이 분명하지 않으면 되묻는다.
 *
 * <p>되물은 질문과 처리한 요청은 서버 메모리에 둔다. 서버가 다시 켜지면 질문을 잊고, 그 답에는 {@code CONFIRM_EXPIRED} 로 답한다. 서버를 여러 대로
 * 늘리면 답이 다른 서버로 갈 수 있으므로 그때 옮긴다.
 */
@Service
class VoiceCommandService {

    private static final Logger log = LoggerFactory.getLogger(VoiceCommandService.class);

    /** 워커는 응답을 10초까지 기다리고 연결이 끊기면 한 번 다시 보낸다. 그보다 넉넉히 기억한다. */
    private static final Duration KEEP_EVENTS = Duration.ofMinutes(1);

    /** 답인지는 1초 안에 알려야 한다. 이름이 그때까지 준비되지 않으면 닉네임과 번호로만 가린다. */
    private static final Duration NAMES_WAIT = Duration.ofMillis(500);

    /**
     * 처리 중인 명령. 대상을 되물으면 답이 올 때까지 사람마다 하나씩 둔다.
     *
     * @param candidates 답이 될 수 있는 사람들. 질문을 들려주는 동안 말로 부르는 이름을 만든다.
     * @param endsAt 답을 기다리는 마지막 시각({@code System.nanoTime}). 다시 물으면 새로 정해져, 앞 질문의 타이머가 새 질문을 끝내지
     *     않는다.
     */
    private record Question(
            String commandId,
            RoomParticipant me,
            Lang lang,
            PlayerChange change,
            List<RoomParticipantResponse> others,
            Future<List<VoiceAnswer.Candidate>> candidates,
            long endsAt) {}

    /** 요청 ID 가 겹쳐도 다른 사람의 응답이 나가지 않게 사람까지 함께 본다. */
    private record Event(RoomParticipant me, String id) {}

    private record VolumeArgs(String targetParticipantId, VolumeChange.Mode mode, int value) {}

    private record MuteArgs(String targetParticipantId, boolean muted) {}

    private record Levels(int before, int after) {}

    private final VoiceCommandInterpreter interpreter;
    private final ClientCommands screen;
    private final RoomEventPublisher publisher;
    private final RoomParticipation participation;
    private final AiQuota quota;
    private final StringRedisTemplate redis;
    private final JsonMapper json;
    private final Duration answerWait;
    private final Map<RoomParticipant, Question> questions = new ConcurrentHashMap<>();
    private final Map<Event, CompletableFuture<VoiceCommandResponse>> events =
            new ConcurrentHashMap<>();
    private final ExecutorService names = Executors.newVirtualThreadPerTaskExecutor();
    private final ScheduledExecutorService timers =
            Executors.newSingleThreadScheduledExecutor(
                    Thread.ofPlatform().daemon().name("voice-command-timer").factory());

    VoiceCommandService(
            VoiceCommandInterpreter interpreter,
            ClientCommands screen,
            RoomEventPublisher publisher,
            RoomParticipation participation,
            AiQuota quota,
            StringRedisTemplate redis,
            JsonMapper json,
            @Value("${pingpong.voice-command.answer-wait:10s}") Duration answerWait) {
        this.interpreter = interpreter;
        this.screen = screen;
        this.publisher = publisher;
        this.participation = participation;
        this.quota = quota;
        this.redis = redis;
        this.json = json;
        this.answerWait = answerWait;
    }

    @PreDestroy
    void stopTimers() {
        timers.shutdownNow();
        names.shutdownNow();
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
        var question = questions.get(me);
        if (question != null && System.nanoTime() - question.endsAt() >= 0) {
            // 타이머가 밀려 아직 남아 있는 질문이다.
            expire(question);
            question = null;
        }
        if (request.commandId() != null) {
            if (question == null || !question.commandId().equals(request.commandId())) {
                return expired(request.commandId());
            }
            return answer(question, request.text())
                    .orElseGet(() ->
                            new VoiceCommandResponse(
                                    request.commandId(),
                                    VoiceCommandState.CLARIFYING,
                                    ErrorCode.COMMAND_NOT_FOUND.name(),
                                    null));
        }
        if (question != null) {
            // 질문 중에 다시 불러 한 말은 답일 수도, 새 명령일 수도 있다.
            var answered = answer(question, request.text());
            if (answered.isPresent()) return answered.get();
            end(question);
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
        Optional<PlayerCommand> understood;
        long started = System.nanoTime();
        try {
            quota.use(personId.get());
            understood = interpreter.interpret(text, lang, others, agreed);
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
        if (others.isEmpty()) {
            return finish(
                    commandId,
                    me,
                    lang,
                    VoiceCommandState.REJECTED,
                    ErrorCode.NOT_FOUND,
                    VoiceCommandTexts.noOneElse(lang));
        }
        var command = understood.get();
        // 둘만 있으면 이름을 말하지 않아도 누구인지 분명하다.
        var number =
                command.unsaid() && others.size() == 1
                        ? Optional.of(others.getFirst().number())
                        : command.number();
        if (number.isPresent()) {
            return change(commandId, me, lang, command.change(), find(others, number.get()));
        }
        var question =
                new Question(
                        commandId,
                        me,
                        lang,
                        command.change(),
                        others,
                        names.submit(() -> interpreter.candidates(lang, others, agreed)),
                        0);
        return ask(question, VoiceCommandTexts.askWho(lang, command.change()));
    }

    /** 답이 아니면 비운다. 질문은 그대로 남는다. */
    private Optional<VoiceCommandResponse> answer(Question question, String text) {
        var answer = VoiceAnswer.read(text, candidates(question));
        if (answer instanceof VoiceAnswer.NotAnswer) return Optional.empty();
        // 시간이 지나 질문이 끝나는 것과 답이 겹치면 먼저 끝낸 쪽만 처리한다.
        if (!questions.remove(question.me(), question)) {
            return Optional.of(expired(question.commandId()));
        }
        return Optional.of(
                switch (answer) {
                    case VoiceAnswer.Picked(var numbers) -> pick(question, numbers);
                    default ->
                            finish(
                                    question.commandId(),
                                    question.me(),
                                    question.lang(),
                                    VoiceCommandState.CANCELLED,
                                    null,
                                    VoiceCommandTexts.cancelled(question.lang()));
                });
    }

    private static List<VoiceAnswer.Candidate> candidates(Question question) {
        try {
            return question.candidates().get(NAMES_WAIT.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        } catch (TimeoutException | ExecutionException ex) {
            log.warn("음성 명령의 답에 쓸 이름이 아직 없습니다: {}", ex.getClass().getSimpleName());
        }
        return VoiceCommandInterpreter.candidates(question.others(), List.of());
    }

    private VoiceCommandResponse pick(Question question, List<Integer> numbers) {
        var people = numbers.stream().map(it -> find(question.others(), it)).toList();
        return switch (people.size()) {
            case 0 -> ask(question, VoiceCommandTexts.askWho(question.lang(), question.change()));
            case 1 ->
                    change(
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
        var endsAt = System.nanoTime() + answerWait.toNanos();
        var asked =
                new Question(
                        question.commandId(),
                        question.me(),
                        question.lang(),
                        question.change(),
                        question.others(),
                        question.candidates(),
                        endsAt);
        var earlier = questions.put(question.me(), asked);
        if (earlier != null) {
            // 두 명령을 함께 해석하다 둘 다 되물었다. 나중 질문만 남기고 앞 질문은 끝났다고 알린다.
            show(
                    earlier.commandId(),
                    earlier.me(),
                    earlier.change(),
                    VoiceCommandState.CANCELLED,
                    null,
                    ErrorCode.CONFIRM_EXPIRED.name(),
                    null);
            notifyWorker(earlier);
        }
        timers.schedule(() -> expire(asked), answerWait.toMillis(), TimeUnit.MILLISECONDS);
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
            // 화면이 바꾸지 못하는 이유는 대상이 나간 것뿐이다.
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
        var state =
                switch (code) {
                    case CONSENT_REQUIRED, AI_LIMIT_REACHED -> VoiceCommandState.REJECTED;
                    default -> VoiceCommandState.FAILED;
                };
        return finish(commandId, me, lang, state, code, VoiceCommandTexts.failed(lang, code));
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

    /** 답이 없었다. 게임 중이라 못 들은 것일 수 있어 말로 다시 알리지는 않는다. */
    private void expire(Question question) {
        try {
            if (end(question)) notifyWorker(question);
        } catch (RuntimeException ex) {
            log.warn("음성 명령의 질문을 끝내지 못했습니다: {}", ex.getClass().getSimpleName());
        }
    }

    private boolean end(Question question) {
        if (!questions.remove(question.me(), question)) return false;
        show(
                question.commandId(),
                question.me(),
                question.change(),
                VoiceCommandState.CANCELLED,
                null,
                ErrorCode.CONFIRM_EXPIRED.name(),
                null);
        return true;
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

    /** 워커가 그 사람의 다음 말을 다시 통역하게 한다. 알림을 놓쳐도 워커가 12초 뒤에 스스로 돌아온다. */
    private void notifyWorker(Question question) {
        var channel = "room:" + question.me().roomId();
        try {
            var state = redis.opsForValue().get(channel + ":state");
            var event =
                    json.createObjectNode()
                            .put("type", "agent.pending_ended")
                            .put(
                                    "version",
                                    state == null
                                            ? 0
                                            : json.readTree(state).path("version").asInt(0));
            event.putObject("data")
                    .put("command_id", question.commandId())
                    .put("participant_id", question.me().participantId())
                    .putNull("reply");
            redis.convertAndSend(channel, json.writeValueAsString(event));
        } catch (DataAccessException | JacksonException ex) {
            log.warn("질문이 끝났다고 워커에 알리지 못했습니다: {}", ex.getClass().getSimpleName());
        }
    }

    private static long millisSince(long started) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);
    }
}
