package com.pingpong.api.websocket;

import com.pingpong.api.auth.RoomParticipant;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.PingMessage;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;

/**
 * 인증이 끝난 방 WebSocket 세션을 방·참여자별로 보관한다.
 *
 * <p>같은 참여자가 여러 탭을 열어도 각각 세션을 유지하며, 연결이 닫히면 빈 참여자·방 항목을 바로 정리한다.
 */
@Component
public class RoomSessionRegistry {

    private static final Logger log = LoggerFactory.getLogger(RoomSessionRegistry.class);
    private static final String ATTR_AWAITING_PONG = "awaitingPong";

    private final ConcurrentHashMap<String, ConcurrentHashMap<String, Set<WebSocketSession>>>
            rooms = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, RoomParticipant> sessionOwners =
            new ConcurrentHashMap<>();

    public void register(RoomParticipant participant, WebSocketSession session) {
        // unregister가 빈 방 맵을 제거하는 시점과 겹쳐도 고아 맵에 등록되지 않도록 compute로 묶는다.
        rooms.compute(
                participant.roomId(),
                (roomId, participants) -> {
                    var roomMap =
                            participants != null
                                    ? participants
                                    : new ConcurrentHashMap<String, Set<WebSocketSession>>();
                    roomMap.compute(
                            participant.participantId(),
                            (participantId, sessions) -> {
                                Set<WebSocketSession> sessionSet =
                                        sessions != null ? sessions : ConcurrentHashMap.newKeySet();
                                sessionSet.add(session);
                                return sessionSet;
                            });
                    sessionOwners.put(session.getId(), participant);
                    return roomMap;
                });
    }

    public void unregister(WebSocketSession session) {
        var owner = sessionOwners.remove(session.getId());
        if (owner == null) {
            return;
        }
        rooms.computeIfPresent(
                owner.roomId(),
                (roomId, participants) -> {
                    participants.computeIfPresent(
                            owner.participantId(),
                            (participantId, sessions) -> {
                                sessions.remove(session);
                                return sessions.isEmpty() ? null : sessions;
                            });
                    return participants.isEmpty() ? null : participants;
                });
    }

    public List<WebSocketSession> sessionsInRoom(String roomId) {
        var participants = rooms.get(roomId);
        if (participants == null) {
            return List.of();
        }
        var result = new ArrayList<WebSocketSession>();
        for (var sessions : participants.values()) {
            result.addAll(sessions);
        }
        return result;
    }

    public List<WebSocketSession> sessionsForParticipant(String roomId, String participantId) {
        var participants = rooms.get(roomId);
        if (participants == null) {
            return List.of();
        }
        var sessions = participants.get(participantId);
        return sessions == null ? List.of() : List.copyOf(sessions);
    }

    public List<WebSocketSession> sessionsForParticipants(
            String roomId, Collection<String> participantIds) {
        var participants = rooms.get(roomId);
        if (participants == null || participantIds.isEmpty()) {
            return List.of();
        }
        var result = new LinkedHashSet<WebSocketSession>();
        for (var participantId : participantIds) {
            var sessions = participants.get(participantId);
            if (sessions != null) {
                result.addAll(sessions);
            }
        }
        return List.copyOf(result);
    }

    public int activeSessionCount(String roomId) {
        return sessionsInRoom(roomId).size();
    }

    // 방 이벤트가 없어도 Nginx의 읽기 제한(120초) 전에 제어 프레임을 보낸다.
    // 인터넷이 끊기면 종료 신호가 오지 않으므로, 지난 ping에 답이 없는 연결은 끊긴 것으로 본다.
    @Scheduled(fixedDelayString = "${pingpong.websocket.ping-interval:20s}")
    void pingRegisteredSessions() {
        for (var roomId : rooms.keySet()) {
            for (var session : sessionsInRoom(roomId)) {
                if (session.getAttributes().put(ATTR_AWAITING_PONG, Boolean.TRUE) == null) {
                    sendRegistered(session, new PingMessage());
                } else {
                    unregister(session);
                    closeQuietly(session, CloseStatus.SESSION_NOT_RELIABLE);
                }
            }
        }
    }

    void pongReceived(WebSocketSession session) {
        session.getAttributes().remove(ATTR_AWAITING_PONG);
    }

    public boolean sendRegisteredText(WebSocketSession session, String payload) {
        return sendRegistered(session, new TextMessage(payload));
    }

    private boolean sendRegistered(WebSocketSession session, WebSocketMessage<?> message) {
        synchronized (session) {
            // 발행 시 확보한 세션 목록이라도 인증 거절 또는 퇴장으로 등록이 해제되면 보내지 않는다.
            if (!sessionOwners.containsKey(session.getId())) {
                return false;
            }
            return send(session, message);
        }
    }

    public boolean sendText(WebSocketSession session, String payload) {
        return send(session, new TextMessage(payload));
    }

    private boolean send(WebSocketSession session, WebSocketMessage<?> message) {
        synchronized (session) {
            if (!session.isOpen()) {
                unregister(session);
                return false;
            }
            try {
                session.sendMessage(message);
                return true;
            } catch (IOException | IllegalStateException ex) {
                // 메시지 본문에는 참여자 정보 등이 있을 수 있어 예외 종류만 기록한다.
                log.warn(
                        "방 WebSocket 전송 실패로 세션을 정리합니다: sessionId={} error={}",
                        session.getId(),
                        ex.getClass().getSimpleName());
                unregister(session);
                closeQuietly(session, CloseStatus.SESSION_NOT_RELIABLE);
                return false;
            }
        }
    }

    public void closeParticipantSessions(String roomId, String participantId, CloseStatus status) {
        for (var session : sessionsForParticipant(roomId, participantId)) {
            synchronized (session) {
                unregister(session);
                closeQuietly(session, status);
            }
        }
    }

    public void closeQuietly(WebSocketSession session, CloseStatus status) {
        synchronized (session) {
            if (!session.isOpen()) {
                return;
            }
            try {
                session.close(status);
            } catch (IOException ex) {
                log.debug(
                        "방 WebSocket 종료 중 예외가 발생했습니다: sessionId={} error={}",
                        session.getId(),
                        ex.getClass().getSimpleName());
            }
        }
    }
}
