package com.pingpong.api.translation;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "발화 번역 확인")
@RestController
@RequestMapping("/api/v1")
class UtteranceController {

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

                    - 화자에게 `utterance.reported` 전송
                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PostMapping("/rooms/{room_id}/utterances/{utterance_id}/reports")
    void report(
            @PathVariable("room_id") String roomId,
            @PathVariable("utterance_id") String utteranceId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
