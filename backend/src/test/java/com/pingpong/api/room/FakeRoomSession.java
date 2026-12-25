package com.pingpong.api.room;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokens;
import java.time.Instant;
import java.util.Optional;

/** 입장 함수 제안을 대조하는 참여자 한 명의 모의 세션. 실제 인증과 LiveKit 연결은 수행하지 않는다. */
class FakeRoomSession {
    record JoinInput(String roomId, CurrentUser user, String nickname, JoinRoomRequest request) {}

    enum Event {
        JOINED,
        LEFT
    }

    record Presence(String roomId, String participantId, Event event, Instant occurredAt) {}

    private final RoomTokens tokens;
    private RoomParticipant participant;
    private boolean tokenIssued;
    private Presence latest;
    private Presence pendingDisconnect;
    private boolean left;

    FakeRoomSession(RoomTokens tokens) {
        this.tokens = tokens;
    }

    synchronized JoinRoomResponse joinRoom(JoinInput input) {
        if (participant != null) {
            throw new IllegalStateException("참여자가 이미 등록된 세션입니다.");
        }
        var consents = input.request().consents();
        if (consents == null || !Boolean.TRUE.equals(consents.aiProcessing())) {
            throw new IllegalArgumentException("입장 필수 동의가 없습니다.");
        }
        if (consents.voiceSample() == null || consents.transcript() == null) {
            throw new IllegalArgumentException("선택 동의 여부가 누락되었습니다.");
        }
        var saved = new RoomParticipant(input.roomId(), "p_1");
        participant = saved;
        var issued = issueTokens(saved.roomId(), saved.participantId());
        return new JoinRoomResponse(
                saved.roomId(), saved.participantId(), issued.roomToken(), issued.livekitToken());
    }

    synchronized RoomTokens issueTokens(String roomId, String participantId) {
        if (!isActive(roomId, participantId)) {
            throw new IllegalStateException("저장된 참여자에게만 발급할 수 있습니다.");
        }
        tokenIssued = true;
        return tokens;
    }

    synchronized Optional<RoomParticipant> find(String token) {
        return tokenIssued && tokens.roomToken().equals(token)
                ? Optional.of(participant)
                : Optional.empty();
    }

    synchronized void revoke(String roomId, String participantId) {
        if (new RoomParticipant(roomId, participantId).equals(participant)) {
            tokenIssued = false;
        }
    }

    synchronized boolean isActive(String roomId, String participantId) {
        return !left && new RoomParticipant(roomId, participantId).equals(participant);
    }

    synchronized boolean handlePresence(Presence presence) {
        if (!isActive(presence.roomId(), presence.participantId())
                || (latest != null && !presence.occurredAt().isAfter(latest.occurredAt()))) {
            return false;
        }
        boolean changed = latest == null || latest.event() != presence.event();
        // 늦은 이벤트를 거를 때는 최신 시각을 쓰고, 퇴장 예약은 첫 LEFT를 유지한다.
        latest = presence;
        if (changed) {
            pendingDisconnect = presence.event() == Event.LEFT ? presence : null;
        }
        return changed;
    }

    // 재접속 대기 시간이 끝나기 전에 다시 연결됐다면 이전 퇴장 알림은 무시한다.
    synchronized boolean confirmDisconnect(Presence disconnected) {
        return disconnected.equals(pendingDisconnect)
                && leave(disconnected.roomId(), disconnected.participantId());
    }

    synchronized boolean leave(String roomId, String participantId) {
        if (!isActive(roomId, participantId)) {
            return false;
        }
        left = true;
        pendingDisconnect = null;
        revoke(roomId, participantId);
        return true;
    }
}
