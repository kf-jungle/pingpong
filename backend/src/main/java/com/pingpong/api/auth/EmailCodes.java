package com.pingpong.api.auth;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.function.Supplier;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;

/**
 * 이메일 인증번호. 같은 브라우저에서 새로 받으면 이전 번호는 쓸 수 없고, 맞힌 번호도 한 번만 쓴다.
 *
 * <p>번호는 요청한 브라우저(owner)만 쓸 수 있다. 이메일로만 구분하면 남이 틀린 번호를 계속 보내 주인의 번호를 없앨 수 있다.
 */
@Component
class EmailCodes {
    private static final Duration LIFETIME = Duration.ofMinutes(10);
    private static final Duration RESEND_AFTER = Duration.ofMinutes(1);
    private static final Duration DAY = Duration.ofDays(1);
    private static final int WRONG_LIMIT = 5;
    private static final int PER_IP = 100;
    private static final int PER_IP_AND_EMAIL = 5;
    private static final int PER_EMAIL = 30;

    private static final RedisScript<Long> SAVE =
            RedisScript.of(
                    """
                    redis.call('DEL', KEYS[1])
                    redis.call('HSET', KEYS[1], 'code', ARGV[1])
                    return redis.call('PEXPIRE', KEYS[1], ARGV[2])
                    """,
                    Long.class);
    // 동시에 여러 번호를 넣어도 다섯 번을 넘기지 못하게 비교와 횟수를 한 번에 처리한다.
    private static final RedisScript<Long> USE =
            RedisScript.of(
                    """
                    local code = redis.call('HGET', KEYS[1], 'code')
                    if not code then return 0 end
                    if code == ARGV[1] then
                        redis.call('DEL', KEYS[1])
                        return 1
                    end
                    if redis.call('HINCRBY', KEYS[1], 'wrong', 1) >= tonumber(ARGV[2]) then
                        redis.call('DEL', KEYS[1])
                    end
                    return 0
                    """,
                    Long.class);

    private final SecureRandom random = new SecureRandom();
    private final StringRedisTemplate redis;
    private final RequestLimits limits;

    EmailCodes(StringRedisTemplate redis, RequestLimits limits) {
        this.redis = redis;
        this.limits = limits;
    }

    record Issued(String code, Instant expiresAt) {}

    /**
     * @param owner 요청한 브라우저. 거절할 요청에 새 세션을 만들면 쿠키가 바뀌어 앞서 받은 번호를 못 쓰므로 한도를 확인한 뒤에 부른다.
     */
    Issued issue(EmailCodePurpose purpose, String email, Supplier<String> owner, String ip) {
        var id = EmailAddress.hash(email);
        var sent = "email_code:sent:" + purpose + ":" + id;
        if (Boolean.TRUE.equals(redis.hasKey(sent))) refuse();
        // 앞에서 거절한 요청은 뒤의 횟수에 넣지 않는다. 한 사람이 이메일 전체의 몫을 다 쓰면 주인이 받을 수 없다.
        if (limits.count("email_code:ip:" + ip, DAY) > PER_IP) refuse();
        if (limits.count("email_code:ip:" + ip + ":" + id, DAY) > PER_IP_AND_EMAIL) refuse();
        if (limits.count("email_code:email:" + id, DAY) > PER_EMAIL) refuse();
        redis.opsForValue().set(sent, "1", RESEND_AFTER);

        var code = String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
        var expiresAt = Instant.now().plus(LIFETIME);
        redis.execute(
                SAVE,
                List.of(key(purpose, email, owner.get())),
                EmailAddress.sha256(code),
                String.valueOf(LIFETIME.toMillis()));
        return new Issued(code, expiresAt);
    }

    boolean use(EmailCodePurpose purpose, String email, String owner, String code) {
        return redis.execute(
                        USE,
                        List.of(key(purpose, email, owner)),
                        EmailAddress.sha256(code.strip()),
                        String.valueOf(WRONG_LIMIT))
                == 1;
    }

    private static String key(EmailCodePurpose purpose, String email, String owner) {
        return "email_code:" + purpose + ":" + EmailAddress.hash(email) + ":" + owner;
    }

    private static void refuse() {
        throw new ApiException(ErrorCode.TOO_MANY_REQUESTS);
    }
}
