package com.pingpong.api.room;

import com.pingpong.api.auth.CurrentUser;
import org.springframework.stereotype.Service;

/** 로그인·로그아웃·계정 동의가 바뀔 때 참여 중인 방을 확인하고 정리한다. */
@Service
public class MemberRooms {
    private final PartyRoomService party;
    private final RoomRepository rooms;

    MemberRooms(PartyRoomService party, RoomRepository rooms) {
        this.party = party;
        this.rooms = rooms;
    }

    /** 이 브라우저의 세션으로 들어간 방이 있는지. 로그인하면 세션이 바뀌어 그 방으로 복귀할 수 없게 된다. */
    public boolean activeHere(CurrentUser user) {
        return !party.startedHere(user).isEmpty();
    }

    public void leaveHere(CurrentUser user) {
        party.startedHere(user).forEach(party::leaveWithoutToken);
    }

    public void leaveEverywhere(CurrentUser user) {
        rooms.activeParticipations(user).forEach(party::leaveWithoutToken);
    }
}
