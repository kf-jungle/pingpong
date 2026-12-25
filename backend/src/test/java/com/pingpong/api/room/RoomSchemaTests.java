package com.pingpong.api.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.SQLException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.jdbc.Sql;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Sql(
        statements = {
            "INSERT INTO users (user_id, nickname, tag) VALUES ('u_2', 'Player2', '0427')",
            "INSERT INTO rooms (room_id, name, game, capacity, visibility) VALUES ('r_7', '테스트 방', 'pubg', 4, 'private')"
        })
@Sql(
        executionPhase = Sql.ExecutionPhase.AFTER_TEST_METHOD,
        statements = {
            "DELETE FROM participants WHERE room_id = 'r_7'",
            "DELETE FROM rooms WHERE room_id = 'r_7'",
            "DELETE FROM users WHERE user_id IN ('u_2', 'u_3', 'u_4', 'u_5')"
        })
class RoomSchemaTests {
    @Autowired JdbcTemplate db;
    @Autowired RoomParticipation participation;
    @Autowired RoomTokenService tokens;
    @Autowired JsonMapper json;
    @LocalServerPort int port;

    private void join(String id, String user, String guest, int number, boolean host) {
        db.update(
                """
                INSERT INTO participants (participant_id, room_id, user_id, guest_id, number,
                    nickname, is_host, speak_lang, listen_lang, interpretation_on, voice_clone_on,
                    transcript_consent, ai_processing_consent, voice_sample_consent)
                VALUES (?, 'r_7', ?, ?, ?, ?, ?, 'ko', 'ko', true, false, false, true, true)
                """,
                id,
                user,
                guest,
                number,
                "참여자" + number,
                host);
    }

    @Test
    @DisplayName("회원 닉네임과 태그가 모두 같을 때만 중복으로 거절한다")
    void enforcesUniqueNicknameAndTagPair() {
        var insert = "INSERT INTO users (user_id, nickname, tag) VALUES (?, ?, ?)";
        assertThat(db.update(insert, "u_3", "Player2", "0428")).isOne();
        assertThat(db.update(insert, "u_4", "Player3", "0427")).isOne();
        assertThatThrownBy(() -> db.update(insert, "u_5", "Player2", "0427"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .rootCause()
                .isInstanceOfSatisfying(
                        SQLException.class, ex -> assertThat(ex.getSQLState()).isEqualTo("23505"));
    }

    @Test
    @DisplayName("게스트 방장과 회원이 함께 입장하고 퇴장한 게스트의 번호만 재사용한다")
    void separatesGuestAndMember() {
        join("p_1", null, "g_1", 1, true);
        join("p_2", "u_2", null, 2, false);
        assertThat(
                        db.queryForObject(
                                """
                                SELECT tag FROM participants JOIN users USING (user_id) WHERE participant_id = 'p_2'
                                """,
                                String.class))
                .isEqualTo("0427");
        assertThat(participation.isActive("r_7", "p_1")).isTrue();
        assertThat(participation.isActive("r_8", "p_1")).isFalse();
        assertThat(participation.isActive("r_7", "unknown")).isFalse();
        leave();
        join("p_3", null, "g_1", 1, true);
        assertThat(participation.isActive("r_7", "p_1")).isFalse();
        assertThat(participation.isActive("r_7", "p_2")).isTrue();
        assertThat(participation.isActive("r_7", "p_3")).isTrue();
    }

    @ParameterizedTest
    @DisplayName("식별자 누락·중복, 없는 회원, 활성 번호·계정·게스트·방장 중복을 거부한다")
    @CsvSource({
        ",,3,false,23514",
        "u_2,g_2,3,false,23514",
        "u_missing,,3,false,23503",
        ",g_2,1,false,23505",
        "u_2,,3,false,23505",
        ",g_1,3,false,23505",
        ",g_2,3,true,23505"
    })
    void rejectsInvalidParticipant(
            String user, String guest, int number, boolean host, String sqlState) {
        join("p_1", null, "g_1", 1, true);
        join("p_2", "u_2", null, 2, false);
        assertThatThrownBy(() -> join("p_3", user, guest, number, host))
                .isInstanceOf(DataIntegrityViolationException.class)
                .rootCause()
                .isInstanceOfSatisfying(
                        SQLException.class, ex -> assertThat(ex.getSQLState()).isEqualTo(sqlState));
    }

    @Test
    @DisplayName("저장 후 발급한 토큰은 같은 방에서만 재발급에 쓸 수 있고 퇴장 확정 후에는 거부된다")
    void checksEntryAgainstRoomTokenService() throws Exception {
        join("p_1", null, "g_1", 1, true);
        assertThat(participation.isActive("r_7", "p_1")).isTrue();
        try {
            var first = tokens.issueTokens("r_7", "p_1");
            var current = tokens.issueTokens("r_7", "p_1");
            assertThat(tokens.find(first.roomToken())).isEmpty();
            assertThat(tokens.find(current.roomToken()))
                    .contains(new RoomParticipant("r_7", "p_1"));
            assertThat(current.livekitToken().isBlank()).isFalse();
            var success = reissue("r_7", current.roomToken());
            assertThat(success.statusCode()).isEqualTo(200);
            assertThat(json.readTree(success.body()).required("livekit_token").asString().isBlank())
                    .isFalse();
            assertThat(reissue("r_8", current.roomToken()).statusCode()).isEqualTo(403);

            leave();
            tokens.revoke("r_7", "p_1");
            assertThat(participation.isActive("r_7", "p_1")).isFalse();
            assertThat(tokens.find(current.roomToken())).isEmpty();
            var rejected = reissue("r_7", current.roomToken());
            assertThat(rejected.statusCode()).isEqualTo(401);
            assertThat(json.readTree(rejected.body()).required("code").asString())
                    .isEqualTo("ROOM_TOKEN_INVALID");
        } finally {
            tokens.revoke("r_7", "p_1");
        }
    }

    private void leave() {
        assertThat(
                        db.update(
                                """
                                UPDATE participants SET left_at = CURRENT_TIMESTAMP
                                WHERE room_id = 'r_7' AND participant_id = 'p_1' AND left_at IS NULL
                                """))
                .isEqualTo(1);
    }

    private HttpResponse<String> reissue(String roomId, String token) throws Exception {
        var uri =
                URI.create(
                        "http://localhost:" + port + "/api/v1/rooms/" + roomId + "/livekit-token");
        var request =
                HttpRequest.newBuilder(uri)
                        .header("Authorization", "Bearer " + token)
                        .POST(HttpRequest.BodyPublishers.noBody())
                        .build();
        try (var client = HttpClient.newHttpClient()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }
}
