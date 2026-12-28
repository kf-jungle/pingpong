package com.pingpong.api.call;

/** 연결이 끊긴 참여자의 퇴장을 저장한다. 참여자 정보를 가진 room 패키지가 구현한다. */
public interface ParticipantExit {

    /**
     * 이미 나간 참여자면 아무것도 바꾸지 않고 false 를 돌려준다. 저장한 뒤에는 {@link CallConnectionService#disconnect} 를 불러 통화
     * 연결과 room_token 을 끊는다.
     */
    boolean leave(String roomId, String participantId);
}
