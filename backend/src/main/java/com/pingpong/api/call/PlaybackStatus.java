package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonProperty;

enum PlaybackStatus {
    @JsonProperty("played")
    PLAYED,

    @JsonProperty("not_played")
    NOT_PLAYED,

    @JsonProperty("unmatched")
    UNMATCHED,

    @JsonProperty("unreported")
    UNREPORTED
}
