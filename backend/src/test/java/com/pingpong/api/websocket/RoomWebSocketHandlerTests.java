package com.pingpong.api.websocket;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.room.RoomParticipation;
import java.io.IOException;
import java.net.URI;
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.json.JsonMapper;

class RoomWebSocketHandlerTests {
    private final RoomTokenService tokens = mock(RoomTokenService.class);
    private final RoomParticipation participation = mock(RoomParticipation.class);
    private final RoomSessionRegistry registry = new RoomSessionRegistry();
    private final WebSocketSession session = mock(WebSocketSession.class);
    private final RoomWebSocketHandler handler =
            new RoomWebSocketHandler(
                    tokens,
                    participation,
                    registry,
                    JsonMapper.builder().build(),
                    Duration.ofSeconds(5));
    private final TextMessage auth =
            new TextMessage(
                    """
                    {"type":"auth","data":{"room_token":"token"}}
                    """);

    @BeforeEach
    void setUp() {
        when(session.getAttributes()).thenReturn(new ConcurrentHashMap<>());
        when(session.getId()).thenReturn("s_1");
        when(session.getUri()).thenReturn(URI.create("ws://localhost/ws/rooms/r_7"));
        when(session.isOpen()).thenReturn(true);
        when(tokens.find("token")).thenReturn(Optional.of(new RoomParticipant("r_7", "p_1")));
        when(participation.isActive("r_7", "p_1")).thenReturn(true);
        handler.afterConnectionEstablished(session);
    }

    @AfterEach
    void shutDown() {
        handler.shutdown();
    }

    @Test
    @DisplayName("auth.ok 전송이 반환되기 전에 발행된 첫 방 이벤트도 인증 응답 뒤에 도착한다")
    void deliversFirstEventAfterAuthOk() throws Exception {
        var sending = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var messages = new ConcurrentLinkedQueue<String>();
        doAnswer(
                        invocation -> {
                            String payload =
                                    invocation.getArgument(0, TextMessage.class).getPayload();
                            if (payload.contains("auth.ok")) {
                                sending.countDown();
                                assertThat(release.await(5, TimeUnit.SECONDS)).isTrue();
                            }
                            messages.add(payload);
                            return null;
                        })
                .when(session)
                .sendMessage(any());

        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var authentication = executor.submit(() -> handler.handleTextMessage(session, auth));
            try {
                assertThat(sending.await(5, TimeUnit.SECONDS)).isTrue();
                var recipients = registry.sessionsForParticipant("r_7", "p_1");
                assertThat(recipients).containsExactly(session);
                var event =
                        executor.submit(
                                () -> registry.sendText(recipients.getFirst(), "first-event"));
                release.countDown();
                assertThat(event.get(5, TimeUnit.SECONDS)).isTrue();
            } finally {
                release.countDown();
            }
            authentication.get(5, TimeUnit.SECONDS);
        }
        assertThat(messages).hasSize(2);
        assertThat(messages.remove()).contains("auth.ok");
        assertThat(messages.remove()).isEqualTo("first-event");
    }

    @Test
    @DisplayName("참여 확인 중 종료 처리가 끝난 세션은 늦게 인증돼도 다시 등록하지 않는다")
    void ignoresAuthAfterCleanup() throws IOException {
        when(participation.isActive("r_7", "p_1"))
                .thenAnswer(invocation -> {
                    handler.afterConnectionClosed(session, CloseStatus.NORMAL);
                    return true;
                });
        handler.handleTextMessage(session, auth);
        verify(session, never()).sendMessage(any());
        assertThat(registry.sessionsInRoom("r_7")).isEmpty();
    }

    @Test
    @DisplayName("auth.ok 전송에 실패하면 방과 참여자 목록에서 세션을 정리한다")
    void unregistersOnAuthSendFailure() throws IOException {
        doThrow(new IOException()).when(session).sendMessage(any());
        handler.handleTextMessage(session, auth);
        assertThat(registry.sessionsInRoom("r_7")).isEmpty();
        assertThat(registry.sessionsForParticipant("r_7", "p_1")).isEmpty();
        verify(session).close(CloseStatus.SESSION_NOT_RELIABLE);
    }
}
