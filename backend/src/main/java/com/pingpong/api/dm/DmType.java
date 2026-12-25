package com.pingpong.api.dm;

import com.fasterxml.jackson.annotation.JsonProperty;

enum DmType {
    @JsonProperty("direct")
    DIRECT,

    @JsonProperty("group")
    GROUP
}
