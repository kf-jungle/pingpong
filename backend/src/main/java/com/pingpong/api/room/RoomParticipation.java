package com.pingpong.api.room;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class RoomParticipation {
    private final JdbcClient jdbc;

    public RoomParticipation(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** LiveKit 연결 전과 재접속 대기 중에도 퇴장이 확정되지 않았다면 참여 중이다. */
    public boolean isActive(String roomId, String participantId) {
        return jdbc.sql(
                        """
                        SELECT EXISTS (
                            SELECT 1 FROM participants
                            WHERE room_id = ? AND participant_id = ? AND left_at IS NULL
                        )
                        """)
                .param(roomId)
                .param(participantId)
                .query(Boolean.class)
                .single();
    }
}
