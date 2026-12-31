package com.pingpong.api.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;

import com.pingpong.api.TestcontainersConfiguration;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "mail.from=",
            "livekit.url=http://127.0.0.1:1",
            "pingpong.room.presence-interval=1h"
        })
class MemberRoomsTests {
    @LocalServerPort int port;
    @Autowired JsonMapper json;
    @Autowired JdbcTemplate db;
    @Autowired SessionRepository<? extends Session> sessions;
    @MockitoSpyBean RoomRepository rooms;

    private final HttpClient client = HttpClient.newHttpClient();

    @AfterEach
    void closeClient() {
        client.close();
    }

    @Test
    @DisplayName("비밀번호를 바꾸며 참여를 두 번 조회하는 사이 같은 브라우저의 다른 탭이 입장해도 방에 남는다")
    void keepsEntryBetweenTheTwoReads() throws Exception {
        var userId = member();
        // 같은 브라우저의 탭은 쿠키를 함께 쓴다.
        var cookie = login(sessions, userId);
        var join = "/invites/" + inviteCode() + "/join";
        var entry = request("POST", join, example("invite-join"), cookie);

        // 이 기기의 참여를 조회한 직후, 회원의 전체 참여를 조회하기 전에 다른 탭의 입장을 끝까지 저장한다.
        var entered = new CompletableFuture<Integer>();
        var first = new AtomicBoolean(true);
        doAnswer(
                        call -> {
                            var found = call.callRealMethod();
                            if (first.getAndSet(false)) {
                                entered.complete(
                                        client.sendAsync(
                                                        entry,
                                                        HttpResponse.BodyHandlers.discarding())
                                                .get(15, TimeUnit.SECONDS)
                                                .statusCode());
                            }
                            return found;
                        })
                .when(rooms)
                .activeInSession(any());

        var change = "{\"new_password\":\"correct horse 42\"}";
        assertThat(send("PUT", "/me/password", change, cookie).statusCode()).isEqualTo(204);
        assertThat(entered).isCompletedWithValue(201);

        assertThat(
                        db.queryForObject(
                                "SELECT count(*) FROM participants WHERE user_id = ? AND left_at IS NULL",
                                Integer.class,
                                userId))
                .isOne();
        assertThat(send("GET", "/me", null, cookie).statusCode()).isEqualTo(200);
    }

    private String member() {
        var userId = "u_" + UUID.randomUUID();
        db.update(
                """
                INSERT INTO users (user_id, nickname, tag, email, ai_processing_consent)
                VALUES (?, '플레이어', '0034', ?, true)
                """,
                userId,
                userId + "@example.com");
        return userId;
    }

    /** 로그인한 세션을 저장하고 브라우저가 보낼 쿠키를 돌려준다. */
    private <S extends Session> String login(SessionRepository<S> store, String userId)
            throws Exception {
        var session = store.createSession();
        var member =
                UsernamePasswordAuthenticationToken.authenticated(
                        userId, null, List.of(new SimpleGrantedAuthority("ROLE_USER")));
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(member));
        store.save(session);
        var cookie = "SESSION=" + Base64.getEncoder().encodeToString(session.getId().getBytes());
        // 서버는 회원의 첫 요청에서 세션 ID 를 바꾼다. 브라우저처럼 새 쿠키를 이어 쓴다.
        var renewed = send("GET", "/me", null, cookie);
        assertThat(renewed.statusCode()).isEqualTo(200);
        return renewed.headers().firstValue("set-cookie").orElseThrow().split(";")[0];
    }

    /** 다른 사람이 만든 방의 초대 코드. */
    private String inviteCode() throws Exception {
        var room = send("POST", "/rooms", example("create"), null);
        assertThat(room.statusCode()).isEqualTo(201);
        var link = json.readTree(room.body()).required("invite_url").asString();
        return link.substring(link.lastIndexOf('/') + 1);
    }

    private static String example(String name) throws Exception {
        return Files.readString(Path.of("../contracts/room/" + name + ".request.json"));
    }

    private HttpRequest request(String method, String path, String body, String cookie) {
        var request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1" + path))
                        .timeout(Duration.ofSeconds(20))
                        .header("Content-Type", "application/json")
                        .method(
                                method,
                                body == null
                                        ? HttpRequest.BodyPublishers.noBody()
                                        : HttpRequest.BodyPublishers.ofString(body));
        if (cookie != null) request.header("Cookie", cookie);
        return request.build();
    }

    private HttpResponse<String> send(String method, String path, String body, String cookie)
            throws Exception {
        return client.send(
                request(method, path, body, cookie), HttpResponse.BodyHandlers.ofString());
    }
}
