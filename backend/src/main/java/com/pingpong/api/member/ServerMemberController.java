package com.pingpong.api.member;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "서버 멤버")
@RestController
@RequestMapping("/api/v1")
class ServerMemberController {

    private final ServerMemberService members;

    private final ServerModerationService moderation;

    ServerMemberController(ServerMemberService members, ServerModerationService moderation) {
        this.moderation = moderation;
        this.members = members;
    }

    @Operation(summary = "[P1] 멤버 목록 (역할 포함)", description = "서버 멤버만 최신 명단과 역할을 조회할 수 있다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "소유자를 먼저 표시한 멤버 목록")
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 서버 멤버가 아님")
    @GetMapping("/servers/{server_id}/members")
    ServerMembersResponse list(
            Authentication authentication, @PathVariable("server_id") String serverId) {
        return members.list(authentication.getName(), serverId);
    }

    @Operation(
            summary = "[P1] 역할 지정",
            description = "서버 소유자만 다른 멤버에게 적용한다. role_id는 admin 또는 같은 서버의 사용자 정의 역할 ID다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "이미 같은 상태여도 성공")
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 소유자가 아니거나 소유자 자신을 지정")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 멤버 또는 역할 없음")
    @PutMapping("/servers/{server_id}/members/{user_id}/roles/{role_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void assignRole(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @PathVariable("user_id") String userId,
            @PathVariable("role_id") String roleId) {
        members.setRole(authentication.getName(), serverId, userId, roleId, true);
    }

    @Operation(
            summary = "[P1] 역할 회수",
            description = "서버 소유자만 다른 멤버에게 적용한다. role_id는 admin 또는 같은 서버의 사용자 정의 역할 ID다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "이미 같은 상태여도 성공")
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 소유자가 아니거나 소유자 자신을 지정")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 멤버 또는 역할 없음")
    @DeleteMapping("/servers/{server_id}/members/{user_id}/roles/{role_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void unassignRole(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @PathVariable("user_id") String userId,
            @PathVariable("role_id") String roleId) {
        members.setRole(authentication.getName(), serverId, userId, roleId, false);
    }

    @Operation(
            summary = "[P2] 차단 목록",
            description = "소유자 또는 제재를 위임받은 멤버가 해제 가능 여부와 함께 조회한다. 사유는 공개하지 않는다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "최근 차단 순 목록")
    @ApiResponse(responseCode = "401", description = "LOGIN_REQUIRED")
    @ApiResponse(responseCode = "403", description = "FORBIDDEN")
    @GetMapping("/servers/{server_id}/bans")
    ServerBansResponse listBans(
            Authentication authentication, @PathVariable("server_id") String serverId) {
        return moderation.listBans(authentication.getName(), serverId);
    }

    @Operation(
            summary = "[P2] 타임아웃 적용",
            description =
                    "expected_user_id, request_id 필수. duration_seconds 필수, reason 선택. 기간은 현재 시각부터 재설정한다. "
                            + "화면에 타임아웃이 있었으면 expected_timeout_until로 그 종료 시각을 보낸다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "성공 또는 동일 요청 재전달")
    @ApiResponse(responseCode = "401", description = "LOGIN_REQUIRED")
    @ApiResponse(responseCode = "403", description = "FORBIDDEN")
    @ApiResponse(responseCode = "409", description = "MODERATION_CONFLICT")
    @ApiResponse(responseCode = "422", description = "INVALID_REQUEST")
    @PutMapping("/servers/{server_id}/members/{user_id}/timeout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void setTimeout(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @PathVariable("user_id") String userId,
            @RequestBody ModerationRequest request) {
        moderation.apply(
                authentication.getName(),
                serverId,
                userId,
                ModerationRequest.Action.TIMEOUT,
                request);
    }

    @Operation(
            summary = "[P2] 타임아웃 해제",
            description =
                    "expected_user_id, request_id, expected_timeout_until 필수. 확인한 활성 타임아웃만 해제한다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "성공 또는 동일 요청 재전달")
    @ApiResponse(responseCode = "401", description = "LOGIN_REQUIRED")
    @ApiResponse(responseCode = "403", description = "FORBIDDEN")
    @ApiResponse(responseCode = "409", description = "MODERATION_CONFLICT")
    @ApiResponse(responseCode = "422", description = "INVALID_REQUEST")
    @DeleteMapping("/servers/{server_id}/members/{user_id}/timeout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void clearTimeout(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @PathVariable("user_id") String userId,
            @RequestBody ModerationRequest request) {
        moderation.apply(
                authentication.getName(),
                serverId,
                userId,
                ModerationRequest.Action.CLEAR_TIMEOUT,
                request);
    }

    @Operation(
            summary = "[P2] 서버에서 강제 퇴장",
            description = "expected_user_id, request_id 필수. reason 선택. 멤버와 역할 배정을 제거한다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "성공 또는 동일 요청 재전달")
    @ApiResponse(responseCode = "401", description = "LOGIN_REQUIRED")
    @ApiResponse(responseCode = "403", description = "FORBIDDEN")
    @ApiResponse(responseCode = "409", description = "MODERATION_CONFLICT")
    @ApiResponse(responseCode = "422", description = "INVALID_REQUEST")
    @DeleteMapping("/servers/{server_id}/members/{user_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void kick(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @PathVariable("user_id") String userId,
            @RequestBody ModerationRequest request) {
        moderation.apply(
                authentication.getName(), serverId, userId, ModerationRequest.Action.KICK, request);
    }

    @Operation(
            summary = "[P2] 서버 차단",
            description = "expected_user_id, request_id 필수. reason 필수. 역할을 보존하고 타임아웃을 종료한다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "성공 또는 동일 요청 재전달")
    @ApiResponse(responseCode = "401", description = "LOGIN_REQUIRED")
    @ApiResponse(responseCode = "403", description = "FORBIDDEN")
    @ApiResponse(responseCode = "409", description = "MODERATION_CONFLICT")
    @ApiResponse(responseCode = "422", description = "INVALID_REQUEST")
    @PutMapping("/servers/{server_id}/bans/{user_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void ban(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @PathVariable("user_id") String userId,
            @RequestBody ModerationRequest request) {
        moderation.apply(
                authentication.getName(), serverId, userId, ModerationRequest.Action.BAN, request);
    }

    @Operation(
            summary = "[P2] 서버 차단 해제",
            description =
                    "expected_user_id, request_id, expected_banned_at 필수. reason 필수. 확인한 차단만 풀고 현존 역할 범위만 복원한다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "성공 또는 동일 요청 재전달")
    @ApiResponse(responseCode = "401", description = "LOGIN_REQUIRED")
    @ApiResponse(responseCode = "403", description = "FORBIDDEN")
    @ApiResponse(responseCode = "409", description = "MODERATION_CONFLICT")
    @ApiResponse(responseCode = "422", description = "INVALID_REQUEST")
    @DeleteMapping("/servers/{server_id}/bans/{user_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void unban(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @PathVariable("user_id") String userId,
            @RequestBody ModerationRequest request) {
        moderation.apply(
                authentication.getName(),
                serverId,
                userId,
                ModerationRequest.Action.UNBAN,
                request);
    }

    @Operation(
            summary = "[P2] 서버 나가기",
            description = "expected_user_id, request_id 필수. 소유자와 차단된 회원은 나갈 수 없다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "성공 또는 동일 요청 재전달")
    @ApiResponse(responseCode = "401", description = "LOGIN_REQUIRED")
    @ApiResponse(responseCode = "403", description = "FORBIDDEN")
    @ApiResponse(responseCode = "409", description = "MODERATION_CONFLICT")
    @ApiResponse(responseCode = "422", description = "INVALID_REQUEST")
    @DeleteMapping("/servers/{server_id}/members/me")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void leave(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @RequestBody ModerationRequest request) {
        moderation.apply(
                authentication.getName(),
                serverId,
                authentication.getName(),
                ModerationRequest.Action.LEAVE,
                request);
    }
}
