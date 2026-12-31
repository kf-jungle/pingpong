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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "서버 멤버")
@RestController
@RequestMapping("/api/v1")
class ServerMemberController {

    private final ServerMemberService members;

    ServerMemberController(ServerMemberService members) {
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
            summary = "[P2] 타임아웃 적용",
            description =
                    """
                    **우선순위:** P2 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PutMapping("/servers/{server_id}/members/{user_id}/timeout")
    void setTimeout(
            @PathVariable("server_id") String serverId, @PathVariable("user_id") String userId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 타임아웃 해제",
            description =
                    """
                    **우선순위:** P2 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @DeleteMapping("/servers/{server_id}/members/{user_id}/timeout")
    void clearTimeout(
            @PathVariable("server_id") String serverId, @PathVariable("user_id") String userId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 서버에서 강제 퇴장",
            description =
                    """
                    **우선순위:** P2 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @DeleteMapping("/servers/{server_id}/members/{user_id}")
    void kick(@PathVariable("server_id") String serverId, @PathVariable("user_id") String userId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 차단 목록",
            description =
                    """
                    **우선순위:** P2 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/servers/{server_id}/bans")
    void listBans(@PathVariable("server_id") String serverId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 서버 차단",
            description =
                    """
                    **우선순위:** P2 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PutMapping("/servers/{server_id}/bans/{user_id}")
    void ban(@PathVariable("server_id") String serverId, @PathVariable("user_id") String userId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 서버 차단 해제",
            description =
                    """
                    **우선순위:** P2 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @DeleteMapping("/servers/{server_id}/bans/{user_id}")
    void unban(@PathVariable("server_id") String serverId, @PathVariable("user_id") String userId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
