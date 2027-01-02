package com.pingpong.api.agent;

import org.jspecify.annotations.Nullable;

/**
 * 명령을 처리한 결과.
 *
 * @param shown 화면에 보여 줄 결과
 * @param spoken 워커가 읽어 줄 말. 글로 낸 명령이면 쓰지 않는다.
 */
record Outcome(AgentReply shown, @Nullable VoiceCommandReply spoken) {

    VoiceCommandResponse forWorker() {
        return new VoiceCommandResponse(shown.commandId(), shown.state(), shown.code(), spoken);
    }
}
