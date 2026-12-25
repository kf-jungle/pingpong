package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonProperty;

enum VoiceCloneState {
    @JsonProperty("collecting")
    COLLECTING,

    @JsonProperty("ready")
    READY,

    @JsonProperty("failed")
    FAILED
}
