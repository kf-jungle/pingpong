package com.pingpong.api.agent;

/**
 * 명령한 사람의 화면에만 보내는 확인 요청. 같은 {@code commandId} 로 다시 보내면 앞의 내용을 대신한다.
 *
 * @param values 확인 화면에 보여 줄 값. 명령마다 다르다.
 * @param text 확인하는 질문. 들려주는 말과 같다.
 */
public record AgentConfirmRequest(String commandId, String name, Object values, String text) {}
