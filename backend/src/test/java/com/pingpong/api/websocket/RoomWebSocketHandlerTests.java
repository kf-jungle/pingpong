package com.pingpong.api.websocket;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.room.RoomParticipation;
import com.pingpong.api.room.RoomPresence;
import com.pingpong.api.room.RoomPresenceScanner;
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
import org.springframework.web.socket.PingMessage;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.json.JsonMapper;

class RoomWebSocketHandlerTests {
    private final RoomTokenService tokens = mock(RoomTokenService.class);
    private final RoomParticipation participation = mock(RoomParticipation.class);
    private final RoomSessionRegistry registry = new RoomSessionRegistry(tokens);
    private final WebSocketSession session = mock(WebSocketSession.class);
    private final RoomPresence presence = mock(RoomPresence.class);
    private final RoomPresenceScanner scanner = mock(RoomPresenceScanner.class);
    private final RoomWebSocketHandler handler =
            new RoomWebSocketHandler(
                    tokens,
                    participation,
                    registry,
                    JsonMapper.builder().build(),
                    Duration.ofSeconds(5),
                    presence,
                    scanner,
                    new ClientCommands(mock(), Duration.ofSeconds(1)),
                    mock());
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
        var me = new RoomParticipant("r_7", "p_1");
        when(tokens.find("token")).thenReturn(Optional.of(me));
        when(tokens.currentHash(me)).thenReturn(RoomTokenService.hash("token"));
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
                .sendMessage(any(TextMessage.class));

        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var authentication = executor.submit(() -> handler.handleTextMessage(session, auth));
            try {
                assertThat(sending.await(5, TimeUnit.SECONDS)).isTrue();
                var recipients = registry.sessionsForParticipant("r_7", "p_1");
                assertThat(recipients).containsExactly(session);
                var event =
                        executor.submit(() ->
                                registry.sendRegisteredText(recipients.getFirst(), "first-event"));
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
    @DisplayName("첫 참여 확인 뒤 퇴장이 확정되면 늦은 구독 등록을 거부한다")
    void rejectsLeaveBetweenParticipationCheckAndRegistration() throws IOException {
        var publisher = new RoomEventPublisher(registry, JsonMapper.builder().build());
        when(participation.isActive("r_7", "p_1"))
                .thenAnswer(invocation -> {
                    // 첫 조회의 결과가 반환되기 전에 다른 탭의 퇴장 알림과 정리가 끝난 상황이다.
                    publisher.publishParticipantLeft("r_7", "p_1", 0, ParticipantLeaveReason.LEFT);
                    return true;
                })
                .thenAnswer(invocation -> {
                    // 등록 후 재검증해야 이 사이의 퇴장도 놓치지 않는다.
                    assertThat(registry.sessionsForParticipant("r_7", "p_1"))
                            .containsExactly(session);
                    return false;
                });
        var messages = new ConcurrentLinkedQueue<String>();
        doAnswer(
                        invocation -> {
                            messages.add(invocation.getArgument(0, TextMessage.class).getPayload());
                            return null;
                        })
                .when(session)
                .sendMessage(any());

        handler.handleTextMessage(session, auth);

        // 인증 중 발행자가 이미 가져간 세션도, 등록 해제된 뒤에는 이벤트를 받지 않는다.
        assertThat(registry.sendRegisteredText(session, "late-event")).isFalse();
        assertThat(messages).hasSize(1);
        assertThat(messages.remove()).contains("auth.error", "ROOM_TOKEN_INVALID");
        verify(session).close(RoomWebSocketHandler.CLOSE_UNAUTHORIZED);
        assertThat(registry.sessionsInRoom("r_7")).isEmpty();
        assertThat(registry.sessionsForParticipant("r_7", "p_1")).isEmpty();
    }

    @Test
    @DisplayName("등록 후 참여 재확인에 실패해도 구독을 남기지 않는다")
    void unregistersWhenParticipationRecheckFails() throws IOException {
        when(participation.isActive("r_7", "p_1"))
                .thenReturn(true)
                .thenThrow(new IllegalStateException("DB unavailable"));
        var messages = new ConcurrentLinkedQueue<String>();
        doAnswer(
                        invocation -> {
                            messages.add(invocation.getArgument(0, TextMessage.class).getPayload());
                            return null;
                        })
                .when(session)
                .sendMessage(any());

        handler.handleTextMessage(session, auth);

        assertThat(messages).hasSize(1);
        assertThat(messages.remove()).contains("auth.error", "INTERNAL_ERROR");
        verify(session).close(CloseStatus.SERVER_ERROR);
        assertThat(registry.sessionsInRoom("r_7")).isEmpty();
    }

    @Test
    @DisplayName("다른 화면에서 방 토큰이 교체되면 이전 소켓에 후속 이벤트를 보내지 않는다")
    void rejectsEventAfterTokenReplacement() throws IOException {
        handler.handleTextMessage(session, auth);
        var me = new RoomParticipant("r_7", "p_1");
        when(tokens.currentHash(me)).thenReturn(RoomTokenService.hash("replacement"));
        assertThat(registry.sendRegisteredText(session, "late-event")).isFalse();
        verify(session).sendMessage(any(TextMessage.class));
        verify(session).close(RoomWebSocketHandler.CLOSE_UNAUTHORIZED);
        assertThat(registry.sessionsInRoom("r_7")).isEmpty();
    }

    @Test
    @DisplayName("인증 전과 연결 종료 후에는 ping을 보내지 않는다")
    void pingsOnlyRegisteredSessions() throws IOException {
        registry.pingRegisteredSessions();
        verify(session, never()).sendMessage(any());

        handler.handleTextMessage(session, auth);
        registry.pingRegisteredSessions();
        handler.afterConnectionClosed(session, CloseStatus.NORMAL);
        registry.pingRegisteredSessions();

        verify(session, times(2)).sendMessage(any(PingMessage.class));
        verify(scanner, never()).onDisconnected(any());
    }

    @Test
    @DisplayName("마지막 인증 소켓 종료만 한 번 통지한다")
    void notifiesOnceOnLastSocketClose() throws IOException {
        var me = new RoomParticipant("r_7", "p_1");
        when(presence.closed(me, RoomTokenService.hash("token"), "s_1")).thenReturn(true);
        handler.handleTextMessage(session, auth);
        handler.afterConnectionClosed(session, CloseStatus.NORMAL);
        handler.afterConnectionClosed(session, CloseStatus.NORMAL);
        verify(scanner).onDisconnected(me);
    }

    @Test
    @DisplayName("ping 전송에 실패하면 해당 연결만 정리하고 다른 탭에는 계속 보낸다")
    void cleansUpOnlyFailedPingSession() throws IOException {
        handler.handleTextMessage(session, auth);
        doThrow(new IOException()).when(session).sendMessage(any(PingMessage.class));
        var other = mock(WebSocketSession.class);
        when(other.getId()).thenReturn("s_2");
        when(other.isOpen()).thenReturn(true);
        registry.register(new RoomParticipant("r_7", "p_1"), other);

        registry.pingRegisteredSessions();

        verify(session).close(CloseStatus.SESSION_NOT_RELIABLE);
        verify(other).sendMessage(any(PingMessage.class));
        assertThat(registry.sessionsInRoom("r_7")).containsExactly(other);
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
