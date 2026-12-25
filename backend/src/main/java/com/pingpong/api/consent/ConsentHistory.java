package com.pingpong.api.consent;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
@EnableScheduling
class ConsentHistory {
    private final JdbcTemplate jdbc;

    ConsentHistory(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // 방 토큰 경로에는 최초 약관이나 화면 버전이 오지 않으므로 추정하지 않는다.
    void recordRoomChange(RoomParticipant participant, Consents value) {
        jdbc.update(
                """
                INSERT INTO consent_history
                  (event_id, actor_id, room_id, action, ai_processing, voice_use, voice_sample, transcript)
                VALUES (?, ?, ?, 'ROOM_UPDATE', ?, ?, ?, ?)
                """,
                UUID.randomUUID(),
                participant.participantId(),
                participant.roomId(),
                value.aiProcessing(),
                value.voiceUse(),
                value.voiceSample(),
                value.transcript());
    }

    void recordEntry(String guest, GuestConsentController.Entry entry) {
        int count =
                jdbc.update(
                        """
                        INSERT INTO consent_history
                          (event_id, entry_id, actor_id, room_id, action, notice_version, terms_accepted,
                           terms_checked, ai_checked, voice_checked, ai_processing, voice_use, voice_sample, transcript)
                        VALUES (?, ?, ?, ?, ?, ?, true, ?, ?, ?, ?, ?, false, false)
                        ON CONFLICT (event_id) DO NOTHING
                        """,
                        entry.eventId(),
                        entry.eventId(),
                        guest,
                        entry.roomKey(),
                        entry.mode().name(),
                        entry.noticeVersion(),
                        entry.termsChecked(),
                        entry.aiChecked(),
                        entry.voiceChecked(),
                        entry.aiProcessing(),
                        entry.voiceUse());
        if (count == 0) {
            // 응답 유실 뒤 같은 요청만 성공으로 돌려준다.
            Boolean duplicate =
                    jdbc.queryForObject(
                            """
                            SELECT EXISTS (SELECT 1 FROM consent_history WHERE event_id=? AND actor_id=?
                             AND room_id IS NOT DISTINCT FROM ? AND action=? AND notice_version=?
                             AND terms_checked=? AND ai_checked=? AND voice_checked=? AND recorded_at > now()-interval '24 hours')
                            """,
                            Boolean.class,
                            entry.eventId(),
                            guest,
                            entry.roomKey(),
                            entry.mode().name(),
                            entry.noticeVersion(),
                            entry.termsChecked(),
                            entry.aiChecked(),
                            entry.voiceChecked());
            if (!Boolean.TRUE.equals(duplicate)) throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
    }

    @Transactional
    public void recordTranscript(String guest, UUID entryId, boolean enabled) {
        // 같은 입장의 변경은 직렬화하고 응답 유실로 재전송한 PUT은 한 번만 남긴다.
        var locked =
                jdbc.queryForList(
                        """
                        SELECT event_id FROM consent_history WHERE event_id=? AND actor_id=?
                            AND action IN ('SPEAK','LISTEN') AND notice_version=?
                            AND recorded_at > now()-interval '24 hours' FOR UPDATE
                        """,
                        UUID.class,
                        entryId,
                        guest,
                        GuestConsentController.VERSION);
        if (locked.isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
        Boolean previous =
                jdbc.queryForObject(
                        """
                        SELECT transcript FROM consent_history WHERE actor_id=? AND entry_id=?
                        ORDER BY seq DESC LIMIT 1
                        """,
                        Boolean.class,
                        guest,
                        entryId);
        if (Boolean.valueOf(enabled).equals(previous)) return;
        jdbc.update(
                """
                INSERT INTO consent_history
                  (event_id, entry_id, actor_id, room_id, action, notice_version, terms_accepted,
                   ai_processing, voice_use, voice_sample, transcript)
                SELECT ?, event_id, actor_id, room_id, ?, notice_version, terms_accepted,
                       ai_processing, voice_use, voice_sample, ?
                FROM consent_history WHERE event_id=?
                """,
                UUID.randomUUID(),
                enabled ? "TRANSCRIPT_ON" : "TRANSCRIPT_OFF",
                enabled,
                entryId);
    }

    @Scheduled(fixedDelay = 60000)
    void purgeExpired() {
        jdbc.update("DELETE FROM consent_history WHERE recorded_at <= now() - interval '24 hours'");
    }
}
