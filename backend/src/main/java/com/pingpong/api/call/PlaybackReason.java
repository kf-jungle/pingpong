package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonProperty;

enum PlaybackReason {
    @JsonProperty("unsupported")
    UNSUPPORTED,

    @JsonProperty("timeout")
    TIMEOUT,

    @JsonProperty("disconnected")
    DISCONNECTED,

    @JsonProperty("closed")
    CLOSED,

    @JsonProperty("error")
    ERROR,

    @JsonProperty("blocked")
    BLOCKED,

    @JsonProperty("muted")
    MUTED,

    @JsonProperty("silent")
    SILENT,

    @JsonProperty("send_failed")
    SEND_FAILED
}
