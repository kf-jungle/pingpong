package com.pingpong.api.agent;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * 한 사람의 음량을 바꾸는 방법.
 *
 * @param value {@code SCALE} 이면 지금 음량에 대한 비율(%), {@code SET} 이면 바꾼 뒤의 음량(%)
 */
record VolumeChange(Mode mode, int value) implements PlayerChange {

    enum Mode {
        @JsonProperty("scale")
        SCALE,

        @JsonProperty("set")
        SET
    }

    @Override
    public String command() {
        return "set_volume";
    }
}
