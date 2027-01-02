package com.pingpong.api.agent;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.Lang;
import java.util.UUID;

/**
 * 방에서 낸 명령 하나를 처리하는 동안 바뀌지 않는 값. 되물은 뒤의 답까지 같은 {@code commandId} 를 쓴다.
 *
 * @param me 명령한 사람. AI 가 정하지 않고 서버가 인증 정보로 정한다.
 * @param lang 답할 언어
 * @param typed 입력창에 적은 명령이나 답이다. 워커가 기다리지 않고, 결과를 소리로 읽지 않는다.
 */
record Turn(String commandId, RoomParticipant me, Lang lang, boolean typed) {

    static Turn begin(RoomParticipant me, Lang lang, boolean typed) {
        return new Turn(newCommandId(), me, lang, typed);
    }

    static String newCommandId() {
        return "cmd_" + UUID.randomUUID().toString().replace("-", "");
    }

    /** 말로 물은 질문에 글로 답할 수도, 그 반대일 수도 있다. */
    Turn answered(boolean typed) {
        return new Turn(commandId, me, lang, typed);
    }

    /** 같은 명령을 다시 실행해도 한 번만 저장되게 하는 요청 ID */
    UUID requestId() {
        return UUID.fromString(
                commandId
                        .substring("cmd_".length())
                        .replaceFirst("(.{8})(.{4})(.{4})(.{4})(.{12})", "$1-$2-$3-$4-$5"));
    }
}
