package com.pingpong.api.websocket;

public record ParticipantLeftData(String participantId, int count, ParticipantLeaveReason reason) {}
