package com.pingpong.api.consent;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class GuestConsentTests {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    @Autowired ConsentHistory history;
    private final HttpClient client =
            HttpClient.newBuilder().cookieHandler(new CookieManager()).build();

    private HttpResponse<String> send(HttpClient browser, String path, String json)
            throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://localhost:"
                                                + port
                                                + "/api/v1/guest-consents"
                                                + path))
                        .header("Content-Type", "application/json")
                        .method(
                                path.isEmpty() ? "POST" : "PUT",
                                HttpRequest.BodyPublishers.ofString(json))
                        .build();
        return browser.send(request, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    @DisplayName("입장, 대화 기록 동의와 철회를 보관하고 중복·타 세션·만료 요청을 구분한다")
    void storesChanges() throws Exception {
        var notice =
                mapper.readTree(Path.of("../contracts/examples/guest-consent-v6.json").toFile());
        var example = notice.get("example");
        String body = example.toString();
        assertThat(
                        send(client, "", body.replace(GuestConsentController.VERSION, "guest-v5"))
                                .statusCode())
                .isEqualTo(422);
        UUID id = UUID.fromString(example.get("event_id").asString());
        String path = "/" + id + "/transcript";
        String enabled =
                "{\"notice_version\":\""
                        + notice.get("version").asString()
                        + "\",\"transcript\":true}";
        assertThat(
                        send(
                                        client,
                                        "",
                                        body.replace(
                                                "\"ai_processing\":true",
                                                "\"ai_processing\":false"))
                                .body())
                .contains("CONSENT_REQUIRED");
        assertThat(send(client, "", body).statusCode()).isEqualTo(200);
        assertThat(send(client, "", body).statusCode()).isEqualTo(200);
        assertThat(
                        send(
                                        client,
                                        "",
                                        body.replace("\"ai_checked\":false", "\"ai_checked\":true"))
                                .statusCode())
                .isEqualTo(422);
        assertThat(
                        jdbc.queryForObject(
                                "SELECT ai_processing AND NOT ai_checked FROM consent_history WHERE event_id=?",
                                Boolean.class,
                                id))
                .isTrue();
        assertThat(
                        send(
                                        client,
                                        "",
                                        body.replace(
                                                "\"terms_checked\":false",
                                                "\"terms_checked\":true"))
                                .statusCode())
                .isEqualTo(422);
        assertThat(send(HttpClient.newHttpClient(), path, enabled).statusCode()).isEqualTo(404);
        assertThat(send(client, path, enabled).statusCode()).isEqualTo(200);
        assertThat(send(client, path, enabled).statusCode()).isEqualTo(200);
        assertThat(send(client, path, enabled.replace("true", "false")).statusCode())
                .isEqualTo(200);
        assertThat(
                        jdbc.queryForList(
                                "SELECT action FROM consent_history WHERE entry_id=? AND terms_accepted AND ai_processing AND NOT voice_sample AND notice_version=? ORDER BY seq",
                                String.class,
                                id,
                                GuestConsentController.VERSION))
                .containsExactly("SPEAK", "TRANSCRIPT_ON", "TRANSCRIPT_OFF");
        jdbc.update(
                "UPDATE consent_history SET recorded_at=now()-interval '25 hours', expires_at=now()-interval '1 hour' WHERE entry_id=?",
                id);
        assertThat(send(client, path, enabled).statusCode()).isEqualTo(404);
        history.purgeExpired();
        assertThat(
                        jdbc.queryForObject(
                                "SELECT count(*) FROM consent_history WHERE entry_id=?",
                                Long.class,
                                id))
                .isZero();
    }

    @Test
    @DisplayName("잘못된 동의문·필수 동의 누락은 저장하지 않고 서버 목록 입장에는 음성 동의를 부여하지 않는다")
    void rejectsMismatches() throws Exception {
        var id = UUID.randomUUID();
        String body =
                """
                {"event_id":"%s","notice_version":"%s","mode":"SERVER","room_id":null,
                "terms_accepted":true,"terms_checked":false,"ai_processing":false,"ai_checked":false}
                """
                        .formatted(id, GuestConsentController.VERSION);
        assertThat(
                        send(client, "", body.replace(GuestConsentController.VERSION, "unknown"))
                                .statusCode())
                .isEqualTo(422);
        assertThat(send(client, "", body.replace("SERVER", "LISTEN")).statusCode()).isEqualTo(422);
        assertThat(send(client, "", body.replace("SERVER", "SPEAK").replace("null", "5")).body())
                .contains("CONSENT_REQUIRED");
        assertThat(send(client, "", body.replace("true", "false")).body())
                .contains("CONSENT_REQUIRED");
        assertThat(send(client, "", body.replace("false", "true")).statusCode()).isEqualTo(422);
        assertThat(send(client, "", body).statusCode()).isEqualTo(200);
        assertThat(
                        jdbc.queryForObject(
                                "SELECT NOT (ai_processing OR voice_sample OR transcript) FROM consent_history WHERE event_id=?",
                                Boolean.class,
                                id))
                .isTrue();
    }
}
