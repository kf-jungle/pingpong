package com.pingpong.api.glossary;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.ItemsResponse;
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
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class DefaultTermListTests {

    @Autowired DefaultTerms defaultTerms;
    @Autowired JsonMapper json;
    @LocalServerPort int port;

    /** 로그인도 방 토큰도 없이 부른다. */
    private HttpResponse<String> get(String query) throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create("http://localhost:" + port + "/api/v1/glossary" + query))
                        .build();
        try (var client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }

    private JsonNode items(String query) throws Exception {
        var response = get(query);
        assertThat(response.statusCode()).isEqualTo(200);
        return json.readTree(response.body()).required("items");
    }

    @Test
    @DisplayName("로그인하지 않아도 워커가 쓰는 것과 같은 기본 용어를 뜻과 함께 준다")
    void listsSameTermsAsWorker() throws Exception {
        var items = items("?game=pubg&map=erangel");

        assertThat(items.valueStream().map(it -> it.required("source_text").asString()))
                .isNotEmpty()
                .containsExactlyElementsOf(
                        defaultTerms.find("pubg", "erangel").stream()
                                .map(SnapshotTerm::sourceText)
                                .toList());
        assertThat(items.valueStream())
                .filteredOn(it -> it.required("source_text").asString().equals("뚝배기"))
                .singleElement()
                .satisfies(it -> {
                    assertThat(it.required("source_lang").asString()).isEqualTo("ko");
                    assertThat(it.required("translations").required("en").asString())
                            .isEqualTo("helmet");
                    assertThat(it.propertyNames())
                            .containsExactlyInAnyOrder(
                                    "source_text", "source_lang", "meaning", "translations");
                });
    }

    @Test
    @DisplayName("배포한 기본 용어에는 모두 뜻이 있다")
    void everyTermHasMeaning() throws Exception {
        assertThat(items("?game=pubg").valueStream())
                .isNotEmpty()
                .allMatch(it -> !it.required("meaning").asString("").isBlank());
    }

    @Test
    @DisplayName("배포한 기본 용어에는 모두 영어, 일본어, 중국어 번역이 있다")
    void everyTermHasEveryLanguage() throws Exception {
        assertThat(items("?game=pubg").valueStream())
                .isNotEmpty()
                .allSatisfy(it ->
                        assertThat(it.required("translations").propertyNames())
                                .containsExactlyInAnyOrder("en", "ja", "zh"));
    }

    @Test
    @DisplayName("맵을 생략하면 그 게임의 모든 맵 용어를 넣고, 용어가 없는 게임은 빈 목록이다")
    void includesEveryMapWhenMapIsOmitted() throws Exception {
        assertThat(items("?game=pubg")).isEqualTo(items("?game=pubg&map=erangel"));
        assertThat(items("?game=lol")).isEmpty();
    }

    @Test
    @DisplayName("게임을 보내지 않으면 INVALID_REQUEST로 거절한다")
    void requiresGame() throws Exception {
        var response = get("");

        assertThat(response.statusCode()).isEqualTo(422);
        assertThat(json.readTree(response.body()).required("code").asString())
                .isEqualTo("INVALID_REQUEST");
    }

    @Test
    @DisplayName("GET /glossary 계약 예시가 응답 DTO 형식과 일치한다")
    void matchesContract() throws Exception {
        var raw = Files.readString(Path.of("../contracts/glossary/default-terms.response.json"));

        var dto = json.readValue(raw, new TypeReference<ItemsResponse<GlossaryTermResponse>>() {});

        assertThat(json.readTree(json.writeValueAsString(dto))).isEqualTo(json.readTree(raw));
    }
}
