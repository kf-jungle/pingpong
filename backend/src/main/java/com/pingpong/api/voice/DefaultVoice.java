package com.pingpong.api.voice;

import java.util.Locale;

/**
 * 참여자 번호에 따라 화자별 기본 목소리 ID를 정한다.
 *
 * <p>{@code docs/api/tts-voice.md} 규칙 V1~V2에 따라 1~4번 참여자에게 {@code default_01}~{@code default_04}를
 * 배정하고, 5번 이상은 4개 기본 목소리 풀을 순환한다. 같은 {@code participant_id}가 재접속해도 방 안 번호가 유지되므로 기본 목소리도 유지된다.
 */
public final class DefaultVoice {

    public static final int POOL_SIZE = 4;

    private DefaultVoice() {}

    public static String forParticipantNumber(int participantNumber) {
        if (participantNumber < 1) {
            throw new IllegalArgumentException("참여자 번호는 1 이상이어야 합니다.");
        }
        int slot = ((participantNumber - 1) % POOL_SIZE) + 1;
        return String.format(Locale.ROOT, "default_%02d", slot);
    }
}
