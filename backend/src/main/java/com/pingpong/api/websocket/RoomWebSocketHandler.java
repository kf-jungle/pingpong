package com.pingpong.api.websocket;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomParticipation;
import com.pingpong.api.room.RoomPresence;
import com.pingpong.api.room.RoomPresenceScanner;
import jakarta.annotation.PreDestroy;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.PongMessage;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.util.UriTemplate;
import org.springframework.web.util.UriUtils;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code /ws/rooms/{room_id}} 연결의 첫 메시지 인증과 생명주기를 처리한다.
 *
 * <p>브라우저 WebSocket은 핸드셰이크에 Authorization 헤더를 붙일 수 없으므로, 연결 직후 제한 시간 안에 {@code auth} 메시지로 {@code
 * room_token}을 받아 검증한다. 인증이 끝나기 전에는 어떤 방 이벤트도 전송하지 않는다.
 */
@Component
public class RoomWebSocketHandler extends TextWebSocketHandler {

    public static final CloseStatus CLOSE_BAD_REQUEST =
            new CloseStatus(4400, ErrorCode.INVALID_REQUEST.name());
    public static final CloseStatus CLOSE_UNAUTHORIZED =
            new CloseStatus(4401, ErrorCode.ROOM_TOKEN_INVALID.name());
    public static final CloseStatus CLOSE_FORBIDDEN =
            new CloseStatus(4403, ErrorCode.FORBIDDEN.name());
    public static final CloseStatus CLOSE_AUTH_TIMEOUT =
            new CloseStatus(4408, ErrorCode.ROOM_TOKEN_INVALID.name());

    private static final Logger log = LoggerFactory.getLogger(RoomWebSocketHandler.class);
    private static final UriTemplate ROOM_PATH = new UriTemplate("/ws/rooms/{room_id}");
    private static final String ATTR_ROOM_ID = "roomId";
    private static final String ATTR_AUTHENTICATED = "authenticated";

    private final RoomTokenService roomTokenService;
    private final RoomParticipation roomParticipation;
    private final RoomSessionRegistry registry;
    private final JsonMapper json;
    private final RoomPresence presence;
    private final RoomPresenceScanner scanner;
    private final ClientCommands commands;
    private final ApplicationEventPublisher events;
    private final Duration authTimeout;
    private final ScheduledExecutorService scheduler;
    private final ConcurrentHashMap<String, ScheduledFuture<?>> authTimers =
            new ConcurrentHashMap<>();

    public RoomWebSocketHandler(
            RoomTokenService roomTokenService,
            RoomParticipation roomParticipation,
            RoomSessionRegistry registry,
            JsonMapper json,
            @Value("${pingpong.websocket.auth-timeout:5s}") Duration authTimeout,
            RoomPresence presence,
            RoomPresenceScanner scanner,
            ClientCommands commands,
            ApplicationEventPublisher events) {
        this.events = events;
        this.commands = commands;
        this.scanner = scanner;
        this.presence = presence;
        this.roomTokenService = roomTokenService;
        this.roomParticipation = roomParticipation;
        this.registry = registry;
        this.json = json;
        this.authTimeout = authTimeout;
        this.scheduler =
                Executors.newSingleThreadScheduledExecutor(runnable -> {
                    var thread = new Thread(runnable, "room-ws-auth-timeout");
                    thread.setDaemon(true);
                    return thread;
                });
    }

    @PreDestroy
    void shutdown() {
        scheduler.shutdownNow();
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        var roomId = extractRoomId(session);
        if (roomId == null) {
            reject(session, ErrorCode.INVALID_REQUEST, CLOSE_BAD_REQUEST);
            return;
        }
        synchronized (session) {
            session.getAttributes().put(ATTR_ROOM_ID, roomId);
            session.getAttributes().put(ATTR_AUTHENTICATED, Boolean.FALSE);
            var timer =
                    scheduler.schedule(
                            () -> handleAuthTimeout(session),
                            authTimeout.toMillis(),
                            TimeUnit.MILLISECONDS);
            authTimers.put(session.getId(), timer);
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        if (isAuthenticated(session)) {
            handleAuthenticatedMessage(session, message.getPayload());
            return;
        }
        handleAuthMessage(session, message.getPayload());
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.warn(
                "방 WebSocket 전송 오류가 발생했습니다: sessionId={} error={}",
                session.getId(),
                exception.getClass().getSimpleName());
        cleanup(session);
        registry.closeQuietly(session, CloseStatus.SERVER_ERROR);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        cleanup(session);
    }

    private void handleAuthMessage(WebSocketSession session, String payload) {
        JsonNode root;
        try {
            root = json.readTree(payload);
        } catch (JacksonException ex) {
            reject(session, ErrorCode.INVALID_REQUEST, CLOSE_BAD_REQUEST);
            return;
        }
        var type = textField(root, "type");
        var token = textField(root.path("data"), "room_token");
        if (!"auth".equals(type) || token == null || token.isBlank()) {
            reject(session, ErrorCode.INVALID_REQUEST, CLOSE_BAD_REQUEST);
            return;
        }

        var pathRoomId = (String) session.getAttributes().get(ATTR_ROOM_ID);
        if (pathRoomId == null) {
            reject(session, ErrorCode.INVALID_REQUEST, CLOSE_BAD_REQUEST);
            return;
        }

        try {
            var found = roomTokenService.find(token);
            if (found.isEmpty()) {
                reject(session, ErrorCode.ROOM_TOKEN_INVALID, CLOSE_UNAUTHORIZED);
                return;
            }
            var participant = found.get();
            // 다른 방의 토큰으로 현재 방 이벤트를 구독할 수 없다.
            if (!participant.roomId().equals(pathRoomId)) {
                reject(session, ErrorCode.FORBIDDEN, CLOSE_FORBIDDEN);
                return;
            }
            // DB에서 이미 퇴장이 확정되었거나 미참여자면 토큰 회수 누락과 무관하게 차단한다.
            if (!roomParticipation.isActive(pathRoomId, participant.participantId())) {
                reject(session, ErrorCode.ROOM_TOKEN_INVALID, CLOSE_UNAUTHORIZED);
                return;
            }

            var ok =
                    json.writeValueAsString(
                            new WsMessage<>(
                                    "auth.ok",
                                    new WsAuthOkData(
                                            participant.roomId(), participant.participantId())));
            synchronized (session) {
                if (!session.isOpen() || isAuthenticated(session)) {
                    return;
                }
                // 조회 중 시간 초과나 연결 종료가 먼저 처리된 세션은 다시 등록하지 않는다.
                if (!cancelAuthTimer(session)) {
                    return;
                }
                // 응답 직후 발행되는 이벤트를 놓치지 않도록 먼저 등록한다.
                // 방 이벤트도 같은 세션 잠금에서 전송하므로 auth.ok보다 앞서지 않는다.
                session.getAttributes()
                        .put(RoomSessionRegistry.AUTH_HASH, RoomTokenService.hash(token));
                registry.register(participant, session);
                try {
                    // 첫 참여 조회 후 퇴장 이벤트가 발행됐을 수 있다. 등록한 뒤 같은 세션 잠금에서
                    // 다시 확인하면, 이전 퇴장은 거절되고 이후 퇴장은 등록된 세션을 종료할 수 있다.
                    if (!roomParticipation.isActive(pathRoomId, participant.participantId())
                            || roomTokenService.find(token).filter(participant::equals).isEmpty()) {
                        reject(session, ErrorCode.ROOM_TOKEN_INVALID, CLOSE_UNAUTHORIZED);
                        return;
                    }
                    if (!registry.sendText(session, ok)) {
                        return;
                    }
                    session.getAttributes().put(ATTR_AUTHENTICATED, Boolean.TRUE);
                    registry.ping(session);
                } catch (RuntimeException ex) {
                    // 바깥의 오류 응답 처리 전 잠금이 풀려도 미인증 세션에는 이벤트를 보내지 않는다.
                    registry.unregister(session);
                    throw ex;
                }
            }
        } catch (RuntimeException ex) {
            log.error(
                    "방 WebSocket 인증 확인 중 오류가 발생했습니다: sessionId={} error={}",
                    session.getId(),
                    ex.getClass().getSimpleName());
            reject(session, ErrorCode.INTERNAL_ERROR, CloseStatus.SERVER_ERROR);
        }
    }

    @Override
    protected void handlePongMessage(WebSocketSession session, PongMessage message) {
        if (!isAuthenticated(session)) return;
        var me = registry.answer(session, message.getPayload());
        if (me == null) return;
        try {
            var hash = (String) session.getAttributes().get(RoomSessionRegistry.AUTH_HASH);
            presence.pong(me, hash, session.getId());
            if (!session.isOpen()) markClosed(session, me);
        } catch (RuntimeException ex) {
            // DB·Redis 장애로 연결을 끊지 않고 다음 응답에서 다시 확인한다.
            log.warn("방 화면 응답 기록 실패: {}", ex.getClass().getSimpleName());
        }
    }

    private void handleAuthenticatedMessage(WebSocketSession session, String payload) {
        try {
            var root = json.readTree(payload);
            var me = registry.owner(session);
            var data = root.path("data");
            if (me == null || !data.isObject()) return;
            switch (textField(root, "type")) {
                case "client.command_result" ->
                        commands.complete(me, json.treeToValue(data, ClientCommands.Result.class));
                case "agent.confirm" -> {
                    var commandId = textField(data, "command_id");
                    var answer = textField(data, "answer");
                    if (commandId != null && ("yes".equals(answer) || "no".equals(answer))) {
                        events.publishEvent(new AgentConfirm(me, commandId, "yes".equals(answer)));
                    }
                }
                case null, default -> {}
            }
        } catch (JacksonException ex) {
            log.warn("인증된 방 WebSocket에서 잘못된 JSON을 받았습니다: sessionId={}", session.getId());
        }
    }

    private void handleAuthTimeout(WebSocketSession session) {
        synchronized (session) {
            if (authTimers.remove(session.getId()) != null) {
                reject(session, ErrorCode.ROOM_TOKEN_INVALID, CLOSE_AUTH_TIMEOUT);
            }
        }
    }

    private void reject(WebSocketSession session, ErrorCode errorCode, CloseStatus closeStatus) {
        synchronized (session) {
            // 타임아웃과 정상 인증이 같은 순간 겹쳐도 이미 인증된 세션은 닫지 않는다.
            if (!session.isOpen() || isAuthenticated(session)) {
                return;
            }
            cleanup(session);
            var body =
                    json.writeValueAsString(
                            new WsMessage<>("auth.error", WsAuthErrorData.of(errorCode)));
            registry.sendText(session, body);
            registry.closeQuietly(session, closeStatus);
        }
    }

    private void cleanup(WebSocketSession session) {
        synchronized (session) {
            cancelAuthTimer(session);
            var me = registry.owner(session);
            registry.unregister(session);
            if (me != null && isAuthenticated(session)) {
                markClosed(session, me);
            }
        }
    }

    private void markClosed(WebSocketSession session, RoomParticipant me) {
        var hash = (String) session.getAttributes().get(RoomSessionRegistry.AUTH_HASH);
        if (presence.closed(me, hash, session.getId())) scanner.onDisconnected(me);
    }

    private boolean cancelAuthTimer(WebSocketSession session) {
        var timer = authTimers.remove(session.getId());
        if (timer == null) {
            return false;
        }
        timer.cancel(false);
        return true;
    }

    private static boolean isAuthenticated(WebSocketSession session) {
        return Boolean.TRUE.equals(session.getAttributes().get(ATTR_AUTHENTICATED));
    }

    private static String extractRoomId(WebSocketSession session) {
        var uri = session.getUri();
        if (uri == null || uri.getRawPath() == null) {
            return null;
        }
        var matched = ROOM_PATH.match(uri.getRawPath());
        var rawRoomId = matched.get("room_id");
        if (rawRoomId == null || rawRoomId.isBlank()) {
            return null;
        }
        var decoded = UriUtils.decode(rawRoomId, StandardCharsets.UTF_8);
        return decoded.isBlank() ? null : decoded;
    }

    private static String textField(JsonNode node, String field) {
        if (node == null || !node.isObject()) {
            return null;
        }
        var value = node.get(field);
        return value != null && value.isString() ? value.stringValue() : null;
    }
}
