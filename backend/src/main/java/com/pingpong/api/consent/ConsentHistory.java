package com.pingpong.api.consent;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
@EnableScheduling
public class ConsentHistory {
    private final JdbcTemplate jdbc;

    ConsentHistory(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // 방 토큰 경로에는 최초 약관이나 화면 버전이 오지 않으므로 추정하지 않는다.
    void recordRoomChange(RoomParticipant participant, Consents value, boolean guest) {
        recordRoomConsent(participant, value, guest, "ROOM_UPDATE", null, null);
    }

    /** 회원은 입장할 때 안내를 보거나 약관에 동의하지 않으므로 noticeVersion 과 termsAccepted 가 null 이다. */
    public void recordRoomEntry(
            RoomParticipant participant,
            Consents value,
            boolean guest,
            @Nullable String noticeVersion,
            @Nullable Boolean termsAccepted) {
        recordRoomConsent(participant, value, guest, "SPEAK", noticeVersion, termsAccepted);
    }

    // 방이 삭제돼도 보관 기준이 유지되도록 게스트는 24시간, 회원은 30일 만료 시각을 기록한다.
    private void recordRoomConsent(
            RoomParticipant participant,
            Consents value,
            boolean guest,
            String action,
            @Nullable String noticeVersion,
            @Nullable Boolean termsAccepted) {
        jdbc.update(
                """
                INSERT INTO consent_history
                  (event_id, actor_id, room_id, action, notice_version, terms_accepted,
                   ai_processing, voice_sample, transcript, expires_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?,
                        CASE WHEN ?
                             THEN clock_timestamp() + interval '24 hours'
                             ELSE clock_timestamp() + interval '30 days' END)
                """,
                UUID.randomUUID(),
                participant.participantId(),
                participant.roomId(),
                action,
                noticeVersion,
                termsAccepted,
                value.aiProcessing(),
                value.voiceSample(),
                value.transcript(),
                guest);
    }

    void recordEntry(String guest, GuestConsentController.Entry entry) {
        int count =
                jdbc.update(
                        """
                        INSERT INTO consent_history
                          (event_id, entry_id, actor_id, room_id, action, notice_version, terms_accepted,
                           terms_checked, ai_checked, ai_processing, voice_sample, transcript, expires_at)
                        VALUES (?, ?, ?, ?, ?, ?, true, ?, ?, ?, false, false,
                                clock_timestamp() + interval '24 hours')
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
                        entry.aiProcessing());
        if (count == 0) {
            // 응답 유실 뒤 같은 요청만 성공으로 돌려준다.
            Boolean duplicate =
                    jdbc.queryForObject(
                            """
                            SELECT EXISTS (SELECT 1 FROM consent_history WHERE event_id=? AND actor_id=?
                             AND room_id IS NOT DISTINCT FROM ? AND action=? AND notice_version=?
                             AND terms_checked=? AND ai_checked=? AND expires_at > now())
                            """,
                            Boolean.class,
                            entry.eventId(),
                            guest,
                            entry.roomKey(),
                            entry.mode().name(),
                            entry.noticeVersion(),
                            entry.termsChecked(),
                            entry.aiChecked());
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
                            AND action='SPEAK' AND notice_version=?
                            AND expires_at > now() FOR UPDATE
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
                   ai_processing, voice_sample, transcript, expires_at)
                SELECT ?, event_id, actor_id, room_id, ?, notice_version, terms_accepted,
                       ai_processing, voice_sample, ?, clock_timestamp() + interval '24 hours'
                FROM consent_history WHERE event_id=?
                """,
                UUID.randomUUID(),
                enabled ? "TRANSCRIPT_ON" : "TRANSCRIPT_OFF",
                enabled,
                entryId);
    }

    // 게스트 24시간·회원 30일 만료 시각이 지난 이력을 정리한다.
    @Scheduled(fixedDelay = 60000)
    void purgeExpired() {
        jdbc.update("DELETE FROM consent_history WHERE expires_at <= now()");
    }
}
