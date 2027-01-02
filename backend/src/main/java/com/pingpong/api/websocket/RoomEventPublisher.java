package com.pingpong.api.websocket;

import com.pingpong.api.agent.AgentConfirmRequest;
import com.pingpong.api.agent.AgentReply;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.call.InterpretationStatus;
import com.pingpong.api.call.VoiceCloneStatus;
import com.pingpong.api.glossary.TermResponse;
import com.pingpong.api.room.RoomParticipantResponse;
import com.pingpong.api.room.RoomResponse;
import com.pingpong.api.translation.UtteranceCheck;
import java.util.Collection;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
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
        // 퇴장 확정 시 다른 탭에 남아 있는 같은 참여자의 구독도 함께 종료한다.
        registry.closeParticipantSessions(
                roomId,
                participantId,
                reason == ParticipantLeaveReason.REMOVED
                        ? RoomWebSocketHandler.CLOSE_FORBIDDEN
                        : RoomWebSocketHandler.CLOSE_UNAUTHORIZED);
    }

    public void publishRoomUpdated(String roomId, RoomResponse room) {
        sendToSessions(
                registry.sessionsInRoom(roomId),
                new WsMessage<>("room.updated", new RoomUpdatedData(room)));
    }

    public void publishGlossaryUpdated(
            String roomId, GlossaryAction action, @Nullable TermResponse term) {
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

    /** 통역 확인 내용은 말한 사람에게만 전달한다. */
    public void publishUtteranceReported(
            String roomId, String speakerId, UtteranceCheck utterance) {
        sendToSessions(
                registry.sessionsForParticipant(roomId, speakerId),
                new WsMessage<>("utterance.reported", utterance));
    }

    /** 음성 명령의 결과와 질문은 명령한 사람에게만 전달한다. */
    public void publishAgentReply(String roomId, String participantId, AgentReply reply) {
        sendToSessions(
                registry.sessionsForParticipant(roomId, participantId),
                new WsMessage<>("agent.reply", reply));
    }

    /** 실행해도 되는지는 명령한 사람에게만 묻는다. */
    public void publishAgentConfirmRequest(
            String roomId, String participantId, AgentConfirmRequest request) {
        sendToSessions(
                registry.sessionsForParticipant(roomId, participantId),
                new WsMessage<>("agent.confirm_request", request));
    }

    /** 명령한 사람의 화면에만 실행을 요청한다. 받은 화면이 없으면 거짓이다. */
    boolean publishClientCommand(RoomParticipant me, ClientCommands.Command command) {
        return sendToSessions(
                registry.sessionsForParticipant(me.roomId(), me.participantId()),
                new WsMessage<>("client.command", command));
    }

    private boolean sendToSessions(List<WebSocketSession> sessions, WsMessage<?> message) {
        if (sessions.isEmpty()) {
            return false;
        }
        var payload = json.writeValueAsString(message);
        var departing =
                message.data() instanceof ParticipantLeftData left ? left.participantId() : null;
        boolean sent = false;
        for (var session : sessions) {
            sent |= registry.sendRegisteredText(session, payload, departing);
        }
        return sent;
    }
}
