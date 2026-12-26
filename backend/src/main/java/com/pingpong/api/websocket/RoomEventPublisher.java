package com.pingpong.api.websocket;

import com.pingpong.api.call.InterpretationStatus;
import com.pingpong.api.call.VoiceCloneStatus;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.glossary.TermResponse;
import com.pingpong.api.room.RoomParticipantResponse;
import com.pingpong.api.room.RoomResponse;
import java.util.Collection;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.json.JsonMapper;

/**
 * 방 WebSocket 이벤트를 대상 범위에 맞춰 전송한다.
 *
 * <p>방 전체 이벤트, 영향받는 참여자 이벤트({@code interpretation.status}), 본인 전용 이벤트({@code voice_clone.status})를
 * 구분해 전송한다.
 */
@Service
public class RoomEventPublisher {

    private static final CloseStatus CLOSE_REMOVED =
            new CloseStatus(4403, ErrorCode.FORBIDDEN.name());

    private final RoomSessionRegistry registry;
    private final JsonMapper json;

    public RoomEventPublisher(RoomSessionRegistry registry, JsonMapper json) {
        this.registry = registry;
        this.json = json;
    }

    public void publishParticipantJoined(
            String roomId, RoomParticipantResponse participant, int count) {
        sendToSessions(
                registry.sessionsInRoom(roomId),
                new WsMessage<>(
                        "participant.joined", new ParticipantEventData(participant, count)));
    }

    public void publishParticipantUpdated(
            String roomId, RoomParticipantResponse participant, int count) {
        sendToSessions(
                registry.sessionsInRoom(roomId),
                new WsMessage<>(
                        "participant.updated", new ParticipantEventData(participant, count)));
    }

    public void publishParticipantLeft(
            String roomId, String participantId, int count, ParticipantLeaveReason reason) {
        sendToSessions(
                registry.sessionsInRoom(roomId),
                new WsMessage<>(
                        "participant.left", new ParticipantLeftData(participantId, count, reason)));
        // 내보낸 참여자에게는 퇴장 이벤트를 먼저 보낸 뒤 연결을 끊는다.
        if (reason == ParticipantLeaveReason.REMOVED) {
            registry.closeParticipantSessions(roomId, participantId, CLOSE_REMOVED);
        }
    }

    public void publishRoomUpdated(String roomId, RoomResponse room) {
        sendToSessions(
                registry.sessionsInRoom(roomId),
                new WsMessage<>("room.updated", new RoomUpdatedData(room)));
    }

    public void publishGlossaryUpdated(String roomId, GlossaryAction action, TermResponse term) {
        sendToSessions(
                registry.sessionsInRoom(roomId),
                new WsMessage<>("glossary.updated", new GlossaryUpdatedData(action, term)));
    }

    /** 통역 장애·복구 상태를 영향받는 참여자에게만 전달한다. */
    public void publishInterpretationStatus(
            String roomId, Collection<String> participantIds, InterpretationStatus status) {
        sendToSessions(
                registry.sessionsForParticipants(roomId, participantIds),
                new WsMessage<>("interpretation.status", status));
    }

    /** 워커 이탈·복구처럼 방 전체에 영향을 주는 통역 상태를 방 전체에 전달한다. */
    public void publishInterpretationStatusToRoom(String roomId, InterpretationStatus status) {
        sendToSessions(
                registry.sessionsInRoom(roomId), new WsMessage<>("interpretation.status", status));
    }

    /** 목소리 복제 상태는 본인에게만 전달한다. */
    public void publishVoiceCloneStatus(
            String roomId, String participantId, VoiceCloneStatus status) {
        sendToSessions(
                registry.sessionsForParticipant(roomId, participantId),
                new WsMessage<>("voice_clone.status", status));
    }

    private void sendToSessions(List<WebSocketSession> sessions, WsMessage<?> message) {
        if (sessions.isEmpty()) {
            return;
        }
        var payload = json.writeValueAsString(message);
        for (var session : sessions) {
            registry.sendText(session, payload);
        }
    }
}
