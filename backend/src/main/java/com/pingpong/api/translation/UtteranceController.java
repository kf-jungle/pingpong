package com.pingpong.api.translation;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "발화 번역 확인")
@RestController
@RequestMapping("/api/v1")
class UtteranceController {

    private final UtteranceCheckService checks;

    UtteranceController(UtteranceCheckService checks) {
        this.checks = checks;
    }

    @Operation(
            summary = "[P1] 내 발화가 전달된 뜻을 모국어 역번역으로 확인 (lang)",
            description =
                    """
                    **우선순위:** P1 · **인증:** 화자

                    - 응답에는 역번역과 뜻 후보를 담는다(AI 인터페이스 명세서 6장).
                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @ApiResponse(responseCode = "410", description = "`UTTERANCE_EXPIRED`: 역번역할 발화가 이미 지워짐")
    @ApiResponse(responseCode = "502", description = "`AI_FAILED`: 역번역 실패")
    @GetMapping("/rooms/{room_id}/utterances/{utterance_id}/back-translation")
    void backTranslate(
            @PathVariable("room_id") String roomId,
            @PathVariable("utterance_id") String utteranceId,
            @Parameter(description = "이름만 정해졌고 필수 여부는 미정") @RequestParam(required = false)
                    Lang lang) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] '통역 확인 요청' 신고",
            description =
                    """
                    **우선순위:** P1 · **인증:** Participant

                    - 그 말의 원문과 번역문을 OpenAI로 보내 역번역과 뜻 후보를 만들고, 화자에게만 `utterance.reported`를 보낸다.
                    - 응답에는 내용을 담지 않는다. 다 만든 뒤에 응답하므로 몇 초 걸릴 수 있다.
                    - 같은 말을 같은 언어로 다시 요청하면 AI를 부르지 않고 만들어 둔 내용을 다시 보낸다.
                    - `UTTERANCE_EXPIRED`면 방 용어집에서 직접 고치도록 안내한다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "204", description = "화자에게 보냄. 응답 본문 없음")
    @ApiResponse(
            responseCode = "410",
            description = "`UTTERANCE_EXPIRED`: 30분이 지났거나, 화자가 나갔거나, 그 언어로 통역하지 않은 말")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: `lang`이 없거나 지원하지 않는 언어")
    @ApiResponse(
            responseCode = "429",
            description = "`AI_LIMIT_REACHED`: 요청한 사람의 오늘 AI 사용 횟수를 모두 씀")
    @ApiResponse(responseCode = "502", description = "`AI_FAILED`: 역번역 실패. 다시 요청할 수 있음")
    @PostMapping("/rooms/{room_id}/utterances/{utterance_id}/reports")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void report(
            @PathVariable("room_id") String roomId,
            @PathVariable("utterance_id") String utteranceId,
            @AuthenticationPrincipal RoomParticipant me,
            @Valid @RequestBody ReportUtteranceRequest request) {
        checks.report(me, utteranceId, request.lang());
    }
}
