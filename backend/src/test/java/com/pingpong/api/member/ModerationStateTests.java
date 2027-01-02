package com.pingpong.api.member;

import static org.assertj.core.api.Assertions.*;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

class ModerationStateTests {
    private final Instant now = Instant.parse("2027-01-02T00:00:00Z");
    private final ModerationState active = new ModerationState(false, null);

    @ParameterizedTest
    @ValueSource(longs = {10, 60, 1440, 10080})
    @DisplayName("허용한 네 기간 모두 만료 직전까지 제한하고 만료 시각부터 복구한다")
    void expiry(long minutes) {
        Duration period = Duration.ofMinutes(minutes);
        var limit = active.timeout(now, period);
        assertThat(limit.timedOut(now.plus(period).minusNanos(1))).isTrue();
        assertThat(limit.timedOut(now.plus(period))).isFalse();
        assertThat(limit.clearTimeout()).isEqualTo(active);
    }

    @Test
    @DisplayName("재설정은 현재 시각 기준이고 잘못된 기간은 거부한다")
    void reset() {
        var limit = active.timeout(now, Duration.ofDays(1));
        var reset = limit.timeout(now.plusSeconds(10), Duration.ofMinutes(10));
        assertThat(reset.timeoutUntil()).isEqualTo(now.plusSeconds(610));
        assertThatIllegalArgumentException().isThrownBy(() -> limit.timeout(now, null));
        for (long seconds : new long[] {-1, 0, 601, 604801}) {
            assertThatIllegalArgumentException()
                    .isThrownBy(() -> limit.timeout(now, Duration.ofSeconds(seconds)));
        }
    }

    @Test
    @DisplayName("차단으로 타임아웃을 끝내고 중복 차단·해제는 새 전이를 만들지 않는다")
    void banLifecycle() {
        var banned = active.timeout(now, Duration.ofDays(1)).ban("규칙 위반");
        assertThat(banned.banned()).isTrue();
        assertThat(banned.timeoutUntil()).isNull();
        assertThatIllegalArgumentException().isThrownBy(() -> new ModerationState(true, now));
        assertThatIllegalStateException()
                .isThrownBy(() -> banned.timeout(now, Duration.ofHours(1)));
        assertThat(banned.ban("재요청")).isSameAs(banned);
        var restored = banned.unban("검토 완료");
        assertThat(restored).isEqualTo(active);
        assertThat(restored.unban("재요청")).isSameAs(restored);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"  ", "\t\n", "\u00a0\u3000"})
    @DisplayName("사유가 없거나 공백만 있으면 차단과 해제를 거부한다")
    void reason(String reason) {
        assertThatIllegalArgumentException().isThrownBy(() -> active.ban(reason));
        var banned = active.ban("규칙 위반");
        assertThatIllegalArgumentException().isThrownBy(() -> banned.unban(reason));
    }
}
