package com.pingpong.api.auth;

import java.time.Duration;
import java.util.List;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;

/** 정해진 시간 동안의 횟수를 센다. 처음 센 때부터 시간이 지나면 0으로 돌아간다. */
@Component
class RequestLimits {
    // 횟수만 올리고 멈추면 만료 시간이 없는 키가 남아 영원히 막히므로 한 번에 처리한다.
    private static final RedisScript<Long> COUNT =
            RedisScript.of(
                    """
                    local count = redis.call('INCR', KEYS[1])
                    if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
                    return count
                    """,
                    Long.class);

    private final StringRedisTemplate redis;

    RequestLimits(StringRedisTemplate redis) {
        this.redis = redis;
    }

    /** 이번 것까지 센 횟수를 돌려준다. */
    long count(String key, Duration window) {
        return redis.execute(COUNT, List.of(key), String.valueOf(window.toMillis()));
    }

    boolean reached(String key, int limit) {
        var count = redis.opsForValue().get(key);
        return count != null && Long.parseLong(count) >= limit;
    }
}
