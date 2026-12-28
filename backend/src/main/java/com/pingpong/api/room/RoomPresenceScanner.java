package com.pingpong.api.room;

import com.pingpong.api.auth.RoomParticipant;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** 웹훅과 소켓 종료를 놓치거나 서버가 재시작돼도 DB의 미퇴장 행부터 다시 대조한다. */
@Component
public class RoomPresenceScanner {
    private static final Logger log = LoggerFactory.getLogger(RoomPresenceScanner.class);
    private static final int BATCH = 64;
    private final RoomPresence presence;
    private final PartyRoomService rooms;
    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final Duration interval;
    private final Duration grace;
    // LiveKit의 지연이 공용 스케줄러의 Ping이나 동의 갱신을 막으면 정상 통화도 이탈로 보인다.
    private final ScheduledExecutorService worker =
            Executors.newSingleThreadScheduledExecutor(
                    Thread.ofPlatform().daemon().name("room-presence").factory());
    private String cursor = "";
    private final Set<RoomParticipant> pending = ConcurrentHashMap.newKeySet();

    RoomPresenceScanner(
            RoomPresence presence,
            PartyRoomService rooms,
            JdbcClient db,
            PlatformTransactionManager manager,
            @Value("${pingpong.room.presence-interval:5s}") Duration interval,
            @Value("${pingpong.room.reconnect-grace:60s}") Duration grace) {
        this.presence = presence;
        this.rooms = rooms;
        this.db = db;
        this.tx = new TransactionTemplate(manager);
        this.interval = interval;
        this.grace = grace;
    }

    @EventListener(ApplicationReadyEvent.class)
    void start() {
        worker.scheduleWithFixedDelay(
                this::scan, interval.toMillis(), interval.toMillis(), TimeUnit.MILLISECONDS);
    }

    @PreDestroy
    void stop() {
        worker.shutdownNow();
    }

    record Candidate(RoomParticipant me, long version, @Nullable String sid, boolean expired) {}

    /** 서명 검증을 마친 LiveKit 이탈과 방 소켓 종료는 같은 검사만 요청한다. */
    public void onDisconnected(RoomParticipant me) {
        if (!pending.add(me)) return;
        try {
            worker.execute(() -> {
                try {
                    db.sql(CANDIDATES + " AND room_id = ? AND participant_id = ?")
                            .params(me.roomId(), me.participantId())
                            .query(MAPPER)
                            .optional()
                            .ifPresent(this::check);
                } catch (RuntimeException ex) {
                    // 조회에 실패해도 다음 주기 검사가 같은 DB 기한에서 이어간다.
                    log.warn("단절 알림 확인 보류: {}", ex.getClass().getSimpleName());
                } finally {
                    pending.remove(me);
                }
            });
        } catch (RejectedExecutionException ex) {
            pending.remove(me);
            if (!worker.isShutdown()) throw ex;
        }
    }

    void scan() {
        try {
            var candidates = candidates();
            for (var candidate : candidates) {
                if (Thread.currentThread().isInterrupted()) return;
                try {
                    check(candidate);
                } catch (RuntimeException ex) {
                    // 확인 실패는 부재가 아니다. 기존 기한은 보존하고 다음 회차에 다시 본다.
                    log.warn("방 참여 상태 재확인 보류: {}", ex.getClass().getSimpleName());
                }
            }
            cursor = candidates.size() == BATCH ? candidates.getLast().me().participantId() : "";
        } catch (RuntimeException ex) {
            log.warn("미퇴장 참여자 조회 실패: {}", ex.getClass().getSimpleName());
        }
    }

    // 기존 버전에서 만든 참여는 복귀할 원래 세션을 확인할 수 없어 자동 정리하지 않는다.
    private static final String CANDIDATES =
            """
            SELECT room_id, participant_id, session_version, livekit_sid,
                   reconnect_deadline_at <= clock_timestamp() AS expired
            FROM participants
            WHERE left_at IS NULL AND owner_session_ref IS NOT NULL
              AND (reconnect_deadline_at IS NULL OR
                  (reconnect_deadline_at <= clock_timestamp()
                   AND (resume_until IS NULL OR resume_until <= clock_timestamp())))
            """;

    private static final RowMapper<Candidate> MAPPER =
            (rs, row) ->
                    new Candidate(
                            new RoomParticipant(
                                    rs.getString("room_id"), rs.getString("participant_id")),
                            rs.getLong("session_version"),
                            rs.getString("livekit_sid"),
                            rs.getBoolean("expired"));

    private List<Candidate> candidates() {
        return db.sql(CANDIDATES + " AND participant_id > ? ORDER BY participant_id LIMIT ?")
                .params(cursor, BATCH)
                .query(MAPPER)
                .list();
    }

    void check(Candidate candidate) {
        var me = candidate.me();
        var screenAbsent = presence.absent(me);
        // 소켓이 살아 있어도 이전 통화 SID가 남아 있으면 실제 통화가 교체됐는지 확인한다.
        if (!screenAbsent && candidate.sid() == null && !candidate.expired()) return;
        // 외부 HTTP 호출 동안 방을 잠그지 않는다. 응답이 늦으면 참여자 변경 번호로 거른다.
        var actual = presence.liveSid(me);
        if (actual != null) {
            // 새로운 SID의 통화 확정은 해당 화면의 PUT이 맡는다. 사라진 SID만 해제한다.
            if (candidate.expired()
                    || (candidate.sid() != null && !actual.equals(candidate.sid()))) {
                db.sql(
                                """
                                UPDATE participants SET reconnect_deadline_at = NULL,
                                    livekit_sid = CASE WHEN livekit_sid = ? THEN livekit_sid END,
                                    session_version = session_version + 1
                                WHERE room_id = ? AND participant_id = ? AND session_version = ? AND left_at IS NULL
                                  AND (resume_until IS NULL OR resume_until <= clock_timestamp())
                                """)
                        .params(actual, me.roomId(), me.participantId(), candidate.version())
                        .update();
            }
            return;
        }
        if (!screenAbsent) return;
        if (candidate.expired()) {
            rooms.leaveExpired(me, candidate.version());
            return;
        }
        tx.executeWithoutResult(status -> {
            var current =
                    db.sql(
                                    """
                                    SELECT participant_id FROM participants WHERE room_id = ? AND participant_id = ?
                                      AND session_version = ? AND left_at IS NULL AND reconnect_deadline_at IS NULL
                                    FOR UPDATE
                                    """)
                            .params(me.roomId(), me.participantId(), candidate.version())
                            .query(String.class)
                            .optional();
            if (current.isEmpty() || !presence.absent(me)) return;
            // 복귀 요청만 반복해도 최초 유예는 시작한다. 예약이 먼저 확보한 버전은 토큰 교체와
            // 새 통화 확인에 그대로 사용해야 하므로 예약 중에는 번호를 건드리지 않는다.
            db.sql(
                            """
                            UPDATE participants SET reconnect_deadline_at = clock_timestamp() + ? * interval '1 millisecond',
                                    session_version = CASE WHEN resume_until > clock_timestamp()
                                                           THEN session_version ELSE session_version + 1 END
                            WHERE participant_id = ?
                            """)
                    .params(grace.toMillis(), me.participantId())
                    .update();
        });
    }
}
