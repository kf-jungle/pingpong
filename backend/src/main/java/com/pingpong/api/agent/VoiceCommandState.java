package com.pingpong.api.agent;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum VoiceCommandState {
    @JsonProperty("done")
    DONE,

    @JsonProperty("clarifying")
    CLARIFYING,

    @JsonProperty("needs_confirm")
    NEEDS_CONFIRM,

    @JsonProperty("rejected")
    REJECTED,

    @JsonProperty("cancelled")
    CANCELLED,

    @JsonProperty("failed")
    FAILED
}
