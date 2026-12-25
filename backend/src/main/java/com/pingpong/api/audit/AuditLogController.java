package com.pingpong.api.audit;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "감사 로그")
@RestController
@RequestMapping("/api/v1")
class AuditLogController {

    @Operation(
            summary = "[P2] 감사 로그 조회",
            description =
                    """
                    **우선순위:** P2 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/servers/{server_id}/audit-logs")
    void list(@PathVariable("server_id") String serverId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
