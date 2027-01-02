package com.pingpong.api.common;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

/**
 * 한 사람이 하루에 글 AI 를 쓰는 횟수를 제한한다. 직접 눌러 {@link TextAi} 를 부르는 기능은 모두 합쳐 세고, 한국 시간 자정에 새로 센다.
 *
 * <p>IP 로 세면 같은 곳에서 접속한 팀원끼리 횟수를 나눠 쓰게 되어 사람마다 센다.
 */
@Component
public class AiQuota {

    static final int DAILY_LIMIT = 100;

    /** 채팅 번역은 읽기만 해도 저절로 부른다. 직접 눌러 쓰는 횟수를 깎지 않게 따로 세고, 저장된 번역을 볼 때는 세지 않는다. */
    public static final int DAILY_TRANSLATIONS = 1_000;

    private static final ZoneId ZONE = ZoneId.of("Asia/Seoul");

    private final StringRedisTemplate redis;

    AiQuota(StringRedisTemplate redis) {
        this.redis = redis;
    }

    /**
     * AI 를 부르기 직전에 한 번 센다. 실패한 호출도 비용이 들 수 있어 되돌리지 않는다.
     *
     * @param personId 회원 ID 또는 게스트 ID
     */
    public void use(String personId) {
        use(personId, 1);
    }

    /** 함께 부를 횟수를 한꺼번에 센다. 다 부를 수 없으면 하나도 세지 않는다. */
    public void use(String personId, int times) {
        if (!count("ai_usage:", personId, times, DAILY_LIMIT)) {
            throw new ApiException(ErrorCode.AI_LIMIT_REACHED);
        }
    }

    /**
     * 채팅 번역으로 AI 를 부르기 직전에 센다. 이어 쓴 글을 묶어 한 번에 보내면 한 번이다.
     *
     * @return 오늘 횟수를 다 썼으면 세지 않고 {@code false}. 원문을 그대로 보이면 되므로 오류로 알리지 않는다
     */
    public boolean useTranslation(String personId) {
        return count("ai_translation_usage:", personId, 1, DAILY_TRANSLATIONS);
    }

    private boolean count(String prefix, String personId, int times, int limit) {
        var key = prefix + LocalDate.now(ZONE) + ":" + personId;
        // 만료를 함께 정한 키를 먼저 만든다. 자정에 세는 도중 지워지면 만료 없는 키가 새로 생기므로 하루보다 길게 둔다.
        redis.opsForValue().setIfAbsent(key, "0", Duration.ofDays(2));
        var used = redis.opsForValue().increment(key, times);
        if (used != null && used > limit) {
            redis.opsForValue().decrement(key, times);
            return false;
        }
        return true;
    }
}
