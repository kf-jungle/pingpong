package com.pingpong.api.voice;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
final class RoomEnrollment {
    private final JdbcClient db;
    private final TransactionTemplate transactions;
    private final VoiceSampleService samples;
    private final RoomVoiceSync sync;
    private final Optional<VoiceNotifications> notifications;

    RoomEnrollment(
            JdbcClient db,
            TransactionTemplate transactions,
            VoiceSampleService samples,
            RoomVoiceSync sync,
            Optional<VoiceNotifications> notifications) {
        this.db = db;
        this.transactions = transactions;
        this.samples = samples;
        this.sync = sync;
        this.notifications = notifications;
    }

    CreateVoiceSampleResponse begin(RoomParticipant me, String token, String account) {
        return begin(me, token, account, false);
    }

    CreateVoiceSampleResponse begin(
            RoomParticipant me, String token, String account, boolean fromEntry) {
        var ticket =
                transactions.execute(tx -> {
                    var user =
                            db.sql(
                                            """
                                            SELECT user_id,guest_id FROM participants
                                            WHERE room_id=? AND participant_id=? AND left_at IS NULL
                                                AND ai_processing_consent AND voice_sample_id IS NULL
                                            """)
                                    .params(me.roomId(), me.participantId())
                                    .query((rs, row) ->
                                            new CurrentUser(
                                                    rs.getString(1) == null
                                                            ? CurrentUser.Type.GUEST
                                                            : CurrentUser.Type.MEMBER,
                                                    rs.getString(1),
                                                    rs.getString(2)))
                                    .optional()
                                    .orElseThrow(RoomEnrollment::unavailable);
                    if (fromEntry) samples.claimEntryConsent(me);
                    // 중복 요청도 기존 발급 한도를 공유한다. 참여자 갱신에 실패하면 발급 행도 롤백한다.
                    var target =
                            samples.reserve(
                                    user,
                                    new CreateVoiceSampleRequest(
                                            "voice.wav",
                                            "audio/wav",
                                            VoiceAudio.AUTOMATIC_BYTES,
                                            account),
                                    me.participantId());
                    int added =
                            db.sql(
                                            """
                                            UPDATE participants SET voice_sample_id=?,voice_sample_consent=true,voice_clone_on=false
                                            WHERE room_id=? AND participant_id=? AND left_at IS NULL AND ai_processing_consent
                                                AND voice_sample_id IS NULL
                                                AND user_id IS NOT DISTINCT FROM ? AND guest_id IS NOT DISTINCT FROM ?
                                            """)
                                    .params(
                                            target.voiceSampleId(),
                                            me.roomId(),
                                            me.participantId(),
                                            user.userId(),
                                            user.guestId())
                                    .update();
                    if (added != 1) throw unavailable();
                    samples.requireCurrent(me, token);
                    samples.recordConsent(me.participantId(), true);
                    return target;
                });
        sync.send(me.participantId());
        notifications.ifPresent(n -> n.notifyOwners(ticket.voiceSampleId()));
        return ticket;
    }

    RoomVoiceController.Status complete(RoomParticipant me, String id, String token) {
        samples.prepare(
                id,
                () -> pending(me, id, token),
                () -> {
                    // 모델 응답은 외부 요청이다. 기다리는 동안 나가거나 철회·교체한 경우 이전 결과는 버린다.
                    int updated =
                            db.sql(
                                            """
                                            UPDATE participants SET voice_clone_on=true
                                            WHERE room_id=? AND participant_id=? AND voice_sample_id=?
                                                AND left_at IS NULL AND ai_processing_consent AND voice_sample_consent
                                            """)
                                    .params(me.roomId(), me.participantId(), id)
                                    .update();
                    if (updated != 1) throw unavailable();
                    samples.requireCurrent(me, token);
                });
        sync.send(me.participantId());
        return samples.status(me);
    }

    private VoiceSampleService.Upload pending(RoomParticipant me, String id, String token) {
        samples.requireCurrent(me, token);
        return db.sql(
                        """
                        SELECT v.size_bytes,v.content_type,CASE WHEN v.account_consent_at IS NOT NULL THEN v.owner_id END,v.clone_ready FROM voice_uploads v
                        JOIN participants p ON p.participant_id=v.automatic_participant_id
                        WHERE v.sample_id=? AND p.room_id=? AND p.participant_id=? AND NOT v.clone_ready
                            AND voice_sample_available(v)
                            AND ((v.owner_type='GUEST' AND v.owner_id=p.guest_id)
                                OR (v.owner_type='MEMBER' AND v.owner_id=p.user_id))
                        """)
                .params(id, me.roomId(), me.participantId())
                .query((rs, row) ->
                        new VoiceSampleService.Upload(
                                rs.getLong(1), rs.getString(2), rs.getString(3), rs.getBoolean(4)))
                .optional()
                .orElseThrow(RoomEnrollment::unavailable);
    }

    RoomVoiceController.Status cancel(RoomParticipant me, String id, String token) {
        var result =
                transactions.execute(tx -> {
                    // 이전 시도의 취소가 늦게 도착해도 새 시도나 직접 녹음한 샘플을 끄지 않는다.
                    int removed =
                            db.sql(
                                            """
                                            UPDATE participants p SET voice_sample_id=NULL,voice_clone_on=false,voice_sample_consent=false
                                            FROM voice_uploads v WHERE v.sample_id=? AND v.automatic_participant_id=p.participant_id
                                                AND p.room_id=? AND p.participant_id=? AND p.left_at IS NULL AND p.voice_sample_id=v.sample_id
                                            """)
                                    .params(id, me.roomId(), me.participantId())
                                    .update();
                    samples.requireCurrent(me, token);
                    if (removed == 1) samples.recordConsent(me.participantId(), false);
                    return samples.status(me);
                });
        sync.send(me.participantId());
        return result;
    }

    private static ApiException unavailable() {
        return new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
    }
}
