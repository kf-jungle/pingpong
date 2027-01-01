package com.pingpong.api.room;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.consent.Consents;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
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

    /** 지금 참여 중인 사람의 회원 ID 또는 게스트 ID. 방을 옮겨도 같다. */
    public Optional<String> findPersonId(String roomId, String participantId) {
        return jdbc.sql(
                        """
                        SELECT COALESCE(user_id, guest_id) FROM participants
                        WHERE room_id = ? AND participant_id = ? AND left_at IS NULL
                        """)
                .param(roomId)
                .param(participantId)
                .query(String.class)
                .optional();
    }

    /** 지금 참여 중인 방장인지 확인한다. */
    public boolean isHost(String roomId, String participantId) {
        return jdbc.sql(
                        """
                        SELECT EXISTS (
                            SELECT 1 FROM participants
                            WHERE room_id = ? AND participant_id = ? AND is_host AND left_at IS NULL
                        )
                        """)
                .param(roomId)
                .param(participantId)
                .query(Boolean.class)
                .single();
    }

    /** 지금 참여 중인 사람의 회원 ID. 게스트면 비어 있다. */
    public Optional<String> findMemberId(String roomId, String participantId) {
        return jdbc.sql(
                        """
                        SELECT user_id FROM participants
                        WHERE room_id = ? AND participant_id = ? AND user_id IS NOT NULL
                          AND left_at IS NULL
                        """)
                .param(roomId)
                .param(participantId)
                .query(String.class)
                .optional();
    }

    /** 이 회원이 지금 그 방에 참여 중인지 확인한다. */
    public boolean isActiveMember(String roomId, String userId) {
        return jdbc.sql(
                        """
                        SELECT EXISTS (
                            SELECT 1 FROM participants
                            WHERE room_id = ? AND user_id = ? AND left_at IS NULL
                        )
                        """)
                .param(roomId)
                .param(userId)
                .query(Boolean.class)
                .single();
    }

    /** 인증된 방장의 현재 숫자 코드를 조회한다. 미발급이면 새로 발급하지 않고 null을 반환한다. */
    public @Nullable String currentInviteCode(RoomParticipant caller) {
        // 권한과 코드를 같은 시점에 읽고, 방장이 아닌 경우와 코드가 없는 경우를 구분한다.
        return jdbc.sql(
                        """
                        SELECT i.code FROM participants p
                        LEFT JOIN room_invites i
                          ON i.room_id = p.room_id AND NOT i.is_link AND i.revoked_at IS NULL
                        WHERE p.room_id = ? AND p.participant_id = ? AND p.is_host AND p.left_at IS NULL
                        """)
                .params(caller.roomId(), caller.participantId())
                .query(rs -> {
                    if (!rs.next()) throw new ApiException(ErrorCode.FORBIDDEN);
                    return Optional.ofNullable(rs.getString("code"));
                })
                .orElse(null);
    }

    // 퇴장과 동의 변경이 겹쳐도 이미 나간 참여자의 상태를 바꾸지 않으며, 게스트 여부를 함께 반환한다.
    public Optional<Boolean> updateConsents(RoomParticipant participant, Consents consents) {
        return jdbc.sql(
                        """
                        UPDATE participants
                        SET consent_sync_at = clock_timestamp() + interval '5 seconds',
                            ai_processing_consent = ?, voice_sample_consent = ?, transcript_consent = ?,
                            voice_clone_on = voice_clone_on AND ?,
                            voice_sample_id = CASE WHEN ? THEN voice_sample_id ELSE NULL END
                        WHERE room_id = ? AND participant_id = ? AND left_at IS NULL
                        RETURNING guest_id IS NOT NULL
                        """)
                .param(consents.aiProcessing())
                .param(consents.voiceSample())
                .param(consents.transcript())
                .param(consents.voiceSample())
                .param(consents.voiceSample())
                .param(participant.roomId())
                .param(participant.participantId())
                .query(Boolean.class)
                .optional();
    }
}
