package com.pingpong.api.agent;

/**
 * 한 사람의 소리를 끄거나 다시 켠다. 정해 둔 음량은 그대로 남는다.
 *
 * @param muted 해제하면 {@code false}
 */
record MuteChange(boolean muted) implements PlayerChange {

    @Override
    public String command() {
        return "set_muted";
    }
}
