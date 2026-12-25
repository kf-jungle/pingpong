package com.pingpong.api.usage;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "사용량과 한도")
@RestController
@RequestMapping("/api/v1")
class UsageController {

    @Operation(
            summary = "[P1] 통역 처리량·AI 비용 조회",
            description =
                    """
                    **우선순위:** P1 · **인증:** Admin

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/admin/usage")
    void getUsage() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 업로드 한도 조회",
            description =
                    """
                    **우선순위:** P2 · **인증:** User

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/me/limits")
    void getMyLimits() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
