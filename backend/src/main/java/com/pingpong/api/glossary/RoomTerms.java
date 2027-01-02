package com.pingpong.api.glossary;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

/** 방 용어를 DB 에 넣고 꺼낸다. */
@Repository
class RoomTerms {

    record Room(String game, @Nullable String map) {}

    private final JdbcClient jdbc;
    private final JsonMapper json;

    RoomTerms(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /**
     * 트랜잭션이 끝날 때까지 이 방의 용어 변경을 한 번에 하나씩만 하게 한다.
     *
     * <p>NO KEY 로 잠가 그동안에도 참여자는 입장할 수 있다.
     */
    Optional<Room> lockRoom(String roomId) {
        return jdbc.sql("SELECT game, map FROM rooms WHERE room_id = ? FOR NO KEY UPDATE")
                .param(roomId)
                .query((row, index) -> new Room(row.getString("game"), row.getString("map")))
                .optional();
    }

    Optional<Room> findRoom(String roomId) {
        return jdbc.sql("SELECT game, map FROM rooms WHERE room_id = ?")
                .param(roomId)
                .query((row, index) -> new Room(row.getString("game"), row.getString("map")))
                .optional();
    }

    /** 지금 게임이 아니라서 숨긴 용어도 모두 나온다. */
    List<RoomTerm> findAll(String roomId) {
        return jdbc.sql("SELECT * FROM room_terms WHERE room_id = ? ORDER BY created_at, term_id")
                .param(roomId)
                .query(this::toRoomTerm)
                .list();
    }

    Optional<RoomTerm> find(String roomId, String termId) {
        return jdbc.sql("SELECT * FROM room_terms WHERE room_id = ? AND term_id = ?")
                .param(roomId)
                .param(termId)
                .query(this::toRoomTerm)
                .optional();
    }

    void delete(String termId) {
        jdbc.sql("DELETE FROM room_terms WHERE term_id = ?").param(termId).update();
    }

    RoomTerm insert(String roomId, String participantId, TermEntry term) {
        return jdbc.sql(
                        """
                        INSERT INTO room_terms
                            (room_id, created_by, game, source_text, source_lang, meaning, translations,
                             alias_nickname, alias_user_id)
                        VALUES (:room, :participant, :game, :text, :lang,
                            nullif(CAST(:meaning AS text), ''), CAST(:translations AS jsonb),
                            :nickname, :user)
                        RETURNING *
                        """)
                .param("room", roomId)
                .param("participant", participantId)
                .param("game", term.game())
                .param("text", term.sourceText())
                .param("lang", term.sourceLang())
                .param("meaning", term.meaning())
                .param("translations", json.writeValueAsString(term.translations()))
                .param("nickname", term.aliasOf() == null ? null : term.aliasOf().nickname())
                .param("user", term.aliasOf() == null ? null : term.aliasOf().userId())
                .query(this::toRoomTerm)
                .single();
    }

    /** 번역과 별명의 주인은 보낸 것으로 바꾼다. 뜻이 null 이면 전에 쓴 뜻을 남기고 빈 글자면 지운다. 등록자는 바꾸지 않는다. */
    RoomTerm update(
            String termId,
            @Nullable String game,
            @Nullable String meaning,
            Map<String, String> translations,
            TermEntry.@Nullable AliasOwner aliasOf) {
        return jdbc.sql(
                        """
                        UPDATE room_terms SET game = :game,
                            meaning = nullif(coalesce(CAST(:meaning AS text), meaning), ''),
                            translations = CAST(:translations AS jsonb),
                            alias_nickname = :nickname, alias_user_id = :user
                        WHERE term_id = :term RETURNING *
                        """)
                .param("term", termId)
                .param("game", game)
                .param("meaning", meaning)
                .param("translations", json.writeValueAsString(translations))
                .param("nickname", aliasOf == null ? null : aliasOf.nickname())
                .param("user", aliasOf == null ? null : aliasOf.userId())
                .query(this::toRoomTerm)
                .single();
    }

    private RoomTerm toRoomTerm(ResultSet row, int index) throws SQLException {
        return new RoomTerm(
                row.getString("term_id"),
                GlossarySets.toEntry(row, json),
                row.getString("created_by"));
    }
}
