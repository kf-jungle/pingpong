package com.pingpong.api.room;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.glossary.RoomGlossarySnapshots;
import com.pingpong.api.glossary.RoomTermService;
import com.pingpong.api.voice.DefaultVoice;
import jakarta.annotation.PreDestroy;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.ConnectionHolder;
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
    // 목소리 복제와 기록 동의는 RoomVoiceSync와 RoomConsentSync가 맞추므로 여기서 비교하지 않는다.
    private static final List<String> SETTINGS =
            List.of("speak_lang", "listen_lang", "interpretation_on");
    // 커밋 순서와 콜백 순서는 다를 수 있다. 최신 상태와 일치할 때만 상태와 알림을 함께 공개한다.
    private static final RedisScript<Long> PUBLISH =
            RedisScript.of(
                    """
                    if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end
                    if ARGV[2] == '' then
                        redis.call('DEL', KEYS[1])
                    else
                        redis.call('SET', KEYS[1], ARGV[2])
                    end
                    for i = 4, #ARGV do redis.call('PUBLISH', ARGV[3], ARGV[i]) end
                    return 1
                    """,
                    Long.class);
    private final DataSource dataSource;
    private final JdbcClient db;
    private final StringRedisTemplate redis;
    private final RoomGlossarySnapshots glossaries;
    private final RoomTermService terms;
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
            DataSource dataSource,
            JdbcClient db,
            StringRedisTemplate redis,
            RoomGlossarySnapshots glossaries,
            RoomTermService terms,
            JsonMapper json,
            PlatformTransactionManager transactionManager) {
        this.dataSource = dataSource;
        this.db = db;
        this.redis = redis;
        this.glossaries = glossaries;
        this.terms = terms;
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
        var created = createdState(roomId);
        if (created != null) return created.deepCopy();

        // 최초 공개가 실패했을 때 저장만 하고 확정하지 않은 상위 용어집을 임의로 선택하지 않는다.
        // 첫 용어집은 공개하기 직전에 DB의 게임과 방 용어로 다시 만든다.
        return db.sql("SELECT game, map FROM rooms WHERE room_id = ?")
                .param(roomId)
                .query((rs, row) ->
                        emptyState(roomId, rs.getString("game"), rs.getString("map"), 1))
                .single();
    }

    /** 이 트랜잭션에서 만든 방의 상태. 용어집을 방금 저장했으므로 다시 만들지 않는다. */
    private static @Nullable ObjectNode createdState(String roomId) {
        return (ObjectNode) TransactionSynchronizationManager.getResource(stateKey(roomId));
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
                            .put("default_voice_id", DefaultVoice.forParticipantNumber(number))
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
        boolean stale = !staleParticipants(initial, participants).isEmpty();
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCompletion(int status) {
                        // 용어집을 바꾼 요청만 번호를 넘긴다. 입장이 지금 번호를 넘기면, 다시 시도하는 사이
                        // 복구한 방 상태가 앞 게임의 용어집으로 돌아간다.
                        if (status == STATUS_COMMITTED) {
                            publishOrRetry(roomId, glossary, false, 0);
                        } else if (status == STATUS_ROLLED_BACK && stale) {
                            // 앞선 롤백에서 남은 참여자만 정리하고 취소된 용어집은 적용하지 않는다.
                            publishOrRetry(roomId, null, false, 0);
                        }
                    }
                });
    }

    private static Set<String> staleParticipants(
            ObjectNode initial, List<ObjectNode> participants) {
        var stale = new HashSet<String>();
        for (var p : initial.required("participants")) stale.add(id(p));
        for (var p : participants) stale.remove(id(p));
        return stale;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    void onParticipantLeft(String roomId, boolean roomEnded) {
        // Redis 장애가 퇴장 확정을 막지 않도록 읽기도 커밋 이후에 한다.
        publishAfterCommit(roomId, roomEnded);
    }

    /** 저장한 언어와 통역 설정을 커밋 뒤에 공개한다. Redis 장애로 저장이 취소되지 않는다. */
    @Transactional(propagation = Propagation.MANDATORY)
    void onSettingsChanged(String roomId) {
        publishAfterCommit(roomId, false);
    }

    private void publishAfterCommit(String roomId, boolean roomEnded) {
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCompletion(int status) {
                        if (status == STATUS_COMMITTED) publishOrRetry(roomId, null, roomEnded, 0);
                    }
                });
    }

    // 프로필이나 이전 상태를 큐에 넣지 않는다. 방이 종료됐으면 다시 만들지 않는다.
    private void publishOrRetry(
            String roomId, @Nullable Integer version, boolean roomEnded, int attempt) {
        try {
            if (roomEnded || attempt > 0) {
                if (reconcileCommitted(roomId, version, roomEnded)) return;
            } else {
                if (reconcileAfterCompletion(roomId, version)) return;
            }
        } catch (SQLException | RuntimeException error) {
            log.warn("방 상태 공개 실패 (시도 {}, 원인 {})", attempt + 1, error.getClass().getSimpleName());
        }
        if (attempt >= MAX_RETRIES) {
            log.error("방 상태 공개 재시도 한도를 초과했습니다.");
            return;
        }
        retries.schedule(
                () -> publishOrRetry(roomId, version, roomEnded, attempt + 1),
                250L << attempt,
                TimeUnit.MILLISECONDS);
    }

    // DB에 기록한 퇴장 작업은 재시도 예약이 아니라 실제 반영 여부를 확인한다.
    boolean reconcileCommitted(String roomId, @Nullable Integer version, boolean roomEnded) {
        if (!roomEnded) {
            return Boolean.TRUE.equals(transactions.execute(status -> reconcile(roomId, version)));
        }
        // 상태가 사라져야 뒤늦은 용어집 변경도 새 스냅샷을 저장하지 못한다.
        if (!publish(roomId, List.of(), null, true)) return false;
        glossaries.deleteAll(roomId);
        return true;
    }

    private boolean reconcileAfterCompletion(String roomId, @Nullable Integer version)
            throws SQLException {
        // 완료 콜백은 연결 반납 전이다. 동시에 모두 새 연결을 기다리면 풀이 고갈된다.
        if (!(TransactionSynchronizationManager.getResource(dataSource)
                instanceof ConnectionHolder holder)) return false;
        var connection = holder.getConnection();
        if (connection.isClosed()) return false;
        if (!connection.getAutoCommit()) {
            // 다른 완료 콜백의 처리는 건드리지 않고 이번 조회의 방 잠금만 해제한다.
            var beforeLock = connection.setSavepoint();
            try {
                return reconcile(roomId, version);
            } finally {
                connection.rollback(beforeLock);
                connection.releaseSavepoint(beforeLock);
            }
        }
        // 자동 커밋 상태에서는 명단 조회와 공개가 끝날 때까지 잠금을 유지한다.
        connection.setAutoCommit(false);
        try {
            return reconcile(roomId, version);
        } finally {
            try {
                connection.rollback();
            } finally {
                connection.setAutoCommit(true);
            }
        }
    }

    private boolean reconcile(String roomId, @Nullable Integer version) {
        // 늦게 실행된 입장 콜백이 이미 퇴장한 사람이나 종료된 방을 복원하지 않게 한다.
        if (!lockRoom(roomId)) return true;
        var participants = activeParticipants(roomId);
        return participants.isEmpty() || publish(roomId, participants, version, false);
    }

    private boolean publish(
            String roomId,
            List<ObjectNode> participants,
            @Nullable Integer glossary,
            boolean roomEnded) {
        String key = stateKey(roomId);
        for (int attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
            String previous = redis.opsForValue().get(key);
            if (roomEnded && previous == null) return true;
            // 방을 잠그고 있어 그사이 게임이나 방 용어가 바뀌지 않는다.
            if (previous == null && createdState(roomId) == null) terms.restoreFirst(roomId);
            var state = initialState(roomId, previous);
            var stale = staleParticipants(state, participants);
            var members = state.withArrayProperty("participants");
            var events = new ArrayList<String>();
            var existing = new HashMap<String, ObjectNode>();
            for (var member : members) {
                if (!stale.contains(id(member))) {
                    existing.put(id(member), (ObjectNode) member);
                } else {
                    events.add(event(state, "participant.left", member));
                }
            }
            members.removeIf(p -> stale.contains(id(p)));

            // 뒤의 입장이 먼저 공개되면 앞서 확정된 참여자도 함께 반영한다.
            for (var participant : participants) {
                var member = existing.putIfAbsent(id(participant), participant);
                if (member == null) {
                    members.add(participant);
                    events.add(event(state, "participant.joined", participant));
                } else {
                    var changed = copySettings(participant, member);
                    if (!changed.isEmpty()) {
                        changed.put("participant_id", id(member));
                        events.add(event(state, "settings.updated", changed));
                    }
                }
            }
            if (glossary != null && glossary > state.required("glossary_version").intValue()) {
                validateGlossary(roomId, glossary);
                state.put("glossary_version", glossary);
                events.add(
                        event(
                                state,
                                "glossary.updated",
                                json.createObjectNode().put("glossary_version", glossary)));
            }
            if (!roomEnded && events.isEmpty()) return true;
            var args = new ArrayList<String>();
            args.add(previous == null ? "" : previous);
            args.add(roomEnded ? "" : json.writeValueAsString(state));
            args.add("room:" + roomId);
            args.addAll(events);
            if (Long.valueOf(1).equals(redis.execute(PUBLISH, List.of(key), args.toArray())))
                return true;
        }
        return false;
    }

    /** 저장된 설정을 워커용 상태에 옮기고 달라진 필드만 돌려준다. */
    private ObjectNode copySettings(ObjectNode saved, ObjectNode member) {
        var changed = json.createObjectNode();
        for (var field : SETTINGS) {
            var value = saved.required(field);
            if (!value.equals(member.path(field))) {
                member.set(field, value);
                changed.set(field, value);
            }
        }
        return changed;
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
