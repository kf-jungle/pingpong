package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonProperty;

enum ModelStage {
    @JsonProperty("stt")
    STT,

    @JsonProperty("translation")
    TRANSLATION,

    @JsonProperty("tts")
    TTS
}
