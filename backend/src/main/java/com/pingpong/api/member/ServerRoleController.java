package com.pingpong.api.member;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "역할과 권한")
@RestController
@RequestMapping("/api/v1")
class ServerRoleController {

    private final ServerRoleService roles;

    ServerRoleController(ServerRoleService roles) {
        this.roles = roles;
    }

    @Operation(summary = "[P1] 역할 목록", description = "멤버가 서버의 사용자 정의 역할을 높은 순으로 조회한다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "사용자 정의 역할 목록")
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 멤버 아님")
    @GetMapping("/servers/{server_id}/roles")
    ServerRolesResponse list(
            Authentication authentication, @PathVariable("server_id") String serverId) {
        return roles.list(authentication.getName(), serverId);
    }

    @Operation(
            summary = "[P1] 역할 생성",
            description = "소유자가 이름, 색상과 멤버 관리, 채널 관리, 초대하기, 용어집 관리 권한을 지정한다. 새 역할은 맨 아래에 추가한다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "생성한 역할")
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 소유자 아님")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`")
    @PostMapping("/servers/{server_id}/roles")
    @ResponseStatus(HttpStatus.CREATED)
    ServerRoleResponse create(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @RequestBody CreateServerRoleRequest input) {
        return roles.create(authentication.getName(), serverId, input);
    }

    @Operation(
            summary = "[P1] 역할 수정, 순서 변경",
            description = "소유자가 한 가지 이상 변경한다. 1이 최상위이며 겸임한 역할의 관리 권한은 합산한다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "수정한 역할")
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 소유자 아님")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 역할 없음")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`")
    @PatchMapping("/servers/{server_id}/roles/{role_id}")
    ServerRoleResponse update(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @PathVariable("role_id") String roleId,
            @RequestBody UpdateServerRoleRequest input) {
        return roles.update(authentication.getName(), serverId, roleId, input);
    }

    @Operation(summary = "[P1] 역할 삭제", description = "소유자가 사용자 정의 역할과 해당 배정을 함께 삭제한다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "삭제 성공")
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 소유자 아님")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 역할 없음")
    @DeleteMapping("/servers/{server_id}/roles/{role_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @PathVariable("role_id") String roleId) {
        roles.delete(authentication.getName(), serverId, roleId);
    }

    @Operation(
            summary = "[P1] 채널 접근 권한 조회",
            description =
                    """
                    **우선순위:** P1 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/channels/{channel_id}/permissions")
    void getChannelPermissions(@PathVariable("channel_id") String channelId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 역할·사용자별 읽기, 쓰기, 접속, 발언 권한 설정",
            description =
                    """
                    **우선순위:** P1 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PutMapping("/channels/{channel_id}/permissions")
    void updateChannelPermissions(@PathVariable("channel_id") String channelId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
