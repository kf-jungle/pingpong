package com.pingpong.api.agent;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "내부 API (통역 워커)")
@RestController
class VoiceCommandController {

    private final VoiceCommandService commands;

    VoiceCommandController(VoiceCommandService commands) {
        this.commands = commands;
    }

    @Operation(
            summary = "음성 명령과 확인 응답 전달",
            description =
                    """
                    **우선순위:** P0 · **인증:** Service(서버 간 토큰)

                    - 브라우저가 부르지 않는다. 경로에 `/api/v1`이 붙지 않는다.
                    - 워커는 호출한 뒤의 말을 글자로 바꿔 보내고, 해석과 실행은 Spring Boot가 맡는다.
                    - 같은 `event_id`는 한 번만 처리하고, 다시 받으면 앞의 응답을 돌려준다. 새 명령과 확인 발화에는 새 `event_id`를 쓴다.
                    - `reply`는 워커가 음성으로 합성해 요청자에게만 재생한다.
                    - `state`가 `clarifying`이나 `needs_confirm`이면 워커는 그 사람의 다음 발화를 답일 수 있는 말로 보고 보낸다. 답이 아니면 `state`는 그대로, `code`는 `COMMAND_NOT_FOUND`, `reply`는 `null`로 응답하며 워커는 그 말을 통역한다.
                    - 화면에서 먼저 답했거나 시간이 지나면 워커는 Redis Pub/Sub `agent.pending_ended`를 받아 다시 통역한다.
                    - 브라우저가 실행하는 명령은 `client.command_result`를 받은 뒤 응답한다. 정해진 시간 안에 오지 않으면 `code`는 `RESULT_UNKNOWN`이다.\
                    """)
    @SecurityRequirement(name = "workerToken")
    @ApiResponse(
            responseCode = "200",
            description = "처리 결과. 명령이 실패해도 200이고 `state`와 `code`로 구분한다",
            useReturnTypeSchema = true)
    @PostMapping("/internal/voice-commands")
    VoiceCommandResponse receive(@Valid @RequestBody VoiceCommandRequest request) {
        return commands.receive(request);
    }
}
