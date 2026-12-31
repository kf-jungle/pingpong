package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonProperty;

enum SpokenVoice {
    @JsonProperty("clone")
    CLONE,

    @JsonProperty("default")
    DEFAULT
}
