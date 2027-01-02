package com.pingpong.api.member;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

record ModerationRequest(
        @NotNull String expectedUserId,
        @NotNull UUID requestId,
        @Schema(allowableValues = {"600", "3600", "86400", "604800"}) Integer durationSeconds,
        @Schema(maxLength = 500) String reason,
        @Schema(description = "화면에서 확인한 타임아웃 종료 시각. 적용 시 기존 타임아웃이 없었으면 생략한다.")
                Instant expectedTimeoutUntil,
        @Schema(description = "화면에서 확인한 차단 시각") Instant expectedBannedAt) {
    enum Action {
        TIMEOUT,
        CLEAR_TIMEOUT,
        KICK,
        BAN,
        UNBAN,
        LEAVE
    }

    private static final Set<String> FIELDS =
            Set.of(
                    "expected_user_id",
                    "request_id",
                    "duration_seconds",
                    "reason",
                    "expected_timeout_until",
                    "expected_banned_at");

    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static ModerationRequest parse(JsonNode input) {
        if (!input.isObject() || !FIELDS.containsAll(input.propertyNames()))
            throw new IllegalArgumentException();
        String user = text(input, "expected_user_id");
        String id = text(input, "request_id");
        if (user.isBlank() || !UUID.fromString(id).toString().equalsIgnoreCase(id))
            throw new IllegalArgumentException();
        Integer seconds = null;
        if (input.has("duration_seconds")) {
            var value = input.get("duration_seconds");
            if (!value.isIntegralNumber() || !value.canConvertToInt())
                throw new IllegalArgumentException();
            seconds = value.asInt();
        }
        String reason = input.has("reason") ? text(input, "reason") : null;
        if (reason != null && reason.codePointCount(0, reason.length()) > 500)
            throw new IllegalArgumentException();
        return new ModerationRequest(
                user,
                UUID.fromString(id),
                seconds,
                reason,
                time(input, "expected_timeout_until"),
                time(input, "expected_banned_at"));
    }

    private static Instant time(JsonNode input, String key) {
        return input.has(key) ? Instant.parse(text(input, key)) : null;
    }

    private static String text(JsonNode input, String key) {
        var value = input.get(key);
        if (value == null || !value.isString() || value.asString().contains("\0"))
            throw new IllegalArgumentException();
        return value.asString();
    }

    void validate(String actor, Action action) {
        if (!expectedUserId.equals(actor)) throw new ApiException(ErrorCode.FORBIDDEN);
        if ((action == Action.TIMEOUT) != (durationSeconds != null)
                || (durationSeconds != null
                        && !ModerationState.validDuration(Duration.ofSeconds(durationSeconds)))
                || ((action == Action.BAN || action == Action.UNBAN)
                        && !ModerationState.validReason(reason))
                || ((action == Action.CLEAR_TIMEOUT || action == Action.LEAVE) && reason != null)
                || (action == Action.CLEAR_TIMEOUT && expectedTimeoutUntil == null)
                || (action != Action.TIMEOUT
                        && action != Action.CLEAR_TIMEOUT
                        && expectedTimeoutUntil != null)
                || (action == Action.UNBAN) != (expectedBannedAt != null))
            throw new ApiException(ErrorCode.INVALID_REQUEST);
    }

    @Override
    public String toString() {
        return "ModerationRequest[redacted]";
    }
}
