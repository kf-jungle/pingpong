package com.pingpong.api.room;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.glossary.RoomGlossarySnapshots;
import jakarta.annotation.PreDestroy;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** 방 행을 잠근 동안 변경을 준비하고, 커밋된 참여자와 용어집만 워커에 공개한다. */
@Service
public class RoomStateService {
    private static final Logger log = LoggerFactory.getLogger(RoomStateService.class);
    private static final int CAS_ATTEMPTS = 4;
    private static final int MAX_RETRIES = 6;
    // 커밋 순서와 콜백 순서는 다를 수 있다. 최신 상태와 일치할 때만 상태와 알림을 함께 공개한다.
    private static final RedisScript<Long> PUBLISH =
            RedisScript.of(
                    """
                    if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end
                    redis.call('SET', KEYS[1], ARGV[2])
                    for i = 4, #ARGV do redis.call('PUBLISH', ARGV[3], ARGV[i]) end
                    return 1
                    """,
                    Long.class);
    private final JdbcClient db;
    private final StringRedisTemplate redis;
    private final RoomGlossarySnapshots glossaries;
    private final JsonMapper json;
    private final TransactionTemplate transactions;
    private final ScheduledExecutorService retries =
            Executors.newSingleThreadScheduledExecutor(
                    Thread.ofPlatform().daemon().name("room-state-retry").factory());

    @PreDestroy
    void stopRetries() {
        retries.shutdownNow();
    }

    RoomStateService(
            JdbcClient db,
            StringRedisTemplate redis,
            RoomGlossarySnapshots glossaries,
            JsonMapper json,
            PlatformTransactionManager transactionManager) {
        this.db = db;
        this.redis = redis;
        this.glossaries = glossaries;
        this.json = json;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    void onRoomCreated(String roomId, String game, @Nullable String map) {
        // 최초 입장이 실패하면 아직 방 상태를 쓰지 못한 경우에도 용어집을 정리한다.
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCompletion(int status) {
                        if (status == STATUS_ROLLED_BACK) {
                            glossaries.deleteAll(roomId);
                        }
                    }
                });
        int glossaryVersion = glossaries.createForNewRoom(roomId, game, map);
        TransactionSynchronizationManager.bindSynchronizedResource(
                stateKey(roomId), emptyState(roomId, game, map, glossaryVersion));
    }

    private ObjectNode emptyState(
            String roomId, String game, @Nullable String map, int glossaryVersion) {
        var state =
                json.createObjectNode()
                        .put("room_id", roomId)
                        .put("game", game)
                        .put("map", map)
                        .put("version", 0)
                        .put("glossary_version", glossaryVersion);
        state.putArray("participants");
        return state;
    }

    private ObjectNode initialState(String roomId, @Nullable String previous) {
        if (previous != null) return parseState(roomId, previous);
        var created = (ObjectNode) TransactionSynchronizationManager.getResource(stateKey(roomId));
        if (created != null) return created;

        // 최초 공개가 실패했을 때 저장만 하고 확정하지 않은 상위 용어집을 임의로 선택하지 않는다.
        validateGlossary(roomId, 1);
        return db.sql("SELECT game, map FROM rooms WHERE room_id = ?")
                .param(roomId)
                .query((rs, row) ->
                        emptyState(roomId, rs.getString("game"), rs.getString("map"), 1))
                .single();
    }

    @Transactional(propagation = Propagation.MANDATORY)
    void onParticipantJoined(String roomId, String participantId) {
        var participants = activeParticipants(roomId);
        if (participants.stream().noneMatch(p -> id(p).equals(participantId))) {
            throw new IllegalStateException("입장한 참여자가 없습니다.");
        }
        prepare(roomId, participants, null);
    }

    private List<ObjectNode> activeParticipants(String roomId) {
        return db.sql(
                        """
                        SELECT participant_id, number, nickname, speak_lang, listen_lang, interpretation_on,
                               voice_clone_on, voice_sample_id, transcript_consent
                        FROM participants
                        WHERE room_id = ? AND left_at IS NULL ORDER BY number
                        """)
                .param(roomId)
                .query((rs, row) -> {
                    int number = rs.getInt("number");
                    return json.createObjectNode()
                            .put("participant_id", rs.getString("participant_id"))
                            .put("number", number)
                            .put("nickname", rs.getString("nickname"))
                            .put("speak_lang", rs.getString("speak_lang"))
                            .put("listen_lang", rs.getString("listen_lang"))
                            .put("interpretation_on", rs.getBoolean("interpretation_on"))
                            .put("voice_clone_on", rs.getBoolean("voice_clone_on"))
                            .put("voice_sample_id", rs.getString("voice_sample_id"))
                            .put(
                                    "default_voice_id",
                                    String.format(Locale.ROOT, "default_%02d", number))
                            .put("transcript_consent", rs.getBoolean("transcript_consent"));
                })
                .list();
    }

    /** 용어집을 먼저 저장한 뒤 호출한다. 늦게 도착한 이전 버전이나 중복 요청은 무시한다. */
    @Transactional
    public void updateGlossaryVersion(String roomId, int glossaryVersion) {
        if (!lockRoom(roomId)) throw new ApiException(ErrorCode.NOT_FOUND);
        prepare(roomId, activeParticipants(roomId), glossaryVersion);
    }

    private boolean lockRoom(String roomId) {
        return db.sql("SELECT room_id FROM rooms WHERE room_id = ? FOR UPDATE")
                .param(roomId)
                .query(String.class)
                .optional()
                .isPresent();
    }

    private void validateGlossary(String roomId, int glossaryVersion) {
        String value = redis.opsForValue().get("room:" + roomId + ":glossary:v" + glossaryVersion);
        if (value == null) {
            throw new IllegalStateException("새 용어집이 아직 저장되지 않았습니다.");
        }
        var glossary = json.readTree(value);
        if (!glossary.path("glossary_version").isInt()
                || glossary.path("glossary_version").intValue() != glossaryVersion
                || (glossary.has("room_id") && !roomId.equals(glossary.path("room_id").asString()))
                || !glossary.path("terms").isArray()) {
            throw new IllegalStateException("저장된 용어집의 방, 버전 또는 용어 목록이 올바르지 않습니다.");
        }
        for (var term : glossary.required("terms")) {
            validateTerm(term);
        }
    }

    private static void validateTerm(JsonNode term) {
        // 워커의 Term(**term)은 정의되지 않은 필드도 받지 않는다.
        if (!term.isObject()
                || term.size() != 5
                || !term.path("term_id").isString()
                || !term.path("layer").isString()
                || !term.path("source_text").isString()
                || !term.path("source_lang").isString()
                || !term.path("translations").isObject()) {
            throw new IllegalStateException("용어집 항목의 필드가 올바르지 않습니다.");
        }
        for (var translation : term.required("translations")) {
            if (!translation.isString()) {
                throw new IllegalStateException("언어별 번역은 문자열이어야 합니다.");
            }
        }
    }

    private ObjectNode parseState(String roomId, String previous) {
        if (!(json.readTree(previous) instanceof ObjectNode state)
                || !roomId.equals(state.path("room_id").asString())
                || !state.path("version").isInt()
                || !state.path("glossary_version").isInt()
                || !state.path("participants").isArray()) {
            throw new IllegalStateException("저장된 방 상태가 올바르지 않습니다.");
        }
        return state;
    }

    private static String id(JsonNode participant) {
        return participant.required("participant_id").asString();
    }

    private void prepare(String roomId, List<ObjectNode> participants, @Nullable Integer glossary) {
        String key = stateKey(roomId);
        String previous = redis.opsForValue().get(key);
        var initial = initialState(roomId, previous);
        if (glossary != null) {
            if (glossary > initial.required("glossary_version").intValue())
                validateGlossary(roomId, glossary);
            else if (previous != null) return;
        }
        var stale = staleParticipants(initial, participants);
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCompletion(int status) {
                        if (status == STATUS_COMMITTED) {
                            if (!publish(
                                    roomId, previous, initial, participants, stale, glossary)) {
                                int version = initial.required("glossary_version").intValue();
                                scheduleRetry(
                                        roomId,
                                        glossary == null ? version : Math.max(version, glossary),
                                        1);
                            }
                        } else if (status == STATUS_ROLLED_BACK && !stale.isEmpty()) {
                            if (!publish(roomId, previous, initial, List.of(), stale, null)) {
                                scheduleRetry(
                                        roomId, initial.required("glossary_version").intValue(), 1);
                            }
                        }
                    }
                });
    }

    private static Set<String> staleParticipants(
            ObjectNode initial, List<ObjectNode> participants) {
        // 잠금 시점에 이미 취소된 참여자만 제거한다. 이후 입장한 사람은 이 목록에 없다.
        var stale = new HashSet<String>();
        for (var p : initial.required("participants")) stale.add(id(p));
        for (var p : participants) stale.remove(id(p));
        return stale;
    }

    // 프로필이나 이전 상태를 큐에 넣지 않는다. 방이 종료됐으면 다시 만들지 않는다.
    private void scheduleRetry(String roomId, int version, int attempt) {
        if (attempt > MAX_RETRIES) {
            log.error("방 상태 공개 재시도 한도를 초과했습니다.");
            return;
        }
        retries.schedule(
                () -> {
                    try {
                        if (Boolean.TRUE.equals(
                                transactions.execute(status -> reconcile(roomId, version)))) return;
                    } catch (RuntimeException error) {
                        log.warn(
                                "방 상태 복구 실패 (시도 {}, 원인 {})",
                                attempt,
                                error.getClass().getSimpleName());
                    }
                    scheduleRetry(roomId, version, attempt + 1);
                },
                250L << (attempt - 1),
                TimeUnit.MILLISECONDS);
    }

    private boolean reconcile(String roomId, int version) {
        if (!lockRoom(roomId)) return true;
        var participants = activeParticipants(roomId);
        if (participants.isEmpty()) return true;
        String previous = redis.opsForValue().get(stateKey(roomId));
        var initial = initialState(roomId, previous);
        if (version > initial.required("glossary_version").intValue())
            validateGlossary(roomId, version);
        return publish(
                roomId,
                previous,
                initial,
                participants,
                staleParticipants(initial, participants),
                version);
    }

    private boolean publish(
            String roomId,
            @Nullable String previous,
            ObjectNode initial,
            List<ObjectNode> participants,
            Set<String> stale,
            @Nullable Integer glossary) {
        String key = stateKey(roomId);
        for (int attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
            try {
                if (attempt > 0) {
                    previous = redis.opsForValue().get(key);
                    if (previous == null && initial.required("version").intValue() != 0) break;
                }
                var state = previous == null ? initial.deepCopy() : parseState(roomId, previous);
                var members = state.withArrayProperty("participants");
                int oldSize = members.size();
                members.removeIf(p -> stale.contains(id(p)));
                var existing = new HashSet<String>();
                for (var p : members) existing.add(id(p));

                var events = new ArrayList<String>();
                // 뒤의 입장이 먼저 공개되면 앞서 확정된 참여자도 함께 반영한다.
                for (var participant : participants) {
                    if (existing.add(id(participant))) {
                        members.add(participant);
                        events.add(event(state, "participant.joined", participant));
                    }
                }
                if (glossary != null && glossary > state.required("glossary_version").intValue()) {
                    state.put("glossary_version", glossary);
                    events.add(
                            event(
                                    state,
                                    "glossary.updated",
                                    json.createObjectNode().put("glossary_version", glossary)));
                }
                if (events.isEmpty() && oldSize == members.size()) return true;
                var args = new ArrayList<String>();
                args.add(previous == null ? "" : previous);
                args.add(json.writeValueAsString(state));
                args.add("room:" + roomId);
                args.addAll(events);
                if (Long.valueOf(1).equals(redis.execute(PUBLISH, List.of(key), args.toArray())))
                    return true;
            } catch (DataAccessException exception) {
                // 이미 확정된 입장을 실패로 응답하지 않는다. 응답만 유실되면 다음 조회에서 중복을 거른다.
                log.warn(
                        "방 상태 공개 실패 (시도 {}, 원인 {})",
                        attempt + 1,
                        exception.getClass().getSimpleName());
                break;
            }
        }
        return false;
    }

    private String event(ObjectNode state, String type, JsonNode data) {
        int version = state.required("version").intValue() + 1;
        state.put("version", version);
        return json.writeValueAsString(Map.of("type", type, "version", version, "data", data));
    }

    private static String stateKey(String roomId) {
        return "room:" + roomId + ":state";
    }
}
