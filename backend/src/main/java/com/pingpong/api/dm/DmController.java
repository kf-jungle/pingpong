package com.pingpong.api.dm;

import com.pingpong.api.common.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "DM")
@RestController
@RequestMapping("/api/v1")
class DmController {

    @Operation(summary = "최근 DM 목록", description = "**우선순위:** P0 · **인증:** User")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 최근 대화 순. 숨긴 DM은 제외 (제안)",
            useReturnTypeSchema = true)
    @GetMapping("/dms")
    PageResponse<DmResponse> list(
            @Parameter(description = "이전 응답의 `next_before` 값. 첫 조회에서는 생략")
                    @RequestParam(required = false)
                    String before,
            @Parameter(description = "한 번에 받을 개수. 기본값과 최댓값은 미정") @RequestParam(required = false)
                    Integer limit) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(summary = "1:1·그룹 DM 생성", description = "**우선순위:** P0 · **인증:** User")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "새 DM 생성", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "200",
            description = "같은 상대와의 기존 1:1 DM 반환",
            useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "403",
            description = "`CANNOT_MESSAGE`: 대화할 수 없는 상대가 있음. 차단 여부는 알리지 않음")
    @ApiResponse(responseCode = "404", description = "`USER_NOT_FOUND`: 없는 사용자가 있음")
    @PostMapping("/dms")
    ResponseEntity<DmResponse> create(@Valid @RequestBody CreateDmRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "DM을 목록에서 숨기기",
            description =
                    """
                    **우선순위:** P0 · **인증:** DM 참여자

                    - 요청 본문은 없다. 내 목록에서만 숨기고 대화 내용은 지우지 않는다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "숨김 완료. 응답 본문 없음")
    @PostMapping("/dms/{channel_id}/hide")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void hide(@PathVariable("channel_id") String channelId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
