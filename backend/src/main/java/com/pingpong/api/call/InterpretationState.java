package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum InterpretationState {
    @JsonProperty("ok")
    OK,

    @JsonProperty("failed")
    FAILED,

    @JsonProperty("recovered")
    RECOVERED
}
