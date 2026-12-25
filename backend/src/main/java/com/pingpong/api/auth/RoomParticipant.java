package com.pingpong.api.auth;

/**
 * room_token 으로 확인한 방 참여자. /rooms/{room_id} 아래 컨트롤러에서 @AuthenticationPrincipal 로 받는다.
 *
 * <p>방장인지, 회원인지는 담지 않는다. 필요한 기능이 participantId 로 확인한다.
 */
public record RoomParticipant(String roomId, String participantId, boolean listenOnly) {
    public RoomParticipant(String roomId, String participantId) {
        this(roomId, participantId, false);
    }
}
