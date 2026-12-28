package com.pingpong.api.voice;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.call.VoiceCloneState;
import com.pingpong.api.call.VoiceCloneStatus;
import com.pingpong.api.websocket.RoomEventPublisher;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
public class VoiceNotifications {
    private static final Logger log = LoggerFactory.getLogger(VoiceNotifications.class);
    private final RoomEventPublisher publisher;
    private final JdbcClient db;
    private final VoiceProfiles profiles;

    VoiceNotifications(RoomEventPublisher publisher, JdbcClient db, VoiceProfiles profiles) {
        this.db = db;
        this.publisher = publisher;
        this.profiles = profiles;
    }

    private record Owner(String room, String participant, VoiceCloneStatus status) {}

    // 재접속 조회와 알림 모두 현재 사용 가능한 샘플의 소유자 및 참여 동의를 확인한다.
    private JdbcClient.StatementSpec owners(String condition) {
        return db.sql(
                """
                SELECT p.room_id,p.participant_id, v.sample_id,
                    CASE WHEN %1$s THEN 'READY'
                        WHEN v.preview_attempts>0 AND (v.preview_request IS NULL OR v.preview_after<=now()) THEN 'FAILED'
                        ELSE 'COLLECTING' END,
                    CASE WHEN %1$s THEN v.ready_attempt ELSE greatest(1,v.preview_attempts) END
                FROM participants p JOIN voice_uploads v ON v.sample_id=p.voice_sample_id
                WHERE voice_sample_available(v)
                    AND p.left_at IS NULL AND p.ai_processing_consent AND p.voice_sample_consent
                    AND ((v.owner_type='GUEST' AND v.owner_id=p.guest_id)
                      OR (v.owner_type='MEMBER' AND v.owner_id=p.user_id))
                """
                                .formatted(profiles.readyCondition())
                        + condition);
    }

    private static Owner owner(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        return new Owner(
                rs.getString(1),
                rs.getString(2),
                new VoiceCloneStatus(
                        rs.getString(3),
                        VoiceCloneState.valueOf(rs.getString(4)),
                        rs.getInt(5),
                        null));
    }

    public @Nullable VoiceCloneStatus current(RoomParticipant caller) {
        return owners(" AND p.room_id=? AND p.participant_id=?")
                .params(caller.roomId(), caller.participantId())
                .query(VoiceNotifications::owner)
                .optional()
                .map(Owner::status)
                .orElse(null);
    }

    void notifyOwners(String sample) {
        try {
            for (var owner :
                    owners(" AND v.sample_id=?")
                            .param(sample)
                            .query(VoiceNotifications::owner)
                            .list()) {
                publisher.publishVoiceCloneStatus(
                        owner.room(), owner.participant(), owner.status());
            }
        } catch (RuntimeException ex) {
            // 알림 실패로 이미 저장된 선택이나 합성을 되돌리지 않는다.
            log.warn("복제 상태는 방 설정에서 다시 확인해야 합니다. {}", ex.getClass().getSimpleName());
        }
    }
}
