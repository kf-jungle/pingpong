package com.pingpong.api.notification;

import com.pingpong.api.auth.MemberSessions;
import com.pingpong.api.chat.MessageResponse;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import com.pingpong.api.websocket.WsMessage;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.SessionRepository;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.socket.server.support.HttpSessionHandshakeInterceptor;
import tools.jackson.databind.json.JsonMapper;

@Component
public class PersonalSocket extends TextWebSocketHandler {
    private static final Logger log = LoggerFactory.getLogger(PersonalSocket.class);
    private final Map<String, Map<String, WebSocketSession>> clients = new ConcurrentHashMap<>();
    private final SessionRepository<?> sessions;
    private final MemberSessions members;
    private final ChannelAccess access;
    private final JsonMapper json;

    PersonalSocket(
            SessionRepository<?> sessions,
            MemberSessions members,
            ChannelAccess access,
            JsonMapper json) {
        this.members = members;
        this.sessions = sessions;
        this.access = access;
        this.json = json;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession ws) throws IOException {
        if (ws.getPrincipal() == null || !active(ws, ws.getPrincipal().getName())) {
            ws.close(CloseStatus.POLICY_VIOLATION);
            return;
        }
        clients.compute(
                ws.getPrincipal().getName(),
                (user, connections) -> {
                    if (connections == null) connections = new ConcurrentHashMap<>();
                    connections.put(
                            ws.getId(),
                            new ConcurrentWebSocketSessionDecorator(ws, 5000, 256 * 1024));
                    return connections;
                });
    }

    @Override
    public void afterConnectionClosed(WebSocketSession ws, CloseStatus status) {
        if (ws.getPrincipal() != null)
            clients.computeIfPresent(
                    ws.getPrincipal().getName(),
                    (user, connections) -> {
                        connections.remove(ws.getId());
                        return connections.isEmpty() ? null : connections;
                    });
    }

    private boolean active(WebSocketSession ws, String user) {
        Object id =
                ws.getAttributes().get(HttpSessionHandshakeInterceptor.HTTP_SESSION_ID_ATTR_NAME);
        if (!(id instanceof String key)) return false;
        var session = sessions.findById(key);
        if (session == null) return false;
        SecurityContext context =
                session.getAttribute(
                        HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
        return context != null
                && context.getAuthentication() != null
                && user.equals(context.getAuthentication().getName())
                && context.getAuthentication().isAuthenticated()
                && members.current(user, session);
    }

    // PP-41에서 메시지 저장 커밋 후 실제 수신자별로 호출한다. 소켓 입력은 발송 근거로 쓰지 않는다.
    public void deliver(String recipient, MessageResponse message, String authorTag) {
        for (var ws : clients.getOrDefault(recipient, Map.of()).values()) {
            try {
                if (!active(ws, recipient)) {
                    ws.close(CloseStatus.POLICY_VIOLATION);
                    continue;
                }
                if (!access.can(recipient, message.channelId(), ChannelPermission.READ)) continue;
                send(ws, "message.created", Map.of("message", message));
                if (message.roomInvite() == null
                        && message.text().contains("<@" + recipient + ">")) {
                    send(
                            ws,
                            "mention.created",
                            Map.of(
                                    "channel_id",
                                    message.channelId(),
                                    "message_id",
                                    message.messageId(),
                                    "text",
                                    message.text(),
                                    "from_user",
                                    Map.of(
                                            "user_id",
                                            message.author().userId(),
                                            "nickname",
                                            message.author().nickname(),
                                            "tag",
                                            authorTag)));
                }
            } catch (IOException | RuntimeException ex) {
                log.warn("개인 알림 전달 실패 ({})", ex.getClass().getSimpleName());
                afterConnectionClosed(ws, CloseStatus.SERVER_ERROR);
                try {
                    ws.close(CloseStatus.SERVER_ERROR);
                } catch (IOException ignored) {
                    log.debug("개인 소켓 종료 실패");
                }
            }
        }
    }

    private void send(WebSocketSession ws, String type, Object data) throws IOException {
        ws.sendMessage(new TextMessage(json.writeValueAsString(new WsMessage<>(type, data))));
    }
}
