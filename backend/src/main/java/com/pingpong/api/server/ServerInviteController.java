package com.pingpong.api.server;

import com.pingpong.api.common.ItemsResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "서버 초대")
@RestController
@RequestMapping("/api/v1")
class ServerInviteController {

    @Operation(summary = "유효한 초대 링크 목록", description = "**우선순위:** P0 · **인증:** Member")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 만료되지 않은 초대 링크 (제안)",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 서버 멤버가 아님")
    @GetMapping("/servers/{server_id}/invites")
    ItemsResponse<ServerInviteResponse> list(@PathVariable("server_id") String serverId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "서버 초대 링크 생성",
            description =
                    """
                    **우선순위:** P0 · **인증:** Member

                    - 요청 본문은 없다. 만료 기한을 고르는 기능은 명세서에 없어 넣지 않았다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "초대 링크 생성", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 서버 멤버가 아님")
    @PostMapping("/servers/{server_id}/invites")
    @ResponseStatus(HttpStatus.CREATED)
    ServerInviteResponse create(@PathVariable("server_id") String serverId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(summary = "서버 초대 링크 만료", description = "**우선순위:** P0 · **인증:** 생성자/Owner")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "만료 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 만든 사람도 서버 소유자도 아님")
    @ApiResponse(responseCode = "404", description = "`INVITE_NOT_FOUND`: 없는 코드")
    @DeleteMapping("/servers/{server_id}/invites/{code}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(
            @PathVariable("server_id") String serverId,
            @Parameter(description = "서버 초대 코드", example = "Qm4Zt8") @PathVariable String code) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "서버 초대 정보 조회",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - 로그인 없이 조회하므로 멤버 정보는 넣지 않는다. 필드 이름은 P1 공개 서버 목록과 맞췄다.\
                    """)
    @ApiResponse(responseCode = "200", description = "유효한 초대", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "404", description = "`INVITE_NOT_FOUND`: 없는 코드")
    @ApiResponse(responseCode = "410", description = "`INVITE_EXPIRED`: 만료된 코드")
    @GetMapping("/server-invites/{code}")
    ServerInvitePreviewResponse get(
            @Parameter(description = "서버 초대 코드", example = "Qm4Zt8") @PathVariable String code) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "초대로 서버 가입",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 요청 본문은 없다. 서버 멤버에게 WebSocket `server.updated`를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "서버 가입", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "200", description = "이미 가입한 서버 반환", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "404", description = "`INVITE_NOT_FOUND`: 없는 코드")
    @ApiResponse(responseCode = "410", description = "`INVITE_EXPIRED`: 만료된 코드")
    @PostMapping("/server-invites/{code}/join")
    ResponseEntity<ServerResponse> join(
            @Parameter(description = "서버 초대 코드", example = "Qm4Zt8") @PathVariable String code) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
