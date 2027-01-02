package com.pingpong.api.report;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.security.Principal;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "신고")
@RestController
@RequestMapping("/api/v1")
class ReportController {

    private final ReportService reports;

    ReportController(ReportService reports) {
        this.reports = reports;
    }

    @Operation(
            summary = "[P2] 회원의 계정·메시지·서버 신고 접수",
            description =
                    """
                    expected_user_id가 현재 세션의 회원 ID와 일치해야 한다. 신고자는 세션에서만 결정한다.
                    음성 발언은 계정 신고의 발생 경로로만 기록한다. 음성·자막은 저장하지 않는다.
                    음성은 USER와 PARTY_VOICE 또는 SERVER_VOICE, context_room_id를 보낸다.
                    target_id 또는 target_participant_id 중 하나만 지정한다. 해당 방에서 함께 참여한 회원만 신고할 수 있다.
                    같은 계정·서버와 같은 사유는 10분에 한 번, 전체는 60분에 10건까지 접수한다.
                    메시지는 읽을 수 있는 글 한 건의 원문과 작성자 번호를 신고 시점부터 90일간 보관한다.
                    보관 중에는 같은 회원이 같은 글을 다시 신고할 수 없다.
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "신고 접수", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "LOGIN_REQUIRED")
    @ApiResponse(responseCode = "403", description = "FORBIDDEN · 신고 창을 연 회원과 현재 회원이 다름")
    @ApiResponse(responseCode = "404", description = "NOT_FOUND · 대상이 없거나 접근할 수 없음")
    @ApiResponse(responseCode = "409", description = "REPORT_DUPLICATE")
    @ApiResponse(
            responseCode = "422",
            description = "INVALID_REQUEST · 잘못된 회원 ID·대상·사유·발생 경로 또는 본인 계정 신고")
    @ApiResponse(responseCode = "429", description = "TOO_MANY_REQUESTS")
    @PostMapping("/reports")
    @ResponseStatus(HttpStatus.CREATED)
    CreateReportResponse create(
            Principal principal, @Valid @RequestBody CreateReportRequest request) {
        return reports.create(principal.getName(), request);
    }

    @Operation(
            summary = "[P2] 신고 목록 조회",
            description =
                    """
                    **우선순위:** P2 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/servers/{server_id}/reports")
    void list(@PathVariable("server_id") String serverId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 신고 처리 상태 변경",
            description =
                    """
                    **우선순위:** P2 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PatchMapping("/reports/{report_id}")
    void update(@PathVariable("report_id") String reportId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
