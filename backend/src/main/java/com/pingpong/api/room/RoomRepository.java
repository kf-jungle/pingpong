package com.pingpong.api.room;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.call.InterpretationSettingsResponse;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.Visibility;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class RoomRepository {
    record Room(
            String name, String game, @Nullable String map, int capacity, Visibility visibility) {}

    private static final int ENTRY_LOCK_NAMESPACE = 14;

    record Member(
            RoomParticipantResponse profile,
            boolean host,
            InterpretationSettingsResponse settings) {}

    private final JdbcClient db;

    RoomRepository(JdbcClient db) {
        this.db = db;
    }

    Optional<RoomParticipant> previousEntry(@Nullable EntryRequest request) {
        if (request == null) return Optional.empty();
        // 같은 키를 기다렸다가 재발급하면 먼저 성공한 응답의 토큰이 즉시 무효가 된다.
        var id = request.id();
        boolean acquired =
                db.sql("SELECT pg_try_advisory_xact_lock(?)")
                        .param(id.getMostSignificantBits() ^ id.getLeastSignificantBits())
                        .query(Boolean.class)
                        .single();
        if (!acquired) throw new ApiException(ErrorCode.TOO_MANY_REQUESTS);
        return db.sql(
                        """
                        SELECT e.fingerprint, p.room_id, p.participant_id
                        FROM room_entry_requests e LEFT JOIN participants p USING (participant_id)
                        WHERE e.request_id = ?
                        """)
                .param(id)
                .query((rs, n) -> {
                    if (!Arrays.equals(request.fingerprint(), rs.getBytes("fingerprint"))) {
                        throw new ApiException(ErrorCode.INVALID_REQUEST);
                    }
                    if (rs.getString("participant_id") == null) {
                        throw new ApiException(ErrorCode.FORBIDDEN);
                    }
                    return new RoomParticipant(
                            rs.getString("room_id"), rs.getString("participant_id"));
                })
                .optional();
    }

    // 방을 먼저 잠근 뒤 퇴장·강퇴가 토큰 재발급과 교차하지 않게 해당 참여자만 잠근다.
    void lockActiveOwner(RoomParticipant previous, CurrentUser user, boolean host) {
        db.sql(
                        """
                        SELECT participant_id FROM participants
                        WHERE room_id = ? AND participant_id = ? AND is_host = ?
                          AND left_at IS NULL AND (user_id = ? OR guest_id = ?)
                        FOR UPDATE
                        """)
                .params(
                        previous.roomId(),
                        previous.participantId(),
                        host,
                        user.userId(),
                        user.guestId())
                .query(String.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }

    void saveEntry(@Nullable EntryRequest request, String participantId) {
        if (request == null) return;
        db.sql(
                        """
                        INSERT INTO room_entry_requests (request_id, participant_id, fingerprint)
                        VALUES (?, ?, ?)
                        """)
                .params(request.id(), participantId, request.fingerprint())
                .update();
    }

    void createRoom(String id, CreateRoomRequest request) {
        db.sql(
                        """
                        INSERT INTO rooms (room_id, name, game, map, capacity, visibility)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """)
                .params(
                        id,
                        EntryRequest.trimName(request.name()),
                        request.game(),
                        request.map(),
                        request.capacity(),
                        request.visibility().name().toLowerCase(Locale.ROOT))
                .update();
    }

    Optional<Room> room(String id, boolean lock) {
        return db.sql(
                        "SELECT name, game, map, capacity, visibility FROM rooms WHERE room_id = ?"
                                + (lock ? " FOR UPDATE" : ""))
                .param(id)
                .query((rs, n) ->
                        new Room(
                                rs.getString("name"),
                                rs.getString("game"),
                                rs.getString("map"),
                                rs.getInt("capacity"),
                                Visibility.valueOf(
                                        rs.getString("visibility").toUpperCase(Locale.ROOT))))
                .optional();
    }

    boolean isHost(String roomId, String participantId) {
        return db.sql(
                        "SELECT is_host FROM participants WHERE room_id = ? AND participant_id = ? AND left_at IS NULL")
                .params(roomId, participantId)
                .query(Boolean.class)
                .optional()
                .orElse(false);
    }

    void lockEntry(CurrentUser user) {
        String id = user.type() == CurrentUser.Type.MEMBER ? user.userId() : user.guestId();
        // 요청별 단일 키 잠금과 구분하고, 같은 사용자의 방 생성과 입장만 직렬화한다.
        db.sql("SELECT pg_advisory_xact_lock(?, hashtext(?))")
                .params(ENTRY_LOCK_NAMESPACE, user.type() + ":" + id)
                .query((rs, n) -> true)
                .single();
    }

    List<RoomParticipant> activeParticipations(CurrentUser user) {
        boolean member = user.type() == CurrentUser.Type.MEMBER;
        return db.sql(
                        """
                        SELECT room_id, participant_id FROM participants
                        WHERE left_at IS NULL AND (user_id = ? OR guest_id = ?)
                        ORDER BY joined_at, participant_id
                        """)
                .params(member ? user.userId() : null, member ? null : user.guestId())
                .query((rs, n) ->
                        new RoomParticipant(
                                rs.getString("room_id"), rs.getString("participant_id")))
                .list();
    }

    List<Member> activeMembers(String roomId) {
        return db.sql(
                        """
                        SELECT participant_id, number, nickname, is_host, speak_lang, listen_lang,
                               interpretation_on, voice_clone_on
                        FROM participants WHERE room_id = ? AND left_at IS NULL ORDER BY number
                        """)
                .param(roomId)
                .query((rs, n) -> {
                    var language =
                            Lang.valueOf(rs.getString("speak_lang").toUpperCase(Locale.ROOT));
                    var profile =
                            new RoomParticipantResponse(
                                    rs.getString("participant_id"),
                                    rs.getInt("number"),
                                    rs.getString("nickname"),
                                    language);
                    var settings =
                            new InterpretationSettingsResponse(
                                    language,
                                    Lang.valueOf(
                                            rs.getString("listen_lang").toUpperCase(Locale.ROOT)),
                                    rs.getBoolean("interpretation_on"),
                                    rs.getBoolean("voice_clone_on"));
                    return new Member(profile, rs.getBoolean("is_host"), settings);
                })
                .list();
    }

    void addMember(
            String roomId,
            String participantId,
            int number,
            boolean host,
            CurrentUser user,
            String nickname,
            JoinRoomRequest request) {
        db.sql(
                        """
                        INSERT INTO participants (participant_id, room_id, user_id, guest_id, number,
                            nickname, is_host, speak_lang, listen_lang, interpretation_on, voice_clone_on,
                            transcript_consent, ai_processing_consent, voice_sample_consent)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, true, false, ?, ?, ?)
                        """)
                .params(
                        participantId,
                        roomId,
                        user.userId(),
                        user.guestId(),
                        number,
                        EntryRequest.trimName(nickname),
                        host,
                        request.speakLang().name().toLowerCase(Locale.ROOT),
                        request.listenLang().name().toLowerCase(Locale.ROOT),
                        request.consents().transcript(),
                        request.consents().aiProcessing(),
                        request.consents().voiceSample())
                .update();
    }

    String resolveInvite(String code) {
        return db.sql("SELECT room_id, revoked_at FROM room_invites WHERE code = ?")
                .param(code)
                .query((rs, n) -> {
                    String roomId = rs.getString("room_id");
                    if (roomId == null || rs.getTimestamp("revoked_at") != null) {
                        throw new ApiException(ErrorCode.INVITE_EXPIRED);
                    }
                    return roomId;
                })
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.INVITE_NOT_FOUND));
    }

    boolean insertInvite(String roomId, String code, boolean link) {
        return db.sql(
                                """
                                INSERT INTO room_invites (room_id, code, is_link) VALUES (?, ?, ?)
                                ON CONFLICT (code) DO NOTHING
                                """)
                        .params(roomId, code, link)
                        .update()
                == 1;
    }

    void revokeNumber(String roomId) {
        db.sql(
                        """
                        UPDATE room_invites SET revoked_at = CURRENT_TIMESTAMP
                        WHERE room_id = ? AND NOT is_link AND revoked_at IS NULL
                        """)
                .param(roomId)
                .update();
    }

    Optional<String> activeCode(String roomId, boolean link) {
        return db.sql(
                        """
                        SELECT code FROM room_invites
                        WHERE room_id = ? AND is_link = ? AND revoked_at IS NULL
                        """)
                .params(roomId, link)
                .query(String.class)
                .optional();
    }
}
