package com.pingpong.api.dm;

import com.pingpong.api.common.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.security.Principal;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "DM")
@RestController
@RequestMapping("/api/v1")
class DmController {
    private final DmService dms;

    DmController(DmService dms) {
        this.dms = dms;
    }

    @Operation(summary = "최근 DM 목록", description = "**우선순위:** P0 · **인증:** User")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 마지막 글이 늦은 순. 숨긴 뒤 새 글이 없는 DM은 제외",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 잘못된 `before` 또는 `limit`")
    @GetMapping("/dms")
    PageResponse<DmResponse> list(
            Principal principal,
            @Parameter(description = "이전 응답의 `next_before` 값. 첫 조회에서는 생략")
                    @RequestParam(required = false)
                    String before,
            @Parameter(description = "한 번에 받을 개수. 1~100개, 기본 20개") @RequestParam(required = false)
                    Integer limit) {
        return dms.list(principal.getName(), before, limit);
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
    @ApiResponse(
            responseCode = "422",
            description = "`INVALID_REQUEST`: 빈 목록, 본인 포함, 중복, 나를 포함해 10명 초과 또는 잘못된 이름")
    @PostMapping("/dms")
    ResponseEntity<DmResponse> create(
            Principal principal, @Valid @RequestBody CreateDmRequest request) {
        var opened = dms.open(principal.getName(), request.userIds(), request.name());
        return ResponseEntity.status(opened.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(opened.dm());
    }

    @Operation(
            summary = "DM을 목록에서 숨기기",
            description =
                    """
                    **우선순위:** P0 · **인증:** DM 참여자

                    - 요청 본문은 없다. 내 목록에서만 숨기고 대화 내용은 지우지 않는다.
                    - 새 글이 오거나 같은 상대와 1:1 DM을 다시 열면 목록에 다시 보인다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "숨김 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 참여자가 아니거나 없는 DM")
    @PostMapping("/dms/{channel_id}/hide")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void hide(Principal principal, @PathVariable("channel_id") String channelId) {
        dms.hide(principal.getName(), channelId);
    }

    @Operation(summary = "DM 한 건 조회", description = "**우선순위:** P0 · **인증:** DM 참여자")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 목록에서 숨긴 대화도 준다",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 참여자가 아니거나 없는 DM")
    @GetMapping("/dms/{channel_id}")
    DmResponse get(Principal principal, @PathVariable("channel_id") String channelId) {
        return dms.get(principal.getName(), channelId);
    }

    @Operation(summary = "그룹 이름 변경", description = "**우선순위:** P0 · **인증:** DM 참여자")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "변경 완료", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 참여자가 아니거나 없는 DM")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 1:1 DM 또는 잘못된 이름")
    @PatchMapping("/dms/{channel_id}")
    DmResponse rename(
            Principal principal,
            @PathVariable("channel_id") String channelId,
            @RequestBody RenameDmRequest request) {
        return dms.rename(principal.getName(), channelId, request.name());
    }

    @Operation(
            summary = "그룹 참여자 추가",
            description =
                    """
                    **우선순위:** P0 · **인증:** DM 참여자

                    - 이미 참여 중인 사람은 그대로 둔다. 한 명이라도 거절되면 아무도 추가하지 않는다.
                    - 새로 들어온 사람도 지난 대화를 처음부터 읽는다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "추가 완료", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "403",
            description = "`FORBIDDEN`: 참여자가 아니거나 없는 DM. `CANNOT_MESSAGE`: 연락할 수 없는 상대가 있음")
    @ApiResponse(responseCode = "404", description = "`USER_NOT_FOUND`: 없는 사용자가 있음")
    @ApiResponse(
            responseCode = "422",
            description = "`INVALID_REQUEST`: 1:1 DM, 빈 목록, 본인 포함, 중복 또는 추가한 뒤 10명 초과")
    @PostMapping("/dms/{channel_id}/members")
    DmResponse addMembers(
            Principal principal,
            @PathVariable("channel_id") String channelId,
            @Valid @RequestBody AddDmMembersRequest request) {
        return dms.addMembers(principal.getName(), channelId, request.userIds());
    }

    @Operation(
            summary = "그룹에서 나가기",
            description =
                    """
                    **우선순위:** P0 · **인증:** DM 참여자

                    - 지난 대화를 읽을 수 없게 된다. 쓴 글은 남은 사람에게 계속 보인다.
                    - 마지막 참여자가 나가면 대화방과 글을 지운다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "나가기 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 참여자가 아니거나 없는 DM")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 1:1 DM")
    @DeleteMapping("/dms/{channel_id}/members/me")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void leave(Principal principal, @PathVariable("channel_id") String channelId) {
        dms.leave(principal.getName(), channelId);
    }
}
