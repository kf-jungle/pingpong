package com.pingpong.api.glossary;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.springframework.core.retry.RetryPolicy;
import org.springframework.core.retry.RetryTemplate;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** 방에서 쓸 용어를 합쳐 Redis 에 버전별로 저장한다. 통역 워커가 이 값을 읽는다. */
@Service
public class RoomGlossarySnapshots {

    private static final int FIRST_VERSION = 1;

    // 용어집과 방 상태를 한 번에 바꿔, 방 상태가 아직 없는 용어집을 가리키는 순간이 없게 한다.
    // 방 상태는 입장, 동의, 목소리 설정도 함께 고친다. 읽은 뒤에 바뀌었으면 덮어쓰지 않고 0을 돌려준다.
    private static final DefaultRedisScript<Long> PUBLISH =
            new DefaultRedisScript<>(
                    """
                    if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
                    redis.call('SET', KEYS[2], ARGV[2])
                    redis.call('SET', KEYS[1], ARGV[3], 'KEEPTTL')
                    redis.call('PUBLISH', ARGV[4], ARGV[5])
                    return 1
                    """,
                    Long.class);

    // Redis 가 잠깐 끊기거나 방 상태가 먼저 바뀌면 다시 읽어서 한다. 처음까지 세 번이다.
    private static final RetryTemplate RETRY =
            new RetryTemplate(
                    RetryPolicy.builder()
                            .includes(DataAccessException.class)
                            .maxRetries(2)
                            .delay(Duration.ofMillis(200))
                            .build());

    private final StringRedisTemplate redis;
    private final JsonMapper json;
    private final DefaultTerms defaultTerms;

    RoomGlossarySnapshots(StringRedisTemplate redis, JsonMapper json, DefaultTerms defaultTerms) {
        this.redis = redis;
        this.json = json;
        this.defaultTerms = defaultTerms;
    }

    /**
     * 새 방의 첫 용어집을 저장하고, 방 상태의 {@code glossary_version} 에 넣을 번호를 돌려준다.
     *
     * <p>방을 만들 때 한 번, 방 상태를 저장하기 전에 부른다. 방 상태가 먼저 저장되면 워커가 아직 없는 용어집을 찾는다. 저장하지 못하면 예외를 내므로 방 생성도
     * 실패로 처리한다.
     *
     * <p>{@code game} 과 {@code map} 에 연결된 기본 용어를 넣는다. 연결된 용어가 없는 게임이면 빈 용어집을 저장한다.
     */
    public int createForNewRoom(String roomId, String game, @Nullable String map) {
        return saveFirst(roomId, defaultTerms.find(game, map));
    }

    int saveFirst(String roomId, List<SnapshotTerm> terms) {
        redis.opsForValue().set(key(roomId, FIRST_VERSION), toJson(FIRST_VERSION, terms));
        return FIRST_VERSION;
    }

    /**
     * 합친 용어를 다음 번호로 저장하고, 방 상태가 그 번호와 지금 게임을 가리키게 한 뒤 워커에 알린다. 워커는 다음 발화부터 쓴다.
     *
     * <p>게임과 용어집을 한 번에 바꿔, 새 게임의 발화를 앞 게임의 용어로 통역하는 순간이 없게 한다.
     *
     * <p>끝내 저장하지 못하면 예외를 낸다. 응답만 못 받고 실제로는 저장됐을 수도 있지만, 다음에 성공할 때 DB 의 용어로 전체를 다시 쓰므로 어긋난 채 남지 않는다.
     */
    void publishNext(String roomId, RoomTerms.Room room, List<SnapshotTerm> terms) {
        RETRY.invoke(() -> {
            var channel = "room:" + roomId;
            var stateKey = channel + ":state";
            var before = redis.opsForValue().get(stateKey);
            if (before == null || !(json.readTree(before) instanceof ObjectNode state)) {
                throw new IllegalStateException("방 상태가 없어 용어집을 바꿀 수 없다");
            }
            var glossaryVersion = state.required("glossary_version").intValue() + 1;
            var stateVersion = state.required("version").longValue() + 1;
            state.put("glossary_version", glossaryVersion)
                    .put("version", stateVersion)
                    .put("game", room.game())
                    .put("map", room.map());

            var saved =
                    redis.execute(
                            PUBLISH,
                            List.of(stateKey, key(roomId, glossaryVersion)),
                            before,
                            toJson(glossaryVersion, terms),
                            json.writeValueAsString(state),
                            channel,
                            json.writeValueAsString(
                                    Map.of(
                                            "type",
                                            "glossary.updated",
                                            "version",
                                            stateVersion,
                                            "data",
                                            Map.of("glossary_version", glossaryVersion))));
            if (!Long.valueOf(1).equals(saved)) {
                throw new OptimisticLockingFailureException("방 상태가 그사이 바뀌었다");
            }
        });
    }

    /** 방이 끝났거나 방을 만들다 실패했을 때 그 방의 모든 버전을 지운다. 지울 것이 없으면 아무 일도 하지 않는다. */
    public void deleteAll(String roomId) {
        var keys = new ArrayList<String>();
        // 번호는 1부터 빠짐없이 이어진다. 한 번에 지워야 중간에 실패해도 다음 호출이 남은 버전을 찾는다.
        for (var version = FIRST_VERSION; exists(key(roomId, version)); version++) {
            keys.add(key(roomId, version));
        }
        if (!keys.isEmpty()) {
            redis.delete(keys);
        }
    }

    private String toJson(int version, List<SnapshotTerm> terms) {
        return json.writeValueAsString(Map.of("glossary_version", version, "terms", terms));
    }

    private boolean exists(String key) {
        return Boolean.TRUE.equals(redis.hasKey(key));
    }

    private static String key(String roomId, int version) {
        return "room:" + roomId + ":glossary:v" + version;
    }
}
