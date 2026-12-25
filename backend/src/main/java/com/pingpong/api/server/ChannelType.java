package com.pingpong.api.server;

import com.fasterxml.jackson.annotation.JsonProperty;

enum ChannelType {
    @JsonProperty("text")
    TEXT,

    @JsonProperty("voice")
    VOICE,

    @JsonProperty("announcement")
    ANNOUNCEMENT
}
