package com.pingpong.api.notification;

import com.pingpong.api.auth.MemberSessions;
import com.pingpong.api.chat.MessageResponse;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import com.pingpong.api.websocket.WsMessage;
import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.BooleanSupplier;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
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
    // 네트워크가 갑자기 끊기면 닫힘 신호가 오지 않는다. 핑 세 번에 연속으로 답이 없으면 끊긴 연결로 본다.
    // 지난 시간으로 재면 서버가 바빠 핑을 늦게 보낸 것까지 무응답으로 세어 정상 연결을 닫는다.
    private static final int MAX_MISSED_PINGS = 3;
    private final Map<String, Map<String, WebSocketSession>> clients = new ConcurrentHashMap<>();
    private final Map<String, Integer> missedPings = new ConcurrentHashMap<>();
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
        missedPings.put(ws.getId(), 0);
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
        missedPings.remove(ws.getId());
        if (ws.getPrincipal() != null)
            clients.computeIfPresent(
                    ws.getPrincipal().getName(),
                    (user, connections) -> {
                        connections.remove(ws.getId());
                        return connections.isEmpty() ? null : connections;
                    });
    }

    @Override
    protected void handlePongMessage(WebSocketSession ws, PongMessage message) {
        // 이미 정리한 연결의 늦은 응답은 다시 등록하지 않는다.
        missedPings.replace(ws.getId(), 0);
    }

    /** 개인 소켓이 하나라도 연결된 회원. */
    public Set<String> connected() {
        return Set.copyOf(clients.keySet());
    }

    private static final String SESSION_ID =
            HttpSessionHandshakeInterceptor.HTTP_SESSION_ID_ATTR_NAME;
    private static final String RENEWED_ID = PersonalSocket.class.getName() + ".renewed";

    @EventListener
    void renew(MemberSessions.DailyRenewal event) {
        for (var ws : clients.getOrDefault(event.user(), Map.of()).values()) {
            var attributes = ws.getAttributes();
            if (event.previous().equals(attributes.get(SESSION_ID))
                    || event.previous().equals(attributes.get(RENEWED_ID))) {
                attributes.put(RENEWED_ID, event.next());
            }
        }
    }

    private boolean active(WebSocketSession ws, String user) {
        var attributes = ws.getAttributes();
        if (!(attributes.get(SESSION_ID) instanceof String key)) return false;
        var session = sessions.findById(key);
        // Redis가 응답 시점에 ID를 교체한다. 교체 전에는 기존 세션, 교체 후에는 새 세션을 검증한다.
        if (session == null) {
            // 다른 발송 스레드가 이미 새 ID를 적용했을 수 있다.
            Object candidate = attributes.get(RENEWED_ID);
            if (candidate == null) candidate = attributes.get(SESSION_ID);
            if (!(candidate instanceof String next) || key.equals(next)) return false;
            session = sessions.findById(next);
            if (session != null) {
                attributes.put(SESSION_ID, next);
                attributes.remove(RENEWED_ID, next);
            }
        }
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

    // Nginx의 120초 유휴 제한을 피한다. 제어 프레임은 로그인 유효 기간을 연장하지 않는다.
    @Scheduled(fixedDelayString = "${pingpong.websocket.ping-interval:15s}")
    void pingRegisteredSessions() {
        for (var connections : clients.values()) {
            for (var ws : connections.values()) {
                try {
                    if (!ws.isOpen()) afterConnectionClosed(ws, CloseStatus.NORMAL);
                    else if (missedPings.getOrDefault(ws.getId(), 0) >= MAX_MISSED_PINGS) {
                        afterConnectionClosed(ws, CloseStatus.SESSION_NOT_RELIABLE);
                        ws.close(CloseStatus.SESSION_NOT_RELIABLE);
                    } else {
                        // 답이 바로 와도 지워지지 않도록 보내기 전에 센다.
                        missedPings.computeIfPresent(ws.getId(), (id, missed) -> missed + 1);
                        ws.sendMessage(new PingMessage());
                    }
                } catch (IOException | RuntimeException ex) {
                    disconnect(ws, ex);
                }
            }
        }
    }

    private void disconnect(WebSocketSession ws, Exception ex) {
        log.warn("개인 소켓 전송 실패 ({})", ex.getClass().getSimpleName());
        afterConnectionClosed(ws, CloseStatus.SERVER_ERROR);
        try {
            ws.close(CloseStatus.SERVER_ERROR);
        } catch (IOException | RuntimeException ignored) {
            log.debug("개인 소켓 종료 실패");
        }
    }

    /** 받을 권한은 이벤트를 만든 기능이 확인한다. 여기서는 로그인이 유효한 연결인지만 본다. */
    public void send(String recipient, String type, Object data) {
        for (var ws : clients.getOrDefault(recipient, Map.of()).values()) {
            try {
                if (active(ws, recipient)) send(ws, type, data);
                else ws.close(CloseStatus.POLICY_VIOLATION);
            } catch (IOException | RuntimeException ex) {
                disconnect(ws, ex);
            }
        }
    }

    public void deliverDirect(String recipient, MessageResponse message, String peer) {
        deliver(recipient, message, null, peer);
    }

    // PP-41에서 메시지 저장 커밋 후 실제 수신자별로 호출한다. 소켓 입력은 발송 근거로 쓰지 않는다.
    public void deliver(String recipient, MessageResponse message, String authorTag) {
        deliver(recipient, message, authorTag, null);
    }

    private void deliver(
            String recipient,
            MessageResponse message,
            @Nullable String authorTag,
            @Nullable String peer) {
        for (var ws : clients.getOrDefault(recipient, Map.of()).values()) {
            try {
                if (!active(ws, recipient)) {
                    ws.close(CloseStatus.POLICY_VIOLATION);
                    continue;
                }
                if (peer != null) {
                    // 지난 대화는 차단 후에도 읽을 수 있으므로 발신자의 쓰기 권한까지 다시 확인한다.
                    String sender = message.author().userId();
                    String target = sender.equals(recipient) ? peer : recipient;
                    if (access.deliveryPeer(sender, message.channelId())
                            .filter(target::equals)
                            .isPresent()) {
                        send(
                                ws,
                                "message.created",
                                Map.of("message", message, "channel_type", "direct"));
                    }
                    continue;
                }
                if (!access.can(recipient, message.channelId(), ChannelPermission.READ)) continue;
                send(ws, "message.created", Map.of("message", message));
                if (message.messageType() == null
                        && !message.author().userId().equals(recipient)
                        && com.pingpong.api.chat.ChatMentions.personal(message.text(), recipient)) {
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
                disconnect(ws, ex);
            }
        }
    }

    /** 그룹 DM의 글. 멘션 알림은 서버 채널에서만 보낸다. */
    public void deliverGroup(String recipient, MessageResponse message) {
        push(
                recipient,
                () -> access.can(recipient, message.channelId(), ChannelPermission.READ),
                "message.created",
                Map.of("message", message, "channel_type", "group"));
    }

    /** 나간 사람의 다른 기기도 알아야 하므로 읽기 권한을 묻지 않고 대화방 ID만 보낸다. */
    public void deliverDmUpdated(String recipient, String channelId) {
        push(recipient, () -> true, "dm.updated", Map.of("channel_id", channelId));
    }

    public void deliverChange(
            String user, String channel, String id, @Nullable MessageResponse updated) {
        push(
                user,
                () -> access.can(user, channel, ChannelPermission.READ),
                updated == null ? "message.deleted" : "message.updated",
                updated == null
                        ? Map.of("channel_id", channel, "message_id", id)
                        : Map.of("message", updated));
    }

    private void push(String recipient, BooleanSupplier allowed, String type, Object data) {
        for (var ws : clients.getOrDefault(recipient, Map.of()).values()) {
            try {
                if (!active(ws, recipient)) ws.close(CloseStatus.POLICY_VIOLATION);
                else if (allowed.getAsBoolean()) send(ws, type, data);
            } catch (IOException | RuntimeException ex) {
                disconnect(ws, ex);
            }
        }
    }

    public void activity(String user, String channel, String type, Map<String, Object> data) {
        for (var ws : clients.getOrDefault(user, Map.of()).values()) {
            try {
                if (!active(ws, user)) {
                    ws.close(CloseStatus.POLICY_VIOLATION);
                    continue;
                }
                if (access.can(user, channel, ChannelPermission.READ)) send(ws, type, data);
            } catch (IOException | RuntimeException ex) {
                disconnect(ws, ex);
            }
        }
    }

    private void send(WebSocketSession ws, String type, Object data) throws IOException {
        ws.sendMessage(new TextMessage(json.writeValueAsString(new WsMessage<>(type, data))));
    }
}
