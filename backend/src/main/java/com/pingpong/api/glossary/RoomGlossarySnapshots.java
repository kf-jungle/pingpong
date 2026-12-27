package com.pingpong.api.glossary;

import java.util.ArrayList;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/** 방에서 쓸 용어를 합쳐 Redis 에 버전별로 저장한다. 통역 워커가 이 값을 읽는다. */
@Service
public class RoomGlossarySnapshots {

    private static final int FIRST_VERSION = 1;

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
        var terms = defaultTerms.find(game, map);
        var snapshot = Map.of("glossary_version", FIRST_VERSION, "terms", terms);
        redis.opsForValue().set(key(roomId, FIRST_VERSION), json.writeValueAsString(snapshot));
        return FIRST_VERSION;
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

    private boolean exists(String key) {
        return Boolean.TRUE.equals(redis.hasKey(key));
    }

    private static String key(String roomId, int version) {
        return "room:" + roomId + ":glossary:v" + version;
    }
}
