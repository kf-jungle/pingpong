package com.pingpong.api.translation;

import com.fasterxml.jackson.annotation.JsonProperty;

enum TranslationStatus {
    @JsonProperty("ok")
    OK,

    @JsonProperty("failed")
    FAILED
}
