package com.pingpong.api.room;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.call.CallConnectionService;
import com.pingpong.api.translation.RecentUtterances;
import jakarta.annotation.PreDestroy;
import java.util.Optional;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 즉시 정리 직전이나 재시도 중 서버가 중지돼도 퇴장 커밋에서 이어서 처리한다. */
@Component
class RoomCleanupJobs {
    private static final Logger log = LoggerFactory.getLogger(RoomCleanupJobs.class);
    private final JdbcClient db;
    private final RoomStateService state;
    private final RoomTokenService tokens;
    private final RoomPresence presence;
    private final CallConnectionService calls;
    private final RecentUtterances utterances;

    // LiveKit 응답을 기다리는 중에도 다른 방의 재접속 판정과 소켓 Ping은 계속된다.
    private final ScheduledExecutorService worker =
            Executors.newSingleThreadScheduledExecutor(
                    Thread.ofPlatform().daemon().name("room-cleanup").factory());

    RoomCleanupJobs(
            JdbcClient db,
            RoomStateService state,
            RoomTokenService tokens,
            RoomPresence presence,
            CallConnectionService calls,
            RecentUtterances utterances) {
        this.db = db;
        this.state = state;
        this.tokens = tokens;
        this.presence = presence;
        this.calls = calls;
        this.utterances = utterances;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    void enqueue(RoomParticipant me, boolean roomEnded) {
        db.sql(
                        """
                        INSERT INTO room_cleanup_jobs(room_id, participant_id, room_ended)
                        VALUES (?, ?, ?)
                        """)
                .params(me.roomId(), me.participantId(), roomEnded)
                .update();
    }

    @EventListener(ApplicationReadyEvent.class)
    void start() {
        worker.scheduleWithFixedDelay(this::scan, 0, 2, TimeUnit.SECONDS);
    }

    @PreDestroy
    void stop() {
        worker.shutdownNow();
    }

    private record Job(RoomParticipant me, boolean roomEnded, boolean redisDone, int attempt) {}

    // 한 문장으로 선점하고 DB 연결을 반환한다. 실패하거나 중지되면 10초~5분 뒤 다시 선점할 수 있다.
    private Optional<Job> claim() {
        return db.sql(
                        """
                        UPDATE room_cleanup_jobs j SET attempts = attempts + 1,
                            next_attempt_at = clock_timestamp() +
                                least(300, 10 * (1 << least(attempts, 5))) * interval '1 second'
                        WHERE (room_id, participant_id) = (
                            SELECT room_id, participant_id FROM room_cleanup_jobs
                            WHERE next_attempt_at <= statement_timestamp()
                            ORDER BY next_attempt_at LIMIT 1 FOR UPDATE SKIP LOCKED
                        )
                        RETURNING room_id, participant_id, room_ended, redis_done, attempts
                        """)
                .query((rs, row) ->
                        new Job(
                                new RoomParticipant(rs.getString(1), rs.getString(2)),
                                rs.getBoolean(3),
                                rs.getBoolean(4),
                                rs.getInt(5)))
                .optional();
    }

    void scan() {
        try {
            for (int i = 0; i < 32 && !Thread.currentThread().isInterrupted(); i++) {
                var job = claim().orElse(null);
                if (job == null) return;
                try {
                    clean(job);
                } catch (RuntimeException error) {
                    log.warn(
                            "퇴장 정리 보류 (시도 {}, 원인 {})",
                            job.attempt(),
                            error.getClass().getSimpleName());
                }
            }
        } catch (RuntimeException error) {
            log.warn("퇴장 정리 작업 조회 실패: {}", error.getClass().getSimpleName());
        }
    }

    private void clean(Job job) {
        var me = job.me();
        boolean synced = job.redisDone() || cleanRedis(job);
        if (presence.liveSid(me) != null) {
            // disconnect는 비동기 요청이다. 다음 조회에서 실제 부재까지 확인해야 한다.
            calls.disconnect(me.roomId(), me.participantId());
            return;
        }
        if (!synced) return;
        db.sql(
                        """
                        DELETE FROM room_cleanup_jobs
                        WHERE room_id = ? AND participant_id = ? AND attempts = ?
                        """)
                .params(me.roomId(), me.participantId(), job.attempt())
                .update();
    }

    private boolean cleanRedis(Job job) {
        var me = job.me();
        try {
            tokens.revoke(me.roomId(), me.participantId());
            presence.clear(me);
            utterances.forget(me);
            if (!state.reconcileCommitted(me.roomId(), null, job.roomEnded())) return false;
            // LiveKit 장애가 이어져도 이미 반영한 방의 명단과 용어집은 다시 처리하지 않는다.
            return db.sql(
                                    """
                                    UPDATE room_cleanup_jobs SET redis_done = true
                                    WHERE room_id = ? AND participant_id = ? AND attempts = ?
                                    """)
                            .params(me.roomId(), me.participantId(), job.attempt())
                            .update()
                    == 1;
        } catch (RuntimeException ex) {
            // Redis 장애가 실제 통화 확인을 막거나, 반대로 통화 조회 장애로 방 상태가 남지 않게 한다.
            log.warn(
                    "퇴장 후 Redis 정리 보류 (시도 {}, 원인 {})",
                    job.attempt(),
                    ex.getClass().getSimpleName());
            return false;
        }
    }
}
