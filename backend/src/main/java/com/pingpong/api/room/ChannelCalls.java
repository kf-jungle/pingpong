package com.pingpong.api.room;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.room.RoomRepository.Member;
import com.pingpong.api.room.RoomRepository.VoiceCaller;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.websocket.ParticipantLeaveReason;
import java.util.Comparator;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 채널의 권한, 이름, 채널 자체가 바뀔 때 그 채널의 통화를 맞춘다.
 *
 * <p>바꾸는 쪽과 같은 트랜잭션에서 부른다. 권한은 회수됐는데 통화에는 남거나, 저장에 실패했는데 통화에서만 나가는 일이 없다.
 *
 * <p>여러 명을 내보낼 때는 방장이 마지막이다. 먼저 나가면 곧 나갈 사람이 방장이 되고, 그 사람의 화면은 방을 다시 조회하다 나간 이유 대신 입장 만료를 보여 줄 수
 * 있다.
 */
@Service
@Transactional(propagation = Propagation.MANDATORY)
public class ChannelCalls {
    private final PartyRoomService party;
    private final RoomRepository rooms;
    private final ChannelAccess channels;

    ChannelCalls(PartyRoomService party, RoomRepository rooms, ChannelAccess channels) {
        this.party = party;
        this.rooms = rooms;
        this.channels = channels;
    }

    /**
     * 서버의 음성 채널에서 통화하던 사람 가운데 이제 그 채널을 볼 수 없는 사람을 내보낸다.
     *
     * <p>채널 권한, 역할, 멤버를 바꾼 뒤에 부른다. 서버나 채널을 잠근 채로 불러야 동시에 들어오는 사람을 놓치지 않는다. 벌이 아니므로 권한을 돌려받으면 같은 통화에
     * 다시 들어올 수 있다.
     */
    public void leaveHidden(String serverId) {
        var callers = rooms.lockVoiceCallers(serverId);
        if (callers.isEmpty()) return;
        var readable = channels.readableSeats(callers.stream().map(VoiceCaller::seat).toList());
        for (var caller : callers) {
            if (!readable.contains(caller.seat())) {
                party.leaveWithoutToken(caller.participant(), ParticipantLeaveReason.ACCESS_LOST);
            }
        }
    }

    /** 채널을 지우기 전에 부른다. 마지막 사람이 나가면 방도 지워져 채널을 가리키는 것이 남지 않는다. */
    public void end(String channelId) {
        rooms.activeChannelRoom(channelId)
                .ifPresent(roomId ->
                        rooms.activeMembers(roomId).stream()
                                .sorted(Comparator.comparing(Member::host))
                                .forEach(member ->
                                        party.leaveWithoutToken(
                                                new RoomParticipant(
                                                        roomId, member.profile().participantId()),
                                                ParticipantLeaveReason.CHANNEL_DELETED)));
    }

    public void rename(String channelId, String name) {
        rooms.activeChannelRoom(channelId).ifPresent(roomId -> party.rename(roomId, name));
    }
}
