package com.pingpong.api.member;

import java.time.Duration;
import java.time.Instant;
import java.util.Set;

/** 서버 멤버 한 명의 제한만 다룬다. 해제해도 과거 역할이나 발언 권한을 부여하지 않는다. */
record ModerationState(boolean banned, Instant timeoutUntil) {
    private static final Set<Duration> PERIODS =
            Set.of(
                    Duration.ofMinutes(10),
                    Duration.ofHours(1),
                    Duration.ofDays(1),
                    Duration.ofDays(7));

    ModerationState {
        if (banned && timeoutUntil != null) throw new IllegalArgumentException();
    }

    boolean timedOut(Instant now) {
        return timeoutUntil != null && now.isBefore(timeoutUntil);
    }

    ModerationState timeout(Instant now, Duration duration) {
        if (banned) throw new IllegalStateException();
        if (!validDuration(duration)) throw new IllegalArgumentException();
        return new ModerationState(false, now.plus(duration));
    }

    ModerationState clearTimeout() {
        return timeoutUntil == null ? this : new ModerationState(false, null);
    }

    ModerationState ban(String reason) {
        requireReason(reason);
        return banned ? this : new ModerationState(true, null);
    }

    ModerationState unban(String reason) {
        requireReason(reason);
        return banned ? new ModerationState(false, null) : this;
    }

    static boolean validDuration(Duration duration) {
        return duration != null && PERIODS.contains(duration);
    }

    static boolean validReason(String reason) {
        return reason != null && !reason.matches("(?U)\\s*");
    }

    private static void requireReason(String reason) {
        if (!validReason(reason)) throw new IllegalArgumentException();
    }
}
