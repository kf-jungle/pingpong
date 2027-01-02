package com.pingpong.api.room;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.call.InterpretationSettingsResponse;
import com.pingpong.api.call.UpdateInterpretationSettingsRequest;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.Names;
import com.pingpong.api.common.Visibility;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.consent.Consents;
import com.pingpong.api.server.ChannelAccess;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
class RoomRepository {
    record Room(
            String name,
            String game,
            @Nullable String map,
            @Nullable Integer capacity,
            Visibility visibility,
            @Nullable VoiceChannel voiceChannel) {}

    record PublicRoom(String roomId, PublicRoomResponse item) {}

    private static final int ENTRY_LOCK_NAMESPACE = 14;
    private static final int SESSION_LOCK_NAMESPACE = 15;

    record Member(
            RoomParticipantResponse profile,
            boolean host,
            InterpretationSettingsResponse settings,
            Consents consents,
            long version) {}

    record Recovery(
            @Nullable UUID owner,
            long version,
            @Nullable String sid,
            @Nullable Instant deadline,
            boolean expired,
            boolean reserved,
            boolean consented) {}

    record SavedSettings(InterpretationSettingsResponse settings, boolean speakLangChanged) {}

    private final JdbcClient db;
    private final JsonMapper json;

    RoomRepository(JdbcClient db, JsonMapper json) {
        this.db = db;
        this.json = json;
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
    // 생성 재시도만 방장 권한이 필요하다. 초대 입장 응답을 받기 전에 방장을 승계할 수도 있다.
    void lockActiveOwner(RoomParticipant previous, CurrentUser user, boolean requireHost) {
        db.sql(
                        """
                        SELECT participant_id FROM participants
                        WHERE room_id = ? AND participant_id = ? AND (NOT ? OR is_host)
                          AND left_at IS NULL AND (user_id = ? OR guest_id = ?)
                          AND owner_session_ref IS NOT DISTINCT FROM ?
                        FOR UPDATE
                        """)
                .params(
                        previous.roomId(),
                        previous.participantId(),
                        requireHost,
                        user.userId(),
                        user.guestId(),
                        user.ownerSessionRef())
                .query(String.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }

    Optional<Recovery> recovery(RoomParticipant me, boolean lock) {
        return db.sql(
                        """
                        SELECT owner_session_ref, session_version, livekit_sid, reconnect_deadline_at,
                               reconnect_deadline_at <= clock_timestamp() AS expired,
                               resume_until > clock_timestamp() AS reserved, ai_processing_consent
                        FROM participants WHERE room_id = ? AND participant_id = ? AND left_at IS NULL
                        """
                                + (lock ? " FOR UPDATE" : ""))
                .params(me.roomId(), me.participantId())
                .query((rs, n) -> {
                    var deadline = rs.getTimestamp("reconnect_deadline_at");
                    return new Recovery(
                            rs.getObject("owner_session_ref", UUID.class),
                            rs.getLong("session_version"),
                            rs.getString("livekit_sid"),
                            deadline == null ? null : deadline.toInstant(),
                            rs.getBoolean("expired"),
                            rs.getBoolean("reserved"),
                            rs.getBoolean("ai_processing_consent"));
                })
                .optional();
    }

    Instant reserve(RoomParticipant me, long version) {
        return db.sql(
                        """
                        UPDATE participants
                        SET session_version = session_version + 1,
                            resume_until = clock_timestamp() + interval '10 seconds'
                        WHERE participant_id = ? AND room_id = ? AND left_at IS NULL
                          AND session_version = ? AND ai_processing_consent
                          AND (resume_until IS NULL OR resume_until <= clock_timestamp())
                          AND (reconnect_deadline_at IS NULL OR reconnect_deadline_at > clock_timestamp())
                        RETURNING resume_until
                        """)
                .params(me.participantId(), me.roomId(), version)
                .query(OffsetDateTime.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.ROOM_SESSION_CHANGED))
                .toInstant();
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
                        Names.trim(request.name()),
                        request.game(),
                        request.map(),
                        request.capacity(),
                        request.visibility().name().toLowerCase(Locale.ROOT))
                .update();
    }

    // 사이드바의 수와 목록에 동일한 참여 조건을 적용한다. 요약에는 닉네임과 링크가 필요 없다.
    private static final String PUBLIC_ROOMS =
            """
            FROM rooms r
            JOIN room_invites i ON i.room_id = r.room_id AND i.is_link AND i.revoked_at IS NULL
            JOIN participants p ON p.room_id = r.room_id AND p.left_at IS NULL
            WHERE r.visibility = 'public'
              AND NOT EXISTS (
                  SELECT 1 FROM participants mine
                  WHERE mine.room_id = r.room_id AND mine.user_id = :viewer
                    AND (mine.left_at IS NULL OR mine.removed)
              )
              AND (CAST(:game AS text) IS NULL OR r.game = :game)
              AND (CAST(:before AS text) IS NULL OR r.room_id < :before)
            GROUP BY r.room_id, i.code
            HAVING count(*) < r.capacity
               AND (CAST(:lang AS text) IS NULL OR bool_or(p.speak_lang = :lang))
            """;

    long countPublicRooms(@Nullable String game, @Nullable Lang lang, String viewer) {
        return db.sql("SELECT count(*) FROM (SELECT 1 " + PUBLIC_ROOMS + ") available")
                .param("viewer", viewer)
                .param("game", game)
                .param("before", null)
                .param("lang", lang == null ? null : lang.name().toLowerCase(Locale.ROOT))
                .query(Long.class)
                .single();
    }

    List<PublicRoom> publicRooms(
            @Nullable String game,
            @Nullable Lang lang,
            @Nullable String before,
            int limit,
            @Nullable String sidebarViewer) {
        // 통화가 확인된 사람만 명단에 싣는다. 재접속 대기 중인 사람은 방 정원에만 포함한다.
        // 언어 조건은 집계 후에 적용해야 다른 언어를 쓰는 참여자도 인원과 정원 비교에 포함된다.
        return db.sql(
                        """
                        SELECT r.room_id, r.name, r.game, r.map, r.capacity, i.code,
                               count(*) AS participants,
                               array_agg(DISTINCT p.speak_lang ORDER BY p.speak_lang) AS langs,
                               COALESCE(jsonb_agg(jsonb_build_object(
                                   'number', p.number, 'nickname', p.nickname, 'speak_lang', p.speak_lang
                               ) ORDER BY p.number) FILTER (
                                   WHERE CAST(:viewer AS text) IS NOT NULL AND p.livekit_sid IS NOT NULL
                                     AND p.reconnect_deadline_at IS NULL
                                     AND (p.resume_until IS NULL OR p.resume_until <= now())
                               ), '[]'::jsonb) AS voices
                        """
                                + PUBLIC_ROOMS
                                + """
                                ORDER BY r.room_id DESC
                                LIMIT :limit
                                """)
                .param("viewer", sidebarViewer)
                .param("game", game)
                .param("before", before)
                .param("lang", lang == null ? null : lang.name().toLowerCase(Locale.ROOT))
                .param("limit", limit)
                .query((rs, n) -> {
                    var langs =
                            Arrays.stream((String[]) rs.getArray("langs").getArray())
                                    .map(value -> Lang.valueOf(value.toUpperCase(Locale.ROOT)))
                                    .toList();
                    var item =
                            new PublicRoomResponse(
                                    rs.getString("name"),
                                    rs.getString("game"),
                                    rs.getString("map"),
                                    rs.getInt("participants"),
                                    rs.getInt("capacity"),
                                    langs,
                                    rs.getString("code"),
                                    sidebarViewer == null
                                            ? null
                                            : List.of(
                                                    json.readValue(
                                                            rs.getString("voices"),
                                                            PublicRoomResponse.VoiceParticipant[]
                                                                    .class)));
                    return new PublicRoom(rs.getString("room_id"), item);
                })
                .list();
    }

    record ChannelEntry(String name, String nickname, String type) {}

    // 빈 채널에 동시에 두 명이 들어와도 한 통화방만 만든다. 채널을 잠근 뒤 별도 쿼리에서 최신 방을 읽는다.
    ChannelEntry lockChannel(String channelId, String userId) {
        return db.sql(
                        """
                        SELECT c.name, u.nickname, c.type
                        FROM channels c JOIN server_members m ON m.server_id = c.server_id
                        JOIN users u ON u.user_id = m.user_id
                        WHERE c.channel_id = ? AND m.user_id = ?
                        FOR UPDATE OF c FOR KEY SHARE OF m
                        """)
                .params(channelId, userId)
                .query((row, n) ->
                        new ChannelEntry(
                                row.getString("name"),
                                row.getString("nickname"),
                                row.getString("type")))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }

    record VoiceCaller(ChannelAccess.Seat seat, RoomParticipant participant) {}

    /** 이 서버의 음성 통화방을 모두 잠그고 통화 중인 사람을 준다. 방 안에서는 방장이 마지막이다. */
    List<VoiceCaller> lockVoiceCallers(String serverId) {
        // 로그아웃처럼 여러 방을 잠그는 다른 요청과 순서가 엇갈리지 않게 방 ID순으로 잠근다.
        db.sql(
                        """
                        SELECT r.room_id FROM rooms r JOIN channels c ON c.channel_id = r.voice_channel_id
                        WHERE c.server_id = ? ORDER BY r.room_id FOR UPDATE OF r
                        """)
                .param(serverId)
                .query(String.class)
                .list();
        // 기다리는 동안 방장이 나갔을 수 있어 잠근 뒤에 명단을 읽는다.
        return db.sql(
                        """
                        SELECT r.voice_channel_id, p.user_id, p.room_id, p.participant_id
                        FROM channels c JOIN rooms r ON r.voice_channel_id = c.channel_id
                        JOIN participants p ON p.room_id = r.room_id
                        WHERE c.server_id = ? AND p.left_at IS NULL
                        ORDER BY p.room_id, p.is_host, p.number
                        """)
                .param(serverId)
                .query((rs, n) ->
                        new VoiceCaller(
                                new ChannelAccess.Seat(
                                        rs.getString("user_id"), rs.getString("voice_channel_id")),
                                new RoomParticipant(
                                        rs.getString("room_id"), rs.getString("participant_id"))))
                .list();
    }

    void rename(String roomId, String name) {
        db.sql("UPDATE rooms SET name = ? WHERE room_id = ?").params(name, roomId).update();
    }

    Optional<String> activeChannelRoom(String channelId) {
        return db.sql("SELECT room_id FROM rooms WHERE voice_channel_id = ? FOR UPDATE")
                .param(channelId)
                .query(String.class)
                .optional();
    }

    void createChannelRoom(String roomId, String channelId, String name, String game) {
        db.sql(
                        """
                        INSERT INTO rooms (room_id,voice_channel_id,name,game,capacity,visibility)
                        VALUES (?, ?, ?, ?, NULL, 'private')
                        """)
                .params(roomId, channelId, name, game)
                .update();
    }

    void recruit(RoomParticipant caller, @Nullable String title, @Nullable String game) {
        // 방 토큰만 남은 탈퇴 회원은 모집을 갱신할 수 없다.
        int count =
                db.sql(
                                """
                                UPDATE rooms r SET recruitment_title=?,recruitment_game=?
                                FROM channels c JOIN server_members m ON c.server_id=m.server_id
                                JOIN participants p ON p.user_id=m.user_id
                                WHERE r.voice_channel_id=c.channel_id AND r.room_id=? AND p.room_id=r.room_id
                                AND p.participant_id=? AND p.left_at IS NULL AND p.is_host
                                """)
                        .params(title, game, caller.roomId(), caller.participantId())
                        .update();
        if (count != 1) throw new ApiException(ErrorCode.FORBIDDEN);
    }

    void update(String roomId, Room room) {
        db.sql("UPDATE rooms SET visibility = ?, game = ?, map = ? WHERE room_id = ?")
                .param(room.visibility().name().toLowerCase(Locale.ROOT))
                .param(room.game())
                .param(room.map())
                .param(roomId)
                .update();
    }

    Optional<Room> room(String id, boolean lock) {
        return db.sql(
                        """
                        SELECT r.name, r.game, r.map, r.capacity, r.visibility,
                               r.voice_channel_id, c.server_id, r.recruitment_title, r.recruitment_game
                        FROM rooms r LEFT JOIN channels c ON r.voice_channel_id=c.channel_id WHERE r.room_id = ?
                        """
                                + (lock ? " FOR UPDATE OF r" : ""))
                .param(id)
                .query((rs, n) ->
                        new Room(
                                rs.getString("name"),
                                rs.getString("game"),
                                rs.getString("map"),
                                rs.getObject("capacity", Integer.class),
                                Visibility.valueOf(
                                        rs.getString("visibility").toUpperCase(Locale.ROOT)),
                                rs.getString("voice_channel_id") == null
                                        ? null
                                        : new VoiceChannel(
                                                rs.getString("server_id"),
                                                rs.getString("voice_channel_id"),
                                                rs.getString("recruitment_title"),
                                                rs.getString("recruitment_game"))))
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

    boolean wasRemoved(String roomId, String userId) {
        return db.sql(
                        """
                        SELECT EXISTS (
                            SELECT 1 FROM participants WHERE room_id = ? AND user_id = ? AND removed
                        )
                        """)
                .params(roomId, userId)
                .query(Boolean.class)
                .single();
    }

    record Departure(boolean host, boolean guest) {}

    Optional<Departure> markLeft(RoomParticipant participant, boolean removed) {
        return db.sql(
                        """
                        UPDATE participants SET left_at = GREATEST(clock_timestamp(), joined_at),
                            reconnect_deadline_at = NULL, resume_until = NULL, livekit_sid = NULL,
                            session_version = session_version + 1, removed = ?
                        WHERE room_id = ? AND participant_id = ? AND left_at IS NULL
                        RETURNING is_host, guest_id IS NOT NULL AS guest
                        """)
                .params(removed, participant.roomId(), participant.participantId())
                .query((rs, n) -> new Departure(rs.getBoolean("is_host"), rs.getBoolean("guest")))
                .optional();
    }

    int activeCount(String roomId) {
        return db.sql("SELECT count(*) FROM participants WHERE room_id = ? AND left_at IS NULL")
                .param(roomId)
                .query(Integer.class)
                .single();
    }

    String promotePartyHost(String roomId) {
        return db.sql(
                        """
                        UPDATE participants SET is_host = true
                        WHERE participant_id = (
                            SELECT participant_id FROM participants
                            WHERE room_id = ? AND left_at IS NULL
                            ORDER BY user_id IS NULL, joined_at, participant_id
                            LIMIT 1
                        )
                        RETURNING participant_id
                        """)
                .param(roomId)
                .query(String.class)
                .single();
    }

    void deleteEmptyParty(String roomId) {
        // 초대는 방 삭제 후에도 만료 여부를 구분하고, 용어는 작성자와 방을 모두 참조한다.
        db.sql(
                        """
                        UPDATE room_invites SET revoked_at = clock_timestamp()
                        WHERE room_id = ? AND revoked_at IS NULL
                        """)
                .param(roomId)
                .update();
        db.sql("DELETE FROM room_terms WHERE room_id = ?").param(roomId).update();
        db.sql("DELETE FROM participants WHERE room_id = ?").param(roomId).update();
        db.sql("DELETE FROM rooms WHERE room_id = ?").param(roomId).update();
    }

    void lockEntry(CurrentUser user) {
        String id = user.type() == CurrentUser.Type.MEMBER ? user.userId() : user.guestId();
        // 요청별 단일 키 잠금과 구분하고, 같은 사용자의 방 생성과 입장만 직렬화한다.
        advisoryLock(ENTRY_LOCK_NAMESPACE, user.type() + ":" + id);
        if (user.ownerSessionRef() != null) lockSession(user.ownerSessionRef());
    }

    /** 로그인과 로그아웃이 같은 세션의 입장과 겹치지 않게 한다. 로그인하기 전에는 게스트 ID 가 없을 수도 있어 세션으로 잠근다. */
    void lockSession(UUID sessionRef) {
        advisoryLock(SESSION_LOCK_NAMESPACE, sessionRef.toString());
    }

    private void advisoryLock(int namespace, String key) {
        db.sql("SELECT pg_advisory_xact_lock(?, hashtext(?))")
                .params(namespace, key)
                .query((rs, n) -> true)
                .single();
    }

    List<RoomParticipant> activeInSession(UUID sessionRef) {
        return db.sql(
                        """
                        SELECT room_id, participant_id FROM participants
                        WHERE left_at IS NULL AND owner_session_ref = ?
                        """)
                .param(sessionRef)
                .query((rs, n) ->
                        new RoomParticipant(
                                rs.getString("room_id"), rs.getString("participant_id")))
                .list();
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
                               interpretation_on, voice_clone_on, session_version,
                               ai_processing_consent, voice_sample_consent, transcript_consent
                        FROM participants WHERE room_id = ? AND left_at IS NULL ORDER BY number
                        """)
                .param(roomId)
                .query((rs, n) -> {
                    var language = lang(rs.getString("speak_lang"));
                    var profile =
                            new RoomParticipantResponse(
                                    rs.getString("participant_id"),
                                    rs.getInt("number"),
                                    rs.getString("nickname"),
                                    language);
                    var settings =
                            new InterpretationSettingsResponse(
                                    language,
                                    lang(rs.getString("listen_lang")),
                                    rs.getBoolean("interpretation_on"),
                                    rs.getBoolean("voice_clone_on"));
                    var consents =
                            new Consents(
                                    rs.getBoolean("ai_processing_consent"),
                                    rs.getBoolean("voice_sample_consent"),
                                    rs.getBoolean("transcript_consent"));
                    return new Member(
                            profile,
                            rs.getBoolean("is_host"),
                            settings,
                            consents,
                            rs.getLong("session_version"));
                })
                .list();
    }

    /** 참여자 행만 잠근다. 방까지 잠그면 Redis가 느릴 때 설정 저장도 함께 밀린다. */
    Optional<SavedSettings> updateSettings(
            RoomParticipant me, UpdateInterpretationSettingsRequest change) {
        return db.sql(
                        """
                        UPDATE participants p
                        SET speak_lang = COALESCE(CAST(:speak AS text), p.speak_lang),
                            listen_lang = COALESCE(CAST(:listen AS text), p.listen_lang),
                            interpretation_on = COALESCE(CAST(:on AS boolean), p.interpretation_on)
                        FROM (
                            SELECT participant_id, speak_lang FROM participants
                            WHERE room_id = :room AND participant_id = :me AND left_at IS NULL
                            FOR UPDATE
                        ) before
                        WHERE p.participant_id = before.participant_id
                        RETURNING p.speak_lang, p.listen_lang, p.interpretation_on, p.voice_clone_on,
                                  p.speak_lang <> before.speak_lang AS speak_lang_changed
                        """)
                .param("speak", key(change.speakLang()))
                .param("listen", key(change.listenLang()))
                .param("on", change.interpretationOn())
                .param("room", me.roomId())
                .param("me", me.participantId())
                .query((rs, n) ->
                        new SavedSettings(
                                new InterpretationSettingsResponse(
                                        lang(rs.getString("speak_lang")),
                                        lang(rs.getString("listen_lang")),
                                        rs.getBoolean("interpretation_on"),
                                        rs.getBoolean("voice_clone_on")),
                                rs.getBoolean("speak_lang_changed")))
                .optional();
    }

    private static @Nullable String key(@Nullable Lang lang) {
        return lang == null ? null : lang.name().toLowerCase(Locale.ROOT);
    }

    private static Lang lang(String key) {
        return Lang.valueOf(key.toUpperCase(Locale.ROOT));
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
                            transcript_consent, ai_processing_consent, voice_sample_consent, owner_session_ref, auto_voice_pending)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, true, false, ?, ?, ?, ?,
                          CASE WHEN ? THEN ? ELSE EXISTS (
                            SELECT FROM users WHERE user_id=? AND ai_processing_consent
                              AND auto_voice_consent_at IS NOT NULL
                          ) END)
                        """)
                .params(
                        participantId,
                        roomId,
                        user.userId(),
                        user.guestId(),
                        number,
                        Names.trim(nickname),
                        host,
                        request.speakLang().name().toLowerCase(Locale.ROOT),
                        request.listenLang().name().toLowerCase(Locale.ROOT),
                        request.consents().transcript(),
                        request.consents().aiProcessing(),
                        request.consents().voiceSample(),
                        user.ownerSessionRef(),
                        user.type() == CurrentUser.Type.GUEST,
                        request.consents().voiceSample(),
                        user.userId())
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

    boolean revokeInvite(String roomId, boolean link) {
        return db.sql(
                                """
                                UPDATE room_invites SET revoked_at = clock_timestamp()
                                WHERE room_id = ? AND is_link = ? AND revoked_at IS NULL
                                """)
                        .params(roomId, link)
                        .update()
                == 1;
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
