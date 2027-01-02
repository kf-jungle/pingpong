package com.pingpong.api.room;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.consent.Consents;
import com.pingpong.api.profile.MemberAccounts;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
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

    /** 지금 참여 중인 사람들. 번호 순서다. */
    public List<RoomParticipantResponse> findParticipants(String roomId) {
        return jdbc.sql(
                        """
                        SELECT participant_id, number, nickname, speak_lang FROM participants
                        WHERE room_id = ? AND left_at IS NULL ORDER BY number
                        """)
                .param(roomId)
                .query((rs, row) ->
                        new RoomParticipantResponse(
                                rs.getString("participant_id"),
                                rs.getInt("number"),
                                rs.getString("nickname"),
                                Lang.valueOf(rs.getString("speak_lang").toUpperCase(Locale.ROOT))))
                .list();
    }

    /**
     * 지금 참여 중인 사람을 별명의 주인과 맞춰 볼 때 쓴다.
     *
     * @param userId 회원 ID. 게스트면 null 이다. 화면이나 AI 로 보내지 않는다.
     */
    public record Identity(String participantId, String nickname, @Nullable String userId) {}

    public List<Identity> findIdentities(String roomId) {
        return jdbc.sql(
                        """
                        SELECT participant_id, nickname, user_id FROM participants
                        WHERE room_id = ? AND left_at IS NULL ORDER BY number
                        """)
                .param(roomId)
                .query(Identity.class)
                .list();
    }

    /** 지금 참여 중인 사람이 통역을 듣는 언어 */
    public Optional<Lang> findListenLang(String roomId, String participantId) {
        return jdbc.sql(
                        """
                        SELECT listen_lang FROM participants
                        WHERE room_id = ? AND participant_id = ? AND left_at IS NULL
                        """)
                .params(roomId, participantId)
                .query(String.class)
                .optional()
                .map(it -> Lang.valueOf(it.toUpperCase(Locale.ROOT)));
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

    /**
     * 그때 한 말의 글을 잠깐 보관해도 되는지 확인한다. 참여 중이고, 말하기 전에 지금 안내에 동의했어야 한다.
     *
     * <p>보관을 알리기 전에 입장해 아직 통화 중인 사람의 말은 남기지 않는다. 회원은 계정의 동의를, 게스트는 지금 문구에 동의한 이력을 본다. 게스트의 이력은 24시간
     * 뒤에 지워지므로 그보다 긴 통화에서는 보관을 멈춘다.
     */
    public boolean allowsKeepingSpeech(RoomParticipant participant, Instant at) {
        return findAgreed(participant.roomId(), at).contains(participant.participantId());
    }

    /** 지금 참여 중이고, 그 시각까지 지금 안내에 동의한 사람들의 참여자 ID */
    public Set<String> findAgreed(String roomId, Instant at) {
        return jdbc.sql(
                        """
                        SELECT p.participant_id
                        FROM participants p LEFT JOIN users u ON u.user_id = p.user_id
                        WHERE p.room_id = :room AND p.left_at IS NULL AND p.ai_processing_consent
                          AND CASE WHEN p.user_id IS NOT NULL THEN
                              u.ai_processing_consent AND u.ai_processing_version = :account
                              AND u.ai_processing_changed_at <= :at
                              ELSE EXISTS (
                                  SELECT 1 FROM consent_history h
                                  WHERE h.actor_id = p.participant_id AND h.room_id = p.room_id
                                    AND h.notice_version = :entry AND h.recorded_at <= :at)
                              END
                        """)
                .param("room", roomId)
                .param("account", MemberAccounts.NOTICE_VERSION)
                .param("entry", PartyRoomService.NOTICE_VERSION)
                .param("at", at.atOffset(ZoneOffset.UTC))
                .query(String.class)
                .set();
    }

    /** 방에서 하는 게임. 방이 끝났으면 {@code NOT_FOUND} 로 알린다. */
    public String findGame(String roomId) {
        return jdbc.sql("SELECT game FROM rooms WHERE room_id = ?")
                .param(roomId)
                .query(String.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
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
