package com.pingpong.api.websocket;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum ParticipantLeaveReason {
    @JsonProperty("left")
    LEFT,

    @JsonProperty("removed")
    REMOVED,

    @JsonProperty("access_lost")
    ACCESS_LOST,

    @JsonProperty("channel_deleted")
    CHANNEL_DELETED
}
