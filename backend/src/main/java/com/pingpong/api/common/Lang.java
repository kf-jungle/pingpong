package com.pingpong.api.common;

import com.fasterxml.jackson.annotation.JsonProperty;

/** 언어 코드 */
public enum Lang {
    @JsonProperty("ko")
    KO("Korean"),

    @JsonProperty("en")
    EN("English"),

    @JsonProperty("ja")
    JA("Japanese"),

    @JsonProperty("zh")
    ZH("Simplified Chinese");

    private final String englishName;

    Lang(String englishName) {
        this.englishName = englishName;
    }

    /** AI 지시문에 쓰는 언어 이름 */
    public String englishName() {
        return englishName;
    }
}
