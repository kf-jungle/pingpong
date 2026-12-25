package com.pingpong.api.common;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum Visibility {
    @JsonProperty("public")
    PUBLIC,

    @JsonProperty("private")
    PRIVATE
}
