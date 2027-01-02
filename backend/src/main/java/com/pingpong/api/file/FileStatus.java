package com.pingpong.api.file;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum FileStatus {
    @JsonProperty("pending")
    PENDING,

    @JsonProperty("ready")
    READY,

    @JsonProperty("rejected")
    REJECTED
}
