package com.pingpong.api.agent;

/**
 * 한 사람의 원음을 통역음과 함께 듣거나 끈다. 화면에서 언어마다 켜므로 같은 언어를 쓰는 사람이 모두 바뀐다.
 *
 * @param on 끄면 {@code false}
 */
record OriginalChange(boolean on) implements PlayerChange {

    @Override
    public String command() {
        return "set_original_audio";
    }
}
