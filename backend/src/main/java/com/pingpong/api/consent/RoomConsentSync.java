package com.pingpong.api.consent;

import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionException;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@Component
class RoomConsentSync {
    private static final Logger log = LoggerFactory.getLogger(RoomConsentSync.class);
    // 다른 참여자나 용어집이 먼저 바뀌면 새 스냅샷을 읽고 다시 적용한다.
    private static final DefaultRedisScript<Long> SAVE =
            new DefaultRedisScript<>(
                    """
                    if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
                    redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
                    redis.call('PUBLISH', ARGV[3], ARGV[4])
                    return 1
                    """,
                    Long.class);
    private final JdbcTemplate db;
    private final StringRedisTemplate redis;
    private final JsonMapper json;
    private final TransactionTemplate tx;

    RoomConsentSync(
            JdbcTemplate db,
            StringRedisTemplate redis,
            JsonMapper json,
            PlatformTransactionManager manager) {
        this.db = db;
        this.redis = redis;
        this.json = json;
        tx = new TransactionTemplate(manager);
    }

    @Scheduled(fixedDelay = 3000)
    void retry() {
        var ids =
                db.queryForList(
                        """
                        SELECT participant_id FROM participants
                        WHERE left_at IS NULL AND consent_sync_at <= now()
                        ORDER BY consent_sync_at LIMIT 32
                        """,
                        String.class);
        for (var id : ids) sendPending(id);
    }

    private record State(String roomId, boolean cloneOn, String sampleId, boolean transcript) {}

    void sendPending(String id) {
        try {
            tx.executeWithoutResult(status -> {
                // 같은 참여자의 두 변경이 겹쳐도 DB에 마지막으로 확정된 값만 반영한다.
                var rows =
                        db.query(
                                """
                                SELECT room_id, voice_clone_on, voice_sample_id, transcript_consent
                                FROM participants WHERE participant_id=? AND left_at IS NULL
                                AND consent_sync_at IS NOT NULL FOR UPDATE SKIP LOCKED
                                """,
                                (rs, n) ->
                                        new State(
                                                rs.getString(1),
                                                rs.getBoolean(2),
                                                rs.getString(3),
                                                rs.getBoolean(4)),
                                id);
                if (rows.isEmpty()) return;
                boolean done = publish(id, rows.getFirst());
                db.update(
                        """
                        UPDATE participants SET consent_sync_at =
                        CASE WHEN ? THEN NULL ELSE clock_timestamp() + interval '5 seconds' END
                        WHERE participant_id=?
                        """,
                        done,
                        id);
            });
        } catch (DataAccessException | JacksonException | TransactionException error) {
            log.warn("동의 상태 동기화를 재시도합니다. {}", error.getClass().getSimpleName());
        }
    }

    private boolean publish(String id, State value) {
        var channel = "room:" + value.roomId();
        var key = channel + ":state";
        for (int attempt = 0; attempt < 3; attempt++) {
            String raw = redis.opsForValue().get(key);
            // 입장 처리에서 초기 상태를 쓰기 전이거나 이미 종료된 방을 임의로 만들지 않는다.
            if (raw == null) return false;
            if (!(json.readTree(raw) instanceof ObjectNode state)
                    || !value.roomId().equals(state.path("room_id").asString())
                    || !state.path("version").isIntegralNumber()
                    || !state.path("participants").isArray()) return false;
            ObjectNode target = null;
            for (var item : state.path("participants")) {
                if (item instanceof ObjectNode obj
                        && id.equals(obj.path("participant_id").asString())) {
                    if (target != null) return false;
                    target = obj;
                }
            }
            if (target == null) return false;
            var before = target.deepCopy();
            target.put("voice_clone_on", value.cloneOn());
            target.put("voice_sample_id", value.sampleId());
            target.put("transcript_consent", value.transcript());
            if (before.equals(target)) return true;
            long version = state.get("version").longValue() + 1;
            state.put("version", version);
            var event =
                    json.createObjectNode().put("type", "settings.updated").put("version", version);
            var data = event.putObject("data").put("participant_id", id);
            if (!before.path("voice_clone_on").equals(target.path("voice_clone_on")))
                data.put("voice_clone_on", value.cloneOn());
            Long saved =
                    redis.execute(
                            SAVE,
                            List.of(key),
                            raw,
                            json.writeValueAsString(state),
                            channel,
                            json.writeValueAsString(event));
            if (Long.valueOf(1).equals(saved)) return true;
        }
        return false;
    }
}
