package com.pingpong.api.glossary;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import com.pingpong.api.TestcontainersConfiguration;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/** 실제 기본 용어가 바뀌어도 깨지지 않게, 규칙은 테스트에서 넣은 용어로 확인한다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Transactional
class DefaultTermsTests {

    @Autowired DefaultTerms defaultTerms;
    @Autowired JdbcTemplate db;

    private void pack(String packId, String layer) {
        db.update("INSERT INTO glossary_packs (pack_id, layer) VALUES (?, ?)", packId, layer);
    }

    private void term(String termId, String packId, String text, String english) {
        db.update(
                """
                INSERT INTO glossary_terms (term_id, pack_id, source_text, source_lang, translations)
                VALUES (?, ?, ?, 'ko', jsonb_build_object('en', ?::text))
                """,
                termId,
                packId,
                text,
                english);
    }

    private void link(String game, String map, String packId) {
        db.update(
                "INSERT INTO game_pack_links (game, map, pack_id) VALUES (?, ?, ?)",
                game,
                map,
                packId);
    }

    @Test
    @DisplayName("같은 말이 여러 묶음에 있으면 범위가 가장 좁은 묶음의 용어를 쓴다")
    void picksNarrowestLayer() {
        pack("test_map", "MAP");
        pack("test_common", "COMMON");
        pack("test_game", "GAME");
        term("d_test_1", "test_map", "세이브", "map save");
        term("d_test_2", "test_common", "세이브", "common save");
        term("d_test_3", "test_game", "세이브", "game save");
        link("test_game", null, "test_common");
        link("test_game", null, "test_game");
        link("test_game", "test_map", "test_map");

        assertThat(defaultTerms.find("test_game", "test_map"))
                .containsExactly(
                        new SnapshotTerm("d_test_1", "MAP", "세이브", "ko", Map.of("en", "map save")));
        assertThat(defaultTerms.find("test_game", "other_map"))
                .extracting(SnapshotTerm::termId)
                .containsExactly("d_test_3");
    }

    @Test
    @DisplayName("맵을 고르지 않으면 그 게임의 모든 맵 용어를 넣고, 고르면 그 맵의 용어만 넣는다")
    void includesEveryMapWhenMapIsNotChosen() {
        pack("test_game", "GAME");
        pack("test_map_a", "MAP");
        pack("test_map_b", "MAP");
        pack("test_other_game_map", "MAP");
        term("d_test_1", "test_game", "세이브", "save");
        term("d_test_2", "test_map_a", "가 마을", "Town A");
        term("d_test_3", "test_map_b", "나 마을", "Town B");
        term("d_test_4", "test_other_game_map", "다 마을", "Town C");
        link("test_game", null, "test_game");
        link("test_game", "map_a", "test_map_a");
        link("test_game", "map_b", "test_map_b");
        link("test_other_game", "map_a", "test_other_game_map");

        assertThat(defaultTerms.find("test_game", null))
                .extracting(SnapshotTerm::termId)
                .containsExactlyInAnyOrder("d_test_1", "d_test_2", "d_test_3");
        assertThat(defaultTerms.find("test_game", "map_a"))
                .extracting(SnapshotTerm::termId)
                .containsExactlyInAnyOrder("d_test_1", "d_test_2");
    }

    @Test
    @DisplayName("한 묶음을 여러 게임이 함께 쓰고, 연결하지 않은 묶음은 섞이지 않는다")
    void sharesPackBetweenGames() {
        pack("test_common", "COMMON");
        pack("test_mechanic", "MECHANIC");
        term("d_test_1", "test_common", "엄호", "cover");
        term("d_test_2", "test_mechanic", "자기장", "zone");
        link("test_game_a", null, "test_common");
        link("test_game_a", null, "test_mechanic");
        link("test_game_b", null, "test_common");

        assertThat(defaultTerms.find("test_game_a", null))
                .extracting(SnapshotTerm::termId, SnapshotTerm::layer)
                .containsExactlyInAnyOrder(
                        tuple("d_test_1", "COMMON"), tuple("d_test_2", "MECHANIC"));
        assertThat(defaultTerms.find("test_game_b", null))
                .extracting(SnapshotTerm::termId)
                .containsExactly("d_test_1");
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{}",
                "[]",
                "{\"en\": [\"cover\"]}",
                "{\"en\": null}",
                "{\"en\": \" \"}",
                "{\"jp\": \"援護\"}",
                "{\"ko\": \"엄호\"}"
            })
    @DisplayName("번역이 비었거나 글자가 아니거나 언어 코드가 틀린 용어는 저장할 수 없다")
    void rejectsInvalidTranslations(String translations) {
        pack("test_common", "COMMON");

        assertThatThrownBy(() ->
                        db.update(
                                """
                                INSERT INTO glossary_terms
                                    (term_id, pack_id, source_text, source_lang, translations)
                                VALUES ('d_test_1', 'test_common', '엄호', 'ko', ?::jsonb)
                                """,
                                translations))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("맵을 정하지 않은 같은 연결을 두 번 넣을 수 없다")
    void rejectsDuplicateLinkWithoutMap() {
        pack("test_common", "COMMON");
        link("test_game", null, "test_common");

        assertThatThrownBy(() -> link("test_game", null, "test_common"))
                .isInstanceOf(DuplicateKeyException.class);
    }
}
