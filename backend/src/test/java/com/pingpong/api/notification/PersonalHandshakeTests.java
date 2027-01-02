package com.pingpong.api.notification;

import static org.assertj.core.api.Assertions.*;

import com.pingpong.api.TestcontainersConfiguration;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.*;
import org.springframework.test.context.transaction.AfterTransaction;
import org.springframework.test.context.transaction.BeforeTransaction;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfiguration.class)
class PersonalHandshakeTests {
    @LocalServerPort int port;
    @Autowired SessionRepository<?> sessions;

    private <S extends Session> String login(SessionRepository<S> repo) {
        S session = repo.createSession();
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(
                        UsernamePasswordAuthenticationToken.authenticated(
                                "u_test", null, List.of(new SimpleGrantedAuthority("ROLE_USER")))));
        repo.save(session);
        return session.getId();
    }

    @Autowired org.springframework.jdbc.core.simple.JdbcClient db;
    @Autowired PersonalSocket publisher;

    // 소켓 연결은 테스트 트랜잭션 밖의 HTTP 요청에서 회원 로그인을 검사한다.
    @BeforeTransaction
    void createMember() {
        db.sql("INSERT INTO users(user_id,nickname,tag) VALUES ('u_test','테스트','0001')").update();
    }

    @AfterTransaction
    void removeMember() {
        db.sql("DELETE FROM users WHERE user_id = 'u_test'").update();
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    void acceptsOnlySignedInOrigin() throws Exception {
        String id = login(sessions);
        String cookie =
                "SESSION="
                        + Base64.getEncoder().encodeToString(id.getBytes(StandardCharsets.UTF_8));
        URI uri = URI.create("ws://127.0.0.1:" + port + "/ws/me");
        var http = HttpClient.newHttpClient();
        try {
            var listener = new WebSocket.Listener() {};
            assertThatThrownBy(() -> http.newWebSocketBuilder().buildAsync(uri, listener).join())
                    .hasCauseInstanceOf(WebSocketHandshakeException.class);
            assertThatThrownBy(() ->
                            http.newWebSocketBuilder()
                                    .header("Cookie", cookie)
                                    .header("Origin", "https://other.example")
                                    .buildAsync(uri, listener)
                                    .join())
                    .hasCauseInstanceOf(WebSocketHandshakeException.class);
            var pong = new CompletableFuture<Boolean>();
            var closed = new CompletableFuture<Integer>();
            var received = new LinkedBlockingQueue<String>();
            var socket =
                    http.newWebSocketBuilder()
                            .header("Cookie", cookie)
                            .header("Origin", "https://ping-pong.tech")
                            .buildAsync(
                                    uri,
                                    new WebSocket.Listener() {
                                        @Override
                                        public CompletionStage<?> onText(
                                                WebSocket ws, CharSequence text, boolean last) {
                                            // 접속하면 활동 상태도 같은 소켓으로 온다. 여기서는 메시지만 본다.
                                            if (!text.toString().contains("presence.updated"))
                                                received.add(text.toString());
                                            ws.request(1);
                                            return null;
                                        }

                                        @Override
                                        public CompletionStage<?> onClose(
                                                WebSocket ws, int code, String reason) {
                                            closed.complete(code);
                                            return null;
                                        }

                                        @Override
                                        public CompletionStage<?> onPong(
                                                WebSocket ws, java.nio.ByteBuffer data) {
                                            ws.request(1);
                                            pong.complete(true);
                                            return null;
                                        }
                                    })
                            .get(5, TimeUnit.SECONDS);
            socket.sendPing(java.nio.ByteBuffer.wrap(new byte[] {1})).join();
            assertThat(pong.get(5, TimeUnit.SECONDS)).isTrue();
            db.sql(
                            "INSERT INTO servers(server_id,name,owner_user_id) VALUES ('s_test','연습','u_test')")
                    .update();
            db.sql("INSERT INTO server_members(server_id,user_id) VALUES ('s_test','u_test')")
                    .update();
            db.sql(
                            "INSERT INTO channels(channel_id,server_id,name,type) VALUES ('c_test','s_test','공지','text')")
                    .update();
            var msg =
                    new com.pingpong.api.chat.MessageResponse(
                            "m_test",
                            "c_test",
                            new com.pingpong.api.chat.MessageAuthor("another", "작성자"),
                            "<@u_test>",
                            com.pingpong.api.common.Lang.KO,
                            null,
                            null,
                            List.of(),
                            List.of(),
                            false,
                            null,
                            java.time.Instant.now(),
                            "1",
                            null,
                            null,
                            null,
                            0,
                            null,
                            0,
                            false,
                            false,
                            false,
                            false,
                            null);
            publisher.deliver("u_test", msg, "0002");
            assertThat(received.poll(3, TimeUnit.SECONDS))
                    .contains("message.created", "message_id", "channel_id", "user_id");
            assertThat(received.poll(3, TimeUnit.SECONDS)).contains("mention.created", "from_user");
            // 다른 기기에서 비밀번호를 재설정하면 Redis 세션이 남아도 전달을 중단한다.
            db.sql("UPDATE users SET login_version = login_version + 1 WHERE user_id = 'u_test'")
                    .update();
            publisher.deliver("u_test", msg, "0002");
            assertThat(closed.get(3, TimeUnit.SECONDS)).isEqualTo(1008);
            assertThat(received).isEmpty();
            socket.abort();
        } finally {
            http.shutdownNow();
            sessions.deleteById(id);
        }
    }
}
