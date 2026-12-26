package com.pingpong.api.websocket;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum GlossaryAction {
    @JsonProperty("upsert")
    UPSERT,

    @JsonProperty("delete")
    DELETE
}
