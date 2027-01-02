package com.pingpong.api.agent;

import org.jspecify.annotations.Nullable;

/** 명령한 사람의 화면에만 보내는 처리 결과와 질문 */
public record AgentReply(
        String commandId,
        VoiceCommandState state,
        @Nullable String name,
        @Nullable Object values,
        @Nullable String code,
        @Nullable String text) {}
