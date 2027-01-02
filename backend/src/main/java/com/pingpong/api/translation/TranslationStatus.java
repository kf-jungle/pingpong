package com.pingpong.api.translation;

import com.fasterxml.jackson.annotation.JsonProperty;

enum TranslationStatus {
    @JsonProperty("ok")
    OK,

    /** 다시 요청하면 될 수 있다. */
    @JsonProperty("failed")
    FAILED,

    /** 번역하지 않는 글이라 다시 요청해도 같다. */
    @JsonProperty("skipped")
    SKIPPED,

    /** 요청한 사람이 오늘 번역 횟수를 다 썼다. */
    @JsonProperty("limited")
    LIMITED
}
