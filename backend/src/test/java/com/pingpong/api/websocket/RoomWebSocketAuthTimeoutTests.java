package com.pingpong.api.websocket;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = "pingpong.websocket.auth-timeout=200ms")
class RoomWebSocketAuthTimeoutTests {

    @Autowired JsonMapper json;
    @LocalServerPort int port;

    @Test
    @DisplayName("제한 시간 안에 인증 첫 메시지를 보내지 않으면 ROOM_TOKEN_INVALID와 4408로 종료한다")
    void closesConnectionWhenAuthTimesOut() throws Exception {
        var client = new RoomWebSocketTests.TestWsClient(json);
        var ws =
                HttpClient.newHttpClient()
                        .newWebSocketBuilder()
                        .connectTimeout(Duration.ofSeconds(5))
                        .buildAsync(URI.create("ws://localhost:" + port + "/ws/rooms/r_7"), client)
                        .join();
        client.attach(ws);

        var error = client.awaitJson();
        assertThat(error.path("type").stringValue()).isEqualTo("auth.error");
        assertThat(error.path("data").path("code").stringValue()).isEqualTo("ROOM_TOKEN_INVALID");
        assertThat(client.awaitCloseCode()).isEqualTo(4408);
    }
}
