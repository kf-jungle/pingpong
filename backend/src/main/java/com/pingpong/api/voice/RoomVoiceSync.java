package com.pingpong.api.voice;

import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@Component
class RoomVoiceSync {
    private static final Logger log = LoggerFactory.getLogger(RoomVoiceSync.class);
    private final JdbcClient db;
    private final StringRedisTemplate redis;
    private final JsonMapper json;
    private final TransactionTemplate transactions;
    private static final DefaultRedisScript<Long> SAVE =
            new DefaultRedisScript<>(
                    """
                    if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
                    redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
                    redis.call('PUBLISH', ARGV[3], ARGV[4])
                    return 1
                    """,
                    Long.class);

    RoomVoiceSync(
            JdbcClient db,
            StringRedisTemplate redis,
            JsonMapper json,
            TransactionTemplate transactions) {
        this.db = db;
        this.redis = redis;
        this.json = json;
        this.transactions = transactions;
    }

    void retry() {
        var ids =
                db.sql(
                                "SELECT participant_id FROM voice_room_updates WHERE retry_at<=now() ORDER BY retry_at LIMIT 32")
                        .query(String.class)
                        .list();
        for (String id : ids) send(id);
    }

    private record Pending(
            String room, String sample, boolean enabled, String deleted, boolean left) {}

    void send(String id) {
        try {
            transactions.executeWithoutResult(tx -> {
                var rows =
                        db.sql(
                                        """
                                        SELECT p.room_id,p.voice_sample_id,p.voice_clone_on,u.deleted_sample_id,p.left_at IS NOT NULL
                                        FROM participants p JOIN voice_room_updates u USING(participant_id)
                                        WHERE participant_id=? ORDER BY u.deleted_sample_id FOR UPDATE OF p,u SKIP LOCKED
                                        """)
                                .param(id)
                                .query((rs, n) ->
                                        new Pending(
                                                rs.getString(1),
                                                rs.getString(2),
                                                rs.getBoolean(3),
                                                rs.getString(4),
                                                rs.getBoolean(5)))
                                .list();
                for (var row : rows) {
                    boolean done;
                    try {
                        done = publish(id, row);
                    } catch (RuntimeException ex) {
                        log.warn("방 목소리 변경 전송 보류. {}", ex.getClass().getSimpleName());
                        done = false;
                    }
                    String sql =
                            done
                                    ? "DELETE FROM voice_room_updates"
                                    : "UPDATE voice_room_updates SET retry_at=now()+interval '3 seconds'";
                    db.sql(sql + " WHERE participant_id=? AND deleted_sample_id=?")
                            .params(id, row.deleted())
                            .update();
                }
            });
        } catch (RuntimeException ex) {
            log.warn("방 목소리 변경을 다시 전송합니다. {}", ex.getClass().getSimpleName());
        }
    }

    private boolean publish(String id, Pending row) {
        String channel = "room:" + row.room();
        String key = channel + ":state";
        // 입장이나 다른 설정이 먼저 저장되면 다음 정리 주기까지 기본음이 나가지 않게 한다.
        for (int attempt = 0; attempt < 3; attempt++) {
            String raw = redis.opsForValue().get(key);
            if (raw == null) return row.left();
            if (!(json.readTree(raw) instanceof ObjectNode state)
                    || !row.room().equals(state.path("room_id").asString())
                    || !state.path("participants").isArray()
                    || !state.path("version").isIntegralNumber()) return false;
            ObjectNode target = null;
            for (var part : state.path("participants")) {
                if (part instanceof ObjectNode obj
                        && id.equals(obj.path("participant_id").asString())) {
                    if (target != null) return false;
                    target = obj;
                }
            }
            if (target == null && row.deleted().isEmpty()) return row.left();
            if (target != null && row.deleted().isEmpty()) {
                var before = target.deepCopy();
                target.put("voice_clone_on", row.enabled());
                target.put("voice_sample_id", row.sample());
                if (before.equals(target)) return true;
            }
            long version = state.path("version").longValue() + 1;
            state.put("version", version);
            var event = json.createObjectNode().put("version", version);
            if (row.deleted().isEmpty()) {
                event.put("type", "settings.updated")
                        .putObject("data")
                        .put("participant_id", id)
                        .put("voice_clone_on", row.enabled());
            } else {
                event.put("type", "voice_sample.deleted")
                        .putObject("data")
                        .put("voice_sample_id", row.deleted());
            }
            if (Long.valueOf(1)
                    .equals(
                            redis.execute(
                                    SAVE,
                                    List.of(key),
                                    raw,
                                    json.writeValueAsString(state),
                                    channel,
                                    json.writeValueAsString(event)))) return true;
        }
        return false;
    }
}
