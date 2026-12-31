package com.pingpong.api.game;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class GamesTests {

    @Autowired JsonMapper json;
    @Autowired JdbcTemplate db;
    @LocalServerPort int port;

    @Test
    @DisplayName("로그인하지 않아도 게임 목록을 계약 예시와 같은 형식으로 준다")
    void listsGamesWithoutLogin() throws Exception {
        var request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/games"))
                        .build();

        try (var client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
            var response = client.send(request, HttpResponse.BodyHandlers.ofString());

            assertThat(response.statusCode()).isEqualTo(200);
            assertThat(json.readTree(response.body()))
                    .isEqualTo(
                            json.readTree(
                                    Files.readString(
                                            Path.of("../contracts/glossary/games.response.json"))));
        }
    }

    @Test
    @DisplayName("기본 용어를 연결한 게임과 맵은 모두 방을 만들 수 있는 목록에 있다")
    void supportsEveryGameWithTerms() {
        var links =
                db.queryForList(
                        "SELECT DISTINCT game, map FROM game_pack_links ORDER BY game, map");

        assertThat(links)
                .isNotEmpty()
                .allMatch(link ->
                        Games.supports((String) link.get("game"), (String) link.get("map")));
    }

    @Test
    @DisplayName("목록에 없는 게임이나 그 게임에 없는 맵은 거절한다")
    void rejectsUnknownGameAndMap() {
        assertThat(Games.supports("pubg", null)).isTrue();
        assertThat(Games.supports("pubg", "miramar")).isFalse();
        assertThat(Games.supports("lol", "erangel")).isFalse();
        assertThat(Games.supports("unknown", null)).isFalse();
    }

    @Test
    @DisplayName("게임을 추가하면 AI 가 알아볼 별명도 함께 넣는다")
    void everyGameHasNickname() {
        assertThat(Games.promptList()).contains("- lol (리그 오브 레전드, 롤").doesNotContain("null");
    }
}
