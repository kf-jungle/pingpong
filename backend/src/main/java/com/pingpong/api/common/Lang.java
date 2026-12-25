package com.pingpong.api.common;

import com.fasterxml.jackson.annotation.JsonProperty;

/** 언어 코드 */
public enum Lang {
    @JsonProperty("ko")
    KO,

    @JsonProperty("en")
    EN,

    @JsonProperty("ja")
    JA,

    @JsonProperty("zh")
    ZH
}
