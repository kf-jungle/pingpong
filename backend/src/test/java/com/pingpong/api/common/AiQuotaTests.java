package com.pingpong.api.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.pingpong.api.TestcontainersConfiguration;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class AiQuotaTests {

    @Autowired AiQuota quota;
    @Autowired StringRedisTemplate redis;

    @AfterEach
    void clear() {
        redis.delete(redis.keys("ai_usage:*"));
        redis.delete(redis.keys("ai_translation_usage:*"));
    }

    @Test
    @DisplayName("한 사람이 100번까지 쓰고, 다른 사람의 횟수에는 영향을 주지 않는다")
    void limitsEachPerson() {
        for (int i = 0; i < 100; i++) quota.use("u_quota");

        assertThatThrownBy(() -> quota.use("u_quota")).hasMessage("AI_LIMIT_REACHED");
        quota.use("g_quota");
    }

    @Test
    @DisplayName("어제 센 횟수는 오늘에 넣지 않고, 센 기록은 오늘이 끝난 뒤에 지운다")
    void startsAgainEachDay() {
        var today = LocalDate.now(ZoneId.of("Asia/Seoul"));
        redis.opsForValue().set("ai_usage:" + today.minusDays(1) + ":u_quota", "100");

        quota.use("u_quota");
        quota.use("u_quota");

        var key = "ai_usage:" + today + ":u_quota";
        assertThat(redis.opsForValue().get(key)).isEqualTo("2");
        assertThat(redis.getExpire(key)).isBetween(86_401L, 172_800L);
    }

    @Test
    @DisplayName("저절로 부르는 채팅 번역은 정한 횟수에서 멈추고, 직접 눌러 쓰는 횟수를 깎지 않는다")
    void countsTranslationsSeparately() {
        for (int i = 0; i < AiQuota.DAILY_TRANSLATIONS; i++) {
            assertThat(quota.useTranslation("u_quota")).isTrue();
        }

        assertThat(quota.useTranslation("u_quota")).isFalse();
        assertThat(quota.useTranslation("u_other")).isTrue();
        for (int i = 0; i < 100; i++) quota.use("u_quota");
    }
}
