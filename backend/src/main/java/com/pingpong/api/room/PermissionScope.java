package com.pingpong.api.room;

import com.fasterxml.jackson.annotation.JsonProperty;

enum PermissionScope {
    @JsonProperty("host")
    HOST,

    @JsonProperty("all")
    ALL
}
