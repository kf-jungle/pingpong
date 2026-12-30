package com.pingpong.api.glossary;

import com.pingpong.api.common.Lang;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** 게임과 맵에 연결된 기본 용어 묶음을 DB 에서 읽는다. */
@Repository
class DefaultTerms {

    /**
     * 같은 말이 여러 묶음에 있으면 범위가 가장 좁은 묶음의 용어만 고른다. 연결된 묶음이 없으면 빈 목록이다.
     *
     * <p>{@code map} 이 null 이면 그 게임의 모든 맵 용어를 넣는다. 방을 만들 때 맵을 고르지 않아도 지명을 알아들어야 한다.
     */
    private static final String NARROWEST_TERMS =
            """
            SELECT DISTINCT ON (t.source_lang, t.source_text)
                t.term_id, p.layer, t.source_text, t.source_lang, t.meaning, t.translations
            FROM game_pack_links l
            JOIN glossary_packs p USING (pack_id)
            JOIN glossary_terms t USING (pack_id)
            WHERE l.game = :game
                AND (CAST(:map AS text) IS NULL OR l.map IS NULL OR l.map = :map)
            ORDER BY t.source_lang, t.source_text,
                array_position(
                    ARRAY['COMMON', 'GENRE', 'MECHANIC', 'GAME', 'MAP'], p.layer) DESC,
                t.term_id
            """;

    private final JdbcClient jdbc;
    private final JsonMapper json;

    DefaultTerms(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /** 워커가 읽는 방 용어 스냅샷에 넣을 용어. 스냅샷 형식에는 뜻이 없다. */
    List<SnapshotTerm> find(String game, @Nullable String map) {
        return query(
                game,
                map,
                (row, index) ->
                        new SnapshotTerm(
                                row.getString("term_id"),
                                row.getString("layer"),
                                row.getString("source_text"),
                                row.getString("source_lang"),
                                json.readValue(
                                        row.getString("translations"),
                                        new TypeReference<Map<String, String>>() {})));
    }

    /** 방 용어집 화면에 보여 줄 용어. {@link #find} 와 같은 용어를 고른다. */
    List<GlossaryTermResponse> list(String game, @Nullable String map) {
        return query(
                game,
                map,
                (row, index) ->
                        new GlossaryTermResponse(
                                row.getString("source_text"),
                                json.convertValue(row.getString("source_lang"), Lang.class),
                                row.getString("meaning"),
                                json.readValue(
                                        row.getString("translations"),
                                        new TypeReference<Map<Lang, String>>() {})));
    }

    private <T> List<T> query(String game, @Nullable String map, RowMapper<T> mapper) {
        return jdbc.sql(NARROWEST_TERMS).param("game", game).param("map", map).query(mapper).list();
    }
}
