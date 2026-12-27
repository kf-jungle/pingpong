package com.pingpong.api.auth;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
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
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class GuestSessionTests {
    @LocalServerPort int port;
    @Autowired SessionRepository<? extends Session> sessions;
    private final HttpClient client = HttpClient.newHttpClient();

    @Test
    @DisplayName("첫 요청에 게스트 세션을 발급하고 같은 쿠키로 다시 요청하면 같은 게스트를 유지한다")
    void keepsGuestSession() throws Exception {
        var first = requestSession(null);
        assertThat(first.statusCode()).isEqualTo(204);
        String cookie = first.headers().firstValue("set-cookie").orElseThrow().split(";")[0];
        assertThat(cookie).startsWith("SESSION=");
        String guestId = guestId(cookie);
        assertThat(guestId).startsWith("g_");

        var second = requestSession(cookie);
        assertThat(second.statusCode()).isEqualTo(204);
        assertThat(second.headers().allValues("set-cookie")).isEmpty();
        // 새 쿠키가 없어도 세션 안의 게스트 ID가 바뀌면 다른 사람이 된다.
        assertThat(guestId(cookie)).isEqualTo(guestId);
    }

    private HttpResponse<Void> requestSession(String cookie) throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create("http://localhost:" + port + "/api/v1/guest-sessions"))
                        .POST(HttpRequest.BodyPublishers.noBody());
        if (cookie != null) {
            request.header("Cookie", cookie);
        }
        return client.send(request.build(), HttpResponse.BodyHandlers.discarding());
    }

    // 쿠키 값은 세션 ID를 Base64로 바꾼 것이다.
    private String guestId(String cookie) {
        var encoded = cookie.substring("SESSION=".length());
        var sessionId = new String(Base64.getDecoder().decode(encoded));
        return sessions.findById(sessionId).getAttribute("guest_id");
    }
}
