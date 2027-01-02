package com.pingpong.api.room;

import com.pingpong.api.auth.RoomParticipant;
import org.springframework.stereotype.Service;

/**
 * 방장이 말하거나 적은 명령으로 방을 바꿀 때 쓴다. 명령을 확인받는 사이에 방장이 바뀔 수 있어, 버튼과 같이 방을 잠근 뒤 권한과 대상을 다시 확인한다.
 *
 * <p>명령한 사람은 부르는 쪽이 방 토큰이나 마이크 트랙으로 이미 확인했다.
 */
@Service
public class HostCommands {

    private final PartyRoomService rooms;

    HostCommands(PartyRoomService rooms) {
        this.rooms = rooms;
    }

    /** 방장이 아니면 {@code FORBIDDEN}, 대상이 이미 나갔으면 {@code NOT_FOUND} 로 알리고 아무것도 바꾸지 않는다. */
    public void remove(RoomParticipant host, String participantId) {
        rooms.removeWithoutToken(host, participantId);
    }

    /** 방장이 아니면 {@code FORBIDDEN} 으로 알리고 아무것도 바꾸지 않는다. */
    public void changeGame(RoomParticipant host, String game) {
        rooms.changeGameWithoutToken(host, game);
    }
}
