package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonProperty;

enum InterpretationResult {
    @JsonProperty("interpreted")
    INTERPRETED,

    @JsonProperty("original")
    ORIGINAL,

    @JsonProperty("live")
    LIVE,

    @JsonProperty("skipped")
    SKIPPED
}
