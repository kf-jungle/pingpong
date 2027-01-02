package com.pingpong.api.agent;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.websocket.RoomEventPublisher;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * 되묻거나 확인을 받으려고 답을 기다리는 명령. 사람마다 하나씩 둔다.
 *
 * <p>서버 메모리에 둔다. 서버가 다시 켜지면 잊고, 그 답에는 {@code CONFIRM_EXPIRED} 로 답한다. 서버를 여러 대로 늘리면 답이 다른 서버로 갈 수
 * 있으므로 그때 옮긴다.
 */
@Component
class PendingCommands {

    private static final Logger log = LoggerFactory.getLogger(PendingCommands.class);

    sealed interface Pending {

        Turn turn();

        /** 명령 이름 */
        String command();
    }

    /**
     * 번호나 이름으로 하나를 고르게 한 질문. 답을 받은 쪽이 바뀔 수 있어 실행할 때 {@link Turn} 을 새로 받는다.
     *
     * @param shown 화면에 보여 줄 질문
     * @param spoken 들려줄 질문. 보기가 많으면 읽지 않는다.
     * @param candidates 답이 될 수 있는 보기
     * @param sameName 같은 이름이 둘 이상이면 번호로 다시 묻는 말
     * @param run 고른 번호로 이어 할 일
     */
    record Question(
            Turn turn,
            String command,
            String shown,
            String spoken,
            Supplier<List<VoiceAnswer.Candidate>> candidates,
            Function<List<Integer>, String> sameName,
            BiFunction<Turn, Integer, Outcome> run)
            implements Pending {

        Question by(Turn turn) {
            return new Question(turn, command, shown, spoken, candidates, sameName, run);
        }
    }

    /**
     * 실행해도 되는지 확인받는 명령
     *
     * @param run 좋다고 답하면 할 일
     */
    record Confirmation(Turn turn, String command, Function<Turn, Outcome> run)
            implements Pending {}

    /** 한 번 물은 질문. 같은 명령을 다시 물으면 새로 만들어, 앞 질문의 타이머가 새 질문을 끝내지 않는다. */
    static final class Held {

        private final Pending pending;
        private final long endsAt;

        private Held(Pending pending, long endsAt) {
            this.pending = pending;
            this.endsAt = endsAt;
        }

        Pending pending() {
            return pending;
        }
    }

    private final RoomEventPublisher publisher;
    private final StringRedisTemplate redis;
    private final JsonMapper json;
    private final Duration answerWait;
    private final Duration typedAnswerWait;
    private final Map<RoomParticipant, Held> waiting = new ConcurrentHashMap<>();
    private final ScheduledExecutorService timers =
            Executors.newSingleThreadScheduledExecutor(
                    Thread.ofPlatform().daemon().name("voice-command-answer").factory());

    PendingCommands(
            RoomEventPublisher publisher,
            StringRedisTemplate redis,
            JsonMapper json,
            @Value("${pingpong.voice-command.answer-wait:10s}") Duration answerWait,
            // 글은 읽고 적는 시간이 걸린다. 답을 기다리는 동안 그 사람의 통역이 멈추지도 않는다.
            @Value("${pingpong.typed-command.answer-wait:60s}") Duration typedAnswerWait) {
        this.publisher = publisher;
        this.redis = redis;
        this.json = json;
        this.answerWait = answerWait;
        this.typedAnswerWait = typedAnswerWait;
    }

    @PreDestroy
    void stopTimers() {
        timers.shutdownNow();
    }

    /** 이 사람이 답할 수 있는 질문. 없거나 시간이 지났으면 null 이다. */
    @Nullable Held find(RoomParticipant me) {
        var held = waiting.get(me);
        if (held != null && System.nanoTime() - held.endsAt >= 0) {
            // 타이머가 밀려 아직 남아 있는 질문이다.
            expire(held);
            return null;
        }
        return held;
    }

    /** 답을 기다리기 시작한다. 두 명령을 함께 해석하다 둘 다 물었으면 나중 것만 남기고 앞의 것은 끝났다고 알린다. */
    Held hold(Pending pending) {
        var wait = pending.turn().typed() ? typedAnswerWait : answerWait;
        var held = new Held(pending, System.nanoTime() + wait.toNanos());
        var earlier = waiting.put(pending.turn().me(), held);
        if (earlier != null) {
            showExpired(earlier.pending);
            notifyWorker(earlier.pending, null);
        }
        timers.schedule(() -> expire(held), wait.toMillis(), TimeUnit.MILLISECONDS);
        return held;
    }

    /** 질문을 끝낸다. 시간이 지나는 것과 답이 겹치면 먼저 끝낸 쪽만 참을 받는다. */
    boolean take(Held held) {
        return waiting.remove(held.pending.turn().me(), held);
    }

    boolean isWaiting(Held held) {
        return waiting.get(held.pending.turn().me()) == held;
    }

    /**
     * 새 명령이 와서 앞의 질문을 끝낸다.
     *
     * @param typed 입력창에 적은 명령이다. 말로 왔으면 워커가 새 명령의 응답을 받으므로 따로 알리지 않는다.
     */
    void replace(Held held, boolean typed) {
        if (!take(held)) return;
        showExpired(held.pending);
        if (typed) notifyWorker(held.pending, null);
    }

    /**
     * 답이 없었다. 게임 중이라 못 들은 것일 수 있어 말로 다시 알리지는 않는다.
     *
     * <p>타이머 스레드는 하나뿐이다. 한 사람의 느린 연결이 다른 사람의 질문을 붙잡지 않게 알리는 일은 따로 한다.
     */
    private void expire(Held held) {
        if (!take(held)) return;
        Thread.startVirtualThread(() -> {
            try {
                showExpired(held.pending);
            } catch (RuntimeException ex) {
                log.warn("질문이 끝났다고 화면에 알리지 못했습니다: {}", ex.getClass().getSimpleName());
            }
            notifyWorker(held.pending, null);
        });
    }

    private void showExpired(Pending pending) {
        var me = pending.turn().me();
        publisher.publishAgentReply(
                me.roomId(),
                me.participantId(),
                new AgentReply(
                        pending.turn().commandId(),
                        VoiceCommandState.CANCELLED,
                        pending.command(),
                        null,
                        ErrorCode.CONFIRM_EXPIRED.name(),
                        null));
    }

    /**
     * 워커가 그 사람의 다음 말을 다시 통역하게 한다. 알림을 놓쳐도 워커가 12초 뒤에 스스로 돌아온다. 글로 낸 명령의 질문은 워커가 모르므로 알리지 않는다.
     *
     * @param reply 말로도 알려야 할 때 읽어 줄 말
     */
    void notifyWorker(Pending pending, @Nullable VoiceCommandReply reply) {
        if (pending.turn().typed()) return;
        var me = pending.turn().me();
        var channel = "room:" + me.roomId();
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
                    .put("command_id", pending.turn().commandId())
                    .put("participant_id", me.participantId())
                    .set("reply", json.valueToTree(reply));
            redis.convertAndSend(channel, json.writeValueAsString(event));
        } catch (DataAccessException | JacksonException ex) {
            log.warn("질문이 끝났다고 워커에 알리지 못했습니다: {}", ex.getClass().getSimpleName());
        }
    }
}
