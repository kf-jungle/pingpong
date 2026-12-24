package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonProperty;

enum InterpretationStage {
    @JsonProperty("stt")
    STT,

    @JsonProperty("translation")
    TRANSLATION,

    @JsonProperty("tts")
    TTS,

    @JsonProperty("worker")
    WORKER
}
