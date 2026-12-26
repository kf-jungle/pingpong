package com.pingpong.api.voice;

import com.pingpong.api.call.VoiceCloneState;
import com.pingpong.api.call.VoiceCloneStatus;
import java.lang.reflect.Method;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

// PP-17이 아직 없는 서버에서도 등록과 상태 조회는 독립적으로 동작한다.
@Component
@ConditionalOnClass(name = "com.pingpong.api.websocket.RoomEventPublisher")
class VoiceNotifications {
    private static final Logger log = LoggerFactory.getLogger(VoiceNotifications.class);
    private final Object publisher;
    private final Method send;
    private final JdbcClient db;

    VoiceNotifications(@Qualifier("roomEventPublisher") Object publisher, JdbcClient db)
            throws NoSuchMethodException {
        this.db = db;
        this.publisher = publisher;
        send =
                publisher
                        .getClass()
                        .getMethod(
                                "publishVoiceCloneStatus",
                                String.class,
                                String.class,
                                VoiceCloneStatus.class);
    }

    void notifyOwners(String sample) {
        try {
            // 같은 사용자가 여러 방에 있더라도 현재 동의한 본인 세션에만 보낸다.
            record Owner(String room, String participant, VoiceCloneState state, int attempt) {}
            var owners =
                    db.sql(
                                    """
                                    SELECT p.room_id,p.participant_id,
                                        CASE WHEN v.clone_ready THEN 'READY'
                                            WHEN v.preview_attempts>0 AND (v.preview_request IS NULL OR v.preview_after<=now()) THEN 'FAILED'
                                            ELSE 'COLLECTING' END,
                                        CASE WHEN v.clone_ready THEN v.ready_attempt ELSE greatest(1,v.preview_attempts) END
                                    FROM participants p JOIN voice_uploads v ON v.sample_id=p.voice_sample_id
                                    WHERE v.sample_id=? AND NOT v.deleted AND v.purge_at>now()
                                        AND p.left_at IS NULL AND p.ai_processing_consent AND p.voice_sample_consent
                                        AND ((v.owner_type='GUEST' AND v.owner_id=p.guest_id)
                                          OR (v.owner_type='MEMBER' AND v.owner_id=p.user_id))
                                    """)
                            .param(sample)
                            .query((rs, n) ->
                                    new Owner(
                                            rs.getString(1),
                                            rs.getString(2),
                                            VoiceCloneState.valueOf(rs.getString(3)),
                                            rs.getInt(4)))
                            .list();
            for (var owner : owners) {
                var status = new VoiceCloneStatus(sample, owner.state(), owner.attempt(), null);
                send.invoke(publisher, owner.room(), owner.participant(), status);
            }
        } catch (ReflectiveOperationException | RuntimeException ex) {
            // 알림 실패로 이미 저장된 선택이나 합성을 되돌리지 않는다.
            log.warn("복제 상태는 방 설정에서 다시 확인해야 합니다. {}", ex.getClass().getSimpleName());
        }
    }
}
