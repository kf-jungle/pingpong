package com.pingpong.api.websocket;

import com.pingpong.api.auth.RoomParticipant;

/**
 * 음성 명령의 확인 요청에 화면에서 답했다.
 *
 * @param me 답한 사람. 연결의 입장 정보로 정하므로 화면이 바꿔 보낼 수 없다.
 */
public record AgentConfirm(RoomParticipant me, String commandId, boolean yes) {}
