package com.pingpong.api.consent;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.RoomTokenService;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.jdbc.Sql;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Sql(
        statements = {
            "INSERT INTO users (user_id,nickname,tag) VALUES ('u1','회원1','1234')",
            "INSERT INTO rooms (room_id,name,game,capacity,visibility) VALUES ('r1','동의 테스트','pubg',4,'private')",
            """
            INSERT INTO participants (participant_id,room_id,user_id,guest_id,number,nickname,is_host,speak_lang,listen_lang,
                interpretation_on,voice_clone_on,voice_sample_id,ai_processing_consent,voice_sample_consent,transcript_consent)
            VALUES ('p1','r1',null,'g1',1,'손님1',true,'ko','en',true,true,'vs1',true,true,false),
                   ('p2','r1',null,'g2',2,'손님2',false,'en','ko',true,false,null,true,false,false),
                   ('speaker','r1',null,'g3',3,'손님3',false,'ko','ko',true,false,null,true,false,false),
                   ('member1','r1','u1',null,4,'회원1',false,'ko','en',true,false,null,true,false,false);
            """
        })
@Sql(
        executionPhase = Sql.ExecutionPhase.AFTER_TEST_METHOD,
        statements = {
            "DELETE FROM consent_history WHERE room_id='r1' AND action='ROOM_UPDATE'",
            "DELETE FROM participants WHERE room_id='r1'",
            "DELETE FROM rooms WHERE room_id='r1'",
            "DELETE FROM users WHERE user_id='u1'"
        })
class RoomConsentTests {
    @LocalServerPort int port;
    @Autowired RoomTokenService tokens;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcTemplate jdbc;
    @Autowired ConsentHistory history;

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
    @DisplayName("본인의 세 동의만 교체하고 필수 동의 거절 시 기존 값을 유지한다")
    void updatesOnlyCurrentParticipant() throws Exception {
        String token = tokens.issueTokens("r1", "p1").roomToken();
        String original =
                """
                {"ai_processing":true,"voice_sample":true,"transcript":true}
                """;
        String changed =
                """
                {"ai_processing":true,"voice_sample":false,"transcript":false}
                """;
        assertThat(put(tokens.issueTokens("r1", "p2").roomToken(), original).statusCode())
                .isEqualTo(200);
        assertThat(put(token, original).statusCode()).isEqualTo(200);
        var result = put(token, changed);
        assertThat(result.statusCode()).isEqualTo(200);
        assertThat(mapper.readTree(result.body())).isEqualTo(mapper.readTree(changed));
        var denied =
                put(token, changed.replace("\"ai_processing\":true", "\"ai_processing\":false"));
        assertThat(denied.statusCode()).isEqualTo(422);
        assertThat(denied.body()).contains("CONSENT_REQUIRED");
        for (String incomplete :
                new String[] {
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
        assertThat(
                        jdbc.queryForObject(
                                """
                                SELECT ai_processing_consent AND NOT transcript_consent AND NOT voice_sample_consent
                                    AND NOT voice_clone_on AND voice_sample_id IS NULL FROM participants WHERE participant_id='p1'
                                """,
                                Boolean.class))
                .isTrue();
        assertThat(
                        jdbc.queryForObject(
                                """
                                SELECT ai_processing_consent AND transcript_consent AND voice_sample_consent
                                  AND NOT voice_clone_on FROM participants WHERE participant_id='p2'
                                """,
                                Boolean.class))
                .isTrue();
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
    }

    @Test
    @DisplayName("샘플과 기록 모두 거절해도 동의 상태를 저장한다")
    void defaultVoice() throws Exception {
        var session = tokens.issueTokens("r1", "speaker");
        String body =
                """
                {"ai_processing":true,"voice_sample":false,"transcript":false}
                """;
        assertThat(put(session.roomToken(), body).statusCode()).isEqualTo(200);
        jdbc.update("UPDATE participants SET left_at=now() WHERE participant_id='speaker'");
        assertThat(put(session.roomToken(), body).statusCode()).isEqualTo(401);
        assertThat(
                        jdbc.queryForObject(
                                "SELECT count(*) FROM consent_history WHERE actor_id='speaker'",
                                Integer.class))
                .isOne();
        tokens.revoke("r1", "speaker");
        assertThat(put(session.roomToken(), body).statusCode()).isEqualTo(401);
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
    @DisplayName("실제 방 동의 이력은 게스트 24시간, 회원 30일 뒤 자동 정리한다")
    void purgesRoomHistoryByRetention() throws Exception {
        String body =
                """
                {"ai_processing":true,"voice_sample":false,"transcript":true}
                """;
        assertThat(put(tokens.issueTokens("r1", "p1").roomToken(), body).statusCode())
                .isEqualTo(200);
        assertThat(put(tokens.issueTokens("r1", "member1").roomToken(), body).statusCode())
                .isEqualTo(200);
        assertThat(
                        jdbc.queryForObject(
                                """
                                SELECT expires_at > recorded_at + interval '23 hours'
                                   AND expires_at <= recorded_at + interval '25 hours'
                                FROM consent_history WHERE actor_id='p1' AND action='ROOM_UPDATE'
                                """,
                                Boolean.class))
                .isTrue();
        assertThat(
                        jdbc.queryForObject(
                                """
                                SELECT expires_at > recorded_at + interval '29 days'
                                   AND expires_at <= recorded_at + interval '31 days'
                                FROM consent_history WHERE actor_id='member1' AND action='ROOM_UPDATE'
                                """,
                                Boolean.class))
                .isTrue();
        // 방이 삭제되어 참여자 행이 없어진 뒤에도 각 보관 기간이 지나면 자동 정리된다.
        jdbc.update("DELETE FROM participants WHERE room_id='r1'");
        jdbc.update(
                """
                UPDATE consent_history
                SET recorded_at = recorded_at - interval '25 hours',
                    expires_at = expires_at - interval '25 hours'
                WHERE room_id = 'r1' AND action = 'ROOM_UPDATE'
                """);
        history.purgeExpired();
        assertThat(
                        jdbc.queryForObject(
                                "SELECT count(*) FROM consent_history WHERE actor_id='p1' AND action='ROOM_UPDATE'",
                                Integer.class))
                .isZero();
        assertThat(
                        jdbc.queryForObject(
                                "SELECT count(*) FROM consent_history WHERE actor_id='member1' AND action='ROOM_UPDATE'",
                                Integer.class))
                .isOne();
        jdbc.update(
                """
                UPDATE consent_history
                SET expires_at = expires_at - interval '30 days'
                WHERE actor_id = 'member1' AND action = 'ROOM_UPDATE'
                """);
        history.purgeExpired();
        assertThat(
                        jdbc.queryForObject(
                                "SELECT count(*) FROM consent_history WHERE actor_id='member1' AND action='ROOM_UPDATE'",
                                Integer.class))
                .isZero();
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
