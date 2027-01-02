package com.pingpong.api.glossary;

import com.pingpong.api.glossary.GlossarySetsResponse.GlossarySetResponse;
import com.pingpong.api.glossary.GlossarySetsResponse.SetServer;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** 저장한 용어집을 DB 에 넣고 꺼낸다. */
@Repository
class GlossarySets {

    /** 내 용어집과 내가 지금 멤버인 서버의 용어집만 나온다. 볼 수 있는지는 이 쿼리 하나로만 가린다. */
    private static final String READABLE =
            """
            SELECT g.glossary_set_id, g.name, g.server_id, a.server_name, g.created_at,
                   max(t.game) AS game, count(*) AS term_count,
                   g.server_id IS NULL OR a.manage_glossary AS can_delete
            FROM glossary_sets g
            JOIN glossary_set_terms t USING (glossary_set_id)
            LEFT JOIN server_management_access a ON a.server_id = g.server_id AND a.user_id = :user
            WHERE (g.user_id = :user OR a.user_id IS NOT NULL)
              AND (CAST(:id AS text) IS NULL OR g.glossary_set_id = :id)
            GROUP BY g.glossary_set_id, a.server_name, a.manage_glossary
            ORDER BY g.created_at DESC, g.glossary_set_id
            """;

    private final JdbcClient jdbc;
    private final JsonMapper json;

    GlossarySets(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    List<GlossarySetResponse> findReadable(String userId) {
        return readable(userId, null).list();
    }

    Optional<GlossarySetResponse> findReadable(String userId, String setId) {
        return readable(userId, setId).optional();
    }

    private JdbcClient.MappedQuerySpec<GlossarySetResponse> readable(
            String userId, @Nullable String setId) {
        return jdbc.sql(READABLE)
                .param("user", userId)
                .param("id", setId)
                .query(GlossarySets::toResponse);
    }

    /** 내가 용어집을 저장할 수 있는 서버 */
    List<SetServer> findWritableServers(String userId) {
        return jdbc.sql(
                        """
                        SELECT server_id, server_name AS name FROM server_management_access
                        WHERE user_id = ? AND manage_glossary ORDER BY server_name, server_id
                        """)
                .param(userId)
                .query(SetServer.class)
                .list();
    }

    List<TermEntry> findTerms(String setId) {
        return jdbc.sql(
                        """
                        SELECT * FROM glossary_set_terms WHERE glossary_set_id = ?
                        ORDER BY source_lang, source_text
                        """)
                .param(setId)
                .query((row, index) -> toEntry(row, json))
                .list();
    }

    /**
     * 서버가 저장한 모든 용어집의 용어. 같은 말이 여럿이면 {@code game} 의 것, 나중에 저장한 것이 앞에 온다.
     *
     * <p>별명은 번역이 모두 팀원의 닉네임이라 뺀다.
     */
    List<TermEntry> findServerTerms(String serverId, @Nullable String game) {
        return jdbc.sql(
                        """
                        SELECT t.* FROM glossary_sets g JOIN glossary_set_terms t USING (glossary_set_id)
                        WHERE g.server_id = ? AND t.alias_nickname IS NULL
                        ORDER BY t.game IS NOT DISTINCT FROM ? DESC, g.created_at DESC,
                            t.source_lang, t.source_text
                        """)
                .param(serverId)
                .param(game)
                .query((row, index) -> toEntry(row, json))
                .list();
    }

    /** {@code serverId} 가 null 이면 저장한 회원의 것이다. */
    String insert(String userId, @Nullable String serverId, String name, List<TermEntry> terms) {
        var setId =
                jdbc.sql(
                                """
                                INSERT INTO glossary_sets (name, user_id, server_id)
                                VALUES (?, ?, ?) RETURNING glossary_set_id
                                """)
                        .param(name)
                        .param(serverId == null ? userId : null)
                        .param(serverId)
                        .query(String.class)
                        .single();
        for (var term : terms) {
            jdbc.sql(
                            """
                            INSERT INTO glossary_set_terms
                                (glossary_set_id, game, source_text, source_lang, meaning, translations,
                                 alias_nickname, alias_user_id)
                            VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?)
                            """)
                    .param(setId)
                    .param(term.game())
                    .param(term.sourceText())
                    .param(term.sourceLang())
                    .param(term.meaning())
                    .param(json.writeValueAsString(term.translations()))
                    .param(term.aliasOf() == null ? null : term.aliasOf().nickname())
                    .param(term.aliasOf() == null ? null : term.aliasOf().userId())
                    .update();
        }
        return setId;
    }

    void delete(String setId) {
        jdbc.sql("DELETE FROM glossary_sets WHERE glossary_set_id = ?").param(setId).update();
    }

    /** 방 용어와 저장한 용어는 내용을 담는 열이 같다. */
    static TermEntry toEntry(ResultSet row, JsonMapper json) throws SQLException {
        var nickname = row.getString("alias_nickname");
        return new TermEntry(
                row.getString("game"),
                row.getString("source_text"),
                row.getString("source_lang"),
                row.getString("meaning"),
                json.readValue(
                        row.getString("translations"), new TypeReference<Map<String, String>>() {}),
                nickname == null
                        ? null
                        : new TermEntry.AliasOwner(nickname, row.getString("alias_user_id")));
    }

    private static GlossarySetResponse toResponse(ResultSet row, int index) throws SQLException {
        var serverId = row.getString("server_id");
        return new GlossarySetResponse(
                row.getString("glossary_set_id"),
                row.getString("name"),
                serverId == null ? null : new SetServer(serverId, row.getString("server_name")),
                row.getString("game"),
                row.getInt("term_count"),
                row.getObject("created_at", OffsetDateTime.class).toInstant(),
                row.getBoolean("can_delete"));
    }
}
