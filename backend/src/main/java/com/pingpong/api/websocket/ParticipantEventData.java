package com.pingpong.api.websocket;

import com.pingpong.api.room.RoomParticipantResponse;

/** {@code participant.joined}와 {@code participant.updated} 이벤트의 본문. */
public record ParticipantEventData(RoomParticipantResponse participant, int count) {}
