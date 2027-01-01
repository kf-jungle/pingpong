package com.pingpong.api.websocket;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum GlossaryAction {
    @JsonProperty("upsert")
    UPSERT,

    @JsonProperty("delete")
    DELETE,

    /** 용어가 한꺼번에 바뀌었다. 화면은 목록을 다시 읽는다. */
    @JsonProperty("reload")
    RELOAD
}
