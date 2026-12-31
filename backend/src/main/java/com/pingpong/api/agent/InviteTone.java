package com.pingpong.api.agent;

import com.fasterxml.jackson.annotation.JsonProperty;

/** 초대 문구의 말투 */
enum InviteTone {
    @JsonProperty("friendly")
    FRIENDLY,

    @JsonProperty("plain")
    PLAIN
}
