package com.pingpong.api.consent;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.RoomTokenService;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Base64;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RoomConsentTests {
    @LocalServerPort int port;
    @Autowired RoomTokenService tokens;
    @Autowired StringRedisTemplate redis;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;

    private HttpResponse<String> put(String token, String body) throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://localhost:"
                                                + port
                                                + "/api/v1/rooms/r1/participants/me/consents"))
                        .header("Content-Type", "application/json")
                        .header("Authorization", "Bearer " + token)
                        .PUT(HttpRequest.BodyPublishers.ofString(body))
                        .build();
        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    @DisplayName("본인의 네 동의만 교체하고 필수 동의 거절 시 기존 값을 유지한다")
    void updatesOnlyCurrentParticipant() throws Exception {
        String token = tokens.issueTokens("r1", "p1").roomToken();
        String original =
                """
                {"ai_processing":true,"voice_use":true,"voice_sample":true,"transcript":true}
                """;
        String changed =
                """
                {"ai_processing":true,"voice_use":true,"voice_sample":false,"transcript":false}
                """;
        assertThat(put(tokens.issueTokens("r1", "p2").roomToken(), original).statusCode())
                .isEqualTo(200);
        assertThat(put(token, original).statusCode()).isEqualTo(200);
        var result = put(token, changed);
        assertThat(result.statusCode()).isEqualTo(200);
        assertThat(mapper.readTree(result.body())).isEqualTo(mapper.readTree(changed));
        assertThat(put(token, changed.replace("\"voice_use\":true", "\"voice_use\":false")).body())
                .contains("CONSENT_REQUIRED");
        var denied =
                put(token, changed.replace("\"ai_processing\":true", "\"ai_processing\":false"));
        assertThat(denied.statusCode()).isEqualTo(422);
        assertThat(denied.body()).contains("CONSENT_REQUIRED");
        for (String incomplete :
                new String[] {
                    changed.replace("\"voice_use\":true,", ""),
                    changed.replace("\"voice_sample\":false,", ""),
                    changed.replace("\"voice_sample\":false", "\"voice_sample\":null")
                }) {
            var invalid = put(token, incomplete);
            assertThat(invalid.statusCode()).isEqualTo(422);
            assertThat(invalid.body()).contains("INVALID_REQUEST");
        }
        var missing = put(token, "{}");
        assertThat(missing.statusCode()).isEqualTo(422);
        assertThat(missing.body()).contains("INVALID_REQUEST");
        assertThat(mapper.readTree(redis.opsForValue().get("room_consents:r1:p1")))
                .isEqualTo(mapper.readTree(changed));
        assertThat(mapper.readTree(redis.opsForValue().get("room_consents:r1:p2")))
                .isEqualTo(mapper.readTree(original));
        assertThat(
                        jdbc.queryForList(
                                "SELECT transcript FROM consent_history WHERE actor_id='p1' AND room_id='r1' AND action='ROOM_UPDATE' ORDER BY seq",
                                Boolean.class))
                .containsExactly(true, false);
        assertThat(
                        jdbc.queryForList(
                                "SELECT voice_sample FROM consent_history WHERE actor_id='p1' AND room_id='r1' AND action='ROOM_UPDATE' ORDER BY seq",
                                Boolean.class))
                .containsExactly(true, false);
        assertThat(redis.getExpire("room_consents:r1:p1")).isPositive();
    }

    @Test
    @DisplayName("듣기만 토큰은 갱신해도 마이크를 송출하지 못하고 기록 동의만 변경할 수 있다")
    void listenOnlySession() throws Exception {
        var session = tokens.issueTokens("r1", "listener", true);
        var participant = tokens.find(session.roomToken()).orElseThrow();
        assertThat(participant.listenOnly()).isTrue();
        for (String jwt :
                new String[] {session.livekitToken(), tokens.issueLiveKitToken(participant)}) {
            var grants =
                    mapper.readTree(Base64.getUrlDecoder().decode(jwt.split("\\.")[1]))
                            .get("video");
            assertThat(grants.get("canPublish").asBoolean()).isFalse();
            assertThat(grants.get("canSubscribe").asBoolean()).isTrue();
            assertThat(grants.has("canPublishSources")).isFalse();
        }
        String body =
                """
                {"ai_processing":false,"voice_use":false,"voice_sample":false,"transcript":true}
                """;
        assertThat(put(session.roomToken(), body).statusCode()).isEqualTo(200);
        assertThat(put(session.roomToken(), body.replace("false", "true")).statusCode())
                .isEqualTo(422);
        assertThat(put(tokens.issueTokens("r1", "speaker").roomToken(), body).body())
                .contains("CONSENT_REQUIRED");
        assertThat(
                        jdbc.queryForObject(
                                "SELECT transcript AND NOT voice_use AND NOT ai_processing FROM consent_history WHERE actor_id='listener'",
                                Boolean.class))
                .isTrue();
        tokens.revoke("r1", "listener");
        assertThat(tokens.find(session.roomToken())).isEmpty();
    }

    @Test
    @DisplayName("로컬 프로필 밖에서는 시연용 동의 경로를 개방하지 않는다")
    void demoIsPrivate() throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://localhost:"
                                                + port
                                                + "/api/v1/local/guest-consents"))
                        .POST(HttpRequest.BodyPublishers.ofString("{}"))
                        .build();
        assertThat(
                        HttpClient.newHttpClient()
                                .send(request, HttpResponse.BodyHandlers.discarding())
                                .statusCode())
                .isEqualTo(401);
    }

    @Test
    @DisplayName("다른 방과 만료된 토큰으로 동의를 바꿀 수 없다")
    void rejectsOtherRoom() throws Exception {
        String token = tokens.issueTokens("r2", "p3").roomToken();
        assertThat(put(token, "{}").statusCode()).isIn(401, 403);
        String revoked = tokens.issueTokens("r1", "p3").roomToken();
        tokens.revoke("r1", "p3");
        assertThat(put(revoked, "{}").statusCode()).isEqualTo(401);
    }
}
