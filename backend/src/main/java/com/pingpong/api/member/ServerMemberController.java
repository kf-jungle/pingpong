package com.pingpong.api.member;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "서버 멤버")
@RestController
@RequestMapping("/api/v1")
class ServerMemberController {

    @Operation(
            summary = "[P1] 멤버 목록 (역할 포함)",
            description =
                    """
                    **우선순위:** P1 · **인증:** Member

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/servers/{server_id}/members")
    void list(@PathVariable("server_id") String serverId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 역할 부여",
            description =
                    """
                    **우선순위:** P1 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PutMapping("/servers/{server_id}/members/{user_id}/roles/{role_id}")
    void assignRole(
            @PathVariable("server_id") String serverId,
            @PathVariable("user_id") String userId,
            @PathVariable("role_id") String roleId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 역할 회수",
            description =
                    """
                    **우선순위:** P1 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @DeleteMapping("/servers/{server_id}/members/{user_id}/roles/{role_id}")
    void unassignRole(
            @PathVariable("server_id") String serverId,
            @PathVariable("user_id") String userId,
            @PathVariable("role_id") String roleId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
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
