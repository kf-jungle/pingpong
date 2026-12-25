package com.pingpong.api.agent;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "AI 에이전트")
@RestController
@RequestMapping("/api/v1")
class AgentController {

    @Operation(
            summary = "[P1] 입력창·슬래시 명령 요청",
            description =
                    """
                    **우선순위:** P1 · **인증:** User / Participant

                    - 방 밖에서도 쓸 수 있다. 결과는 WebSocket `agent.reply`로 받는다.
                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @ApiResponse(responseCode = "502", description = "`AI_FAILED`: 명령 해석 실패")
    @PostMapping("/agent/messages")
    void sendMessage() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 대화 기록 시작 (전원 동의 필요)",
            description =
                    """
                    **우선순위:** P2 · **인증:** Host

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PostMapping("/rooms/{room_id}/transcripts")
    void startTranscript(@PathVariable("room_id") String roomId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 기록 중지·삭제",
            description =
                    """
                    **우선순위:** P2 · **인증:** Participant

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @DeleteMapping("/rooms/{room_id}/transcripts/current")
    void stopTranscript(@PathVariable("room_id") String roomId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
