package com.pingpong.api.server;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.jspecify.annotations.Nullable;

/** 초대 링크를 쓸 수 있는 기간. */
enum InviteExpiry {
    @JsonProperty("day")
    DAY(1),
    @JsonProperty("week")
    WEEK(7),
    @JsonProperty("never")
    NEVER(null);

    private final @Nullable Integer days;

    InviteExpiry(@Nullable Integer days) {
        this.days = days;
    }

    @Nullable Integer days() {
        return days;
    }
}
