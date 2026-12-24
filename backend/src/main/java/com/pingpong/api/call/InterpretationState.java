package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonProperty;

enum InterpretationState {
    @JsonProperty("ok")
    OK,

    @JsonProperty("failed")
    FAILED,

    @JsonProperty("recovered")
    RECOVERED
}
