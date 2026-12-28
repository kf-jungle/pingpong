package com.pingpong.api.room;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.websocket.RoomSessionRegistry;
import io.livekit.server.RoomServiceClient;
import io.livekit.server.okhttp.OkHttpFactory;
import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** 방 소켓의 현재 토큰 응답과 LiveKit의 실제 접속을 구별한다. */
@Service
public class RoomPresence {
    private static final Logger log = LoggerFactory.getLogger(RoomPresence.class);
    private static final String TTL_SECONDS = "180";

    // 같은 토큰으로 열린 다른 탭의 응답은 유지한다. 토큰이 바뀌면 구 응답은 관찰 기준에만 쓰인다.
    private static final RedisScript<Long> PONG =
            RedisScript.of(
                    """
                    if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
                    local t = redis.call('TIME')
                    local now = t[1] * 1000 + math.floor(t[2] / 1000)
                    redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now - tonumber(ARGV[3]))
                    redis.call('ZADD', KEYS[2], now, ARGV[1] .. ':' .. ARGV[2], now, 'observed_from_ms')
                    redis.call('EXPIRE', KEYS[2], ARGV[4])
                    return 1
                    """,
                    Long.class);

    // 마지막으로 응답한 소켓이 닫혔으면 무응답 관찰 시간을 다시 기다리지 않는다.
    // 토큰이 교체됐거나 키가 유실된 경우는 새 화면을 끊김으로 간주하지 않는다.
    private static final RedisScript<Long> CLOSED =
            RedisScript.of(
                    """
                    if redis.call('ZREM', KEYS[2], ARGV[1] .. ':' .. ARGV[2]) == 0 then return 0 end
                    if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
                    local t = redis.call('TIME')
                    local since = t[1] * 1000 + math.floor(t[2] / 1000) - tonumber(ARGV[3])
                    for _, member in ipairs(redis.call('ZRANGEBYSCORE', KEYS[2], since, '+inf')) do
                        if string.sub(member, 1, #ARGV[1] + 1) == ARGV[1] .. ':' then return 0 end
                    end
                    redis.call('ZADD', KEYS[2], 0, 'observed_from_ms')
                    return 1
                    """,
                    Long.class);

    // 1은 현재 토큰에서 받은 최근 응답, 0은 관찰 중, -1은 관찰 기간 동안 응답 없음이다.
    private static final RedisScript<Long> STATUS =
            RedisScript.of(
                    """
                    local t = redis.call('TIME')
                    local now = t[1] * 1000 + math.floor(t[2] / 1000)
                    local observed = redis.call('ZSCORE', KEYS[2], 'observed_from_ms')
                    if not observed then
                        if ARGV[2] == 'observe' then
                            redis.call('ZADD', KEYS[2], now, 'observed_from_ms')
                            redis.call('EXPIRE', KEYS[2], ARGV[3])
                        end
                        return 0
                    end
                    local since = now - tonumber(ARGV[1])
                    if tonumber(observed) <= since then return -1 end
                    local token = redis.call('GET', KEYS[1])
                    if token then
                        for _, member in ipairs(redis.call('ZRANGEBYSCORE', KEYS[2], since, '+inf')) do
                            if string.sub(member, 1, #token + 1) == token .. ':' then return 1 end
                        end
                    end
                    return 0
                    """,
                    Long.class);

    private final StringRedisTemplate redis;
    private final RoomSessionRegistry sockets;
    private final JdbcClient db;
    private final RoomServiceClient livekit;
    private final JsonMapper json;
    private final String timeoutMillis;

    RoomPresence(
            StringRedisTemplate redis,
            RoomSessionRegistry sockets,
            JdbcClient db,
            JsonMapper json,
            @Value("${livekit.url}") String url,
            @Value("${livekit.api-key}") String key,
            @Value("${livekit.api-secret}") String secret,
            @Value("${pingpong.room.presence-timeout:45s}") Duration timeout) {
        this.redis = redis;
        this.sockets = sockets;
        this.db = db;
        this.json = json;
        this.timeoutMillis = Long.toString(timeout.toMillis());
        this.livekit =
                RoomServiceClient.createClient(
                        url,
                        key,
                        secret,
                        new OkHttpFactory(
                                false, builder -> builder.callTimeout(2, TimeUnit.SECONDS)));
    }

    private static String key(RoomParticipant me) {
        return "room:" + me.roomId() + ":presence:" + me.participantId();
    }

    public boolean online(RoomParticipant me) {
        return status(me, "read") == 1;
    }

    boolean absent(RoomParticipant me) {
        return status(me, "observe") == -1;
    }

    private long status(RoomParticipant me, String operation) {
        try {
            var state =
                    redis.execute(
                            STATUS,
                            List.of(RoomTokenService.key(me), key(me)),
                            timeoutMillis,
                            operation,
                            TTL_SECONDS);
            if (state != null) return state;
        } catch (DataAccessException ex) {
            log.warn("방 화면 응답 확인 실패: {}", ex.getClass().getSimpleName());
        }
        throw new ApiException(ErrorCode.ROOM_SESSION_UNAVAILABLE);
    }

    @Transactional
    public void pong(RoomParticipant me, String tokenHash, String socketId) {
        // 퇴장·복귀와 직렬화하고 현재 토큰 확인과 시각 기록은 원자적으로 처리한다.
        var waiting =
                db.sql(
                                """
                                SELECT reconnect_deadline_at IS NOT NULL OR resume_until IS NOT NULL
                                FROM participants WHERE room_id = ? AND participant_id = ? AND left_at IS NULL FOR UPDATE
                                """)
                        .params(me.roomId(), me.participantId())
                        .query(Boolean.class)
                        .optional();
        if (waiting.isEmpty()) return;
        var saved =
                redis.execute(
                        PONG,
                        List.of(RoomTokenService.key(me), key(me)),
                        tokenHash,
                        socketId,
                        timeoutMillis,
                        TTL_SECONDS);
        if (Long.valueOf(1).equals(saved) && waiting.get()) {
            db.sql(
                            """
                            UPDATE participants SET reconnect_deadline_at = NULL, resume_until = NULL
                            WHERE room_id = ? AND participant_id = ? AND left_at IS NULL
                            """)
                    .params(me.roomId(), me.participantId())
                    .update();
        }
    }

    public boolean closed(RoomParticipant me, String tokenHash, String socketId) {
        try {
            return Long.valueOf(1)
                    .equals(
                            redis.execute(
                                    CLOSED,
                                    List.of(RoomTokenService.key(me), key(me)),
                                    tokenHash,
                                    socketId,
                                    timeoutMillis));
        } catch (DataAccessException ex) {
            log.warn("닫힌 방 화면의 응답 정리 실패: {}", ex.getClass().getSimpleName());
            return false;
        }
    }

    public void clear(RoomParticipant me) {
        redis.delete(key(me));
    }

    public void replaced(RoomParticipant me) {
        sockets.closeReplacedSessions(me);
    }

    /** API 경로 오타나 서버 장애를 이탈로 오인하지 않도록 명시적인 not_found만 부재로 본다. */
    public @Nullable String liveSid(RoomParticipant me) {
        try {
            var response = livekit.getParticipant(me.roomId(), me.participantId()).execute();
            var participant = response.body();
            if (response.isSuccessful()
                    && participant != null
                    && me.participantId().equals(participant.getIdentity())
                    && !participant.getSid().isBlank()) {
                return participant.getSid();
            }
            try (var error = response.errorBody()) {
                if (response.code() == 404
                        && error != null
                        && "not_found"
                                .equals(json.readTree(error.string()).path("code").asString()))
                    return null;
            }
        } catch (IOException | RuntimeException ex) {
            log.warn("통화 접속 확인 실패: {}", ex.getClass().getSimpleName());
        }
        throw new ApiException(ErrorCode.ROOM_SESSION_UNAVAILABLE);
    }
}
