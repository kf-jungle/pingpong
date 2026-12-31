package com.pingpong.api.friend;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class FriendInviteRepository {
    record Sender(String userId, String roomName) {}

    record Invite(String senderId, boolean revoked, boolean expired, boolean full) {}

    private final JdbcClient db;

    FriendInviteRepository(JdbcClient db) {
        this.db = db;
    }

    Sender sender(RoomParticipant caller) {
        // 초대를 쓰는 도중 발신자가 나가거나 방이 사라지지 않게 한다.
        return db.sql(
                        """
                        SELECT p.user_id, r.name FROM rooms r JOIN participants p USING (room_id)
                        WHERE r.room_id = ? AND p.participant_id = ? AND p.user_id IS NOT NULL
                            AND p.left_at IS NULL FOR SHARE OF r, p
                        """)
                .params(caller.roomId(), caller.participantId())
                .query((rs, n) -> new Sender(rs.getString("user_id"), rs.getString("name")))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }

    boolean userExists(String userId) {
        return db.sql("SELECT EXISTS(SELECT 1 FROM users WHERE user_id = ?)")
                .param(userId)
                .query(Boolean.class)
                .single();
    }

    boolean create(
            String inviteId,
            RoomParticipant caller,
            String senderId,
            String receiverId,
            UUID requestId,
            String low,
            String high) {
        int saved =
                db.sql(
                                """
                                INSERT INTO friend_invites (invite_id, room_id, sender_participant_id,
                                    sender_id, receiver_id, request_id, user_low_id, user_high_id)
                                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                                ON CONFLICT (sender_id, request_id) DO NOTHING
                                """)
                        .params(
                                inviteId,
                                caller.roomId(),
                                caller.participantId(),
                                senderId,
                                receiverId,
                                requestId,
                                low,
                                high)
                        .update();
        if (saved == 1) return true;
        // 다른 대상이나 재입장 후에 같은 요청 ID를 써도 이전 초대가 되살아나지 않는다.
        boolean retry =
                db.sql(
                                """
                                SELECT EXISTS(SELECT 1 FROM friend_invites WHERE sender_id = ? AND request_id = ?
                                    AND room_id = ? AND sender_participant_id = ? AND receiver_id = ?
                                    AND user_low_id IS NOT NULL)
                                """)
                        .params(
                                senderId,
                                requestId,
                                caller.roomId(),
                                caller.participantId(),
                                receiverId)
                        .query(Boolean.class)
                        .single();
        if (!retry) throw new ApiException(ErrorCode.INVALID_REQUEST);
        return false;
    }

    Invite find(String inviteId, String receiverId) {
        return db.sql(
                        """
                        SELECT i.sender_id, i.user_low_id IS NULL AS revoked,
                            p.participant_id IS NULL OR p.left_at IS NOT NULL OR r.room_id IS NULL AS expired,
                            (SELECT count(*) FROM participants WHERE room_id = i.room_id
                                AND left_at IS NULL) >= r.capacity AS full_room
                        FROM friend_invites i
                        LEFT JOIN participants p ON i.sender_participant_id = p.participant_id
                            AND i.room_id = p.room_id AND p.user_id = i.sender_id
                        LEFT JOIN rooms r ON i.room_id = r.room_id
                        WHERE i.invite_id = ? AND i.receiver_id = ?
                        """)
                .params(inviteId, receiverId)
                .query((rs, n) ->
                        new Invite(
                                rs.getString("sender_id"),
                                rs.getBoolean("revoked"),
                                rs.getBoolean("expired"),
                                rs.getBoolean("full_room")))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }
}
