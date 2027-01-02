package com.pingpong.api.server;

import com.pingpong.api.common.ItemsResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "서버 초대")
@RestController
@RequestMapping("/api/v1")
class ServerInviteController {
    private final ServerInviteService invites;
    private final URI inviteBase;

    ServerInviteController(
            ServerInviteService invites,
            // 주소 형식은 RoomController가 시작할 때 확인한다.
            @Value("${room.web-origin:https://ping-pong.tech}") String webOrigin) {
        this.invites = invites;
        this.inviteBase = URI.create(webOrigin).resolve("/s/");
    }

    @Operation(summary = "유효한 초대 링크 목록", description = "**우선순위:** P0 · **인증:** 초대 권한")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "만든 순서로 정렬한 유효한 초대 링크",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 초대할 권한이 없음")
    @GetMapping("/servers/{server_id}/invites")
    ItemsResponse<ServerInviteResponse> list(
            Authentication authentication, @PathVariable("server_id") String serverId) {
        return new ItemsResponse<>(
                invites.list(authentication.getName(), serverId).stream()
                        .map(this::response)
                        .toList());
    }

    @Operation(
            summary = "서버 초대 링크 생성",
            description =
                    """
                    **우선순위:** P0 · **인증:** 초대 권한

                    - 한 사람은 서버마다 링크를 하나만 둔다. 새로 만들면 내가 만든 앞 링크는 만료된다.
                    - 모든 멤버가 만든다. 서버의 `members_can_invite`가 `false`이면 소유자, 관리자,
                      `create_invites`가 켜진 역할을 맡은 멤버만 만든다.
                    - 만든 사람이 초대할 권한을 잃으면 그 링크도 만료된 것으로 다룬다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "초대 링크 생성", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 기간이 없거나 정한 값이 아님")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 초대할 권한이 없음")
    @PostMapping("/servers/{server_id}/invites")
    @ResponseStatus(HttpStatus.CREATED)
    ServerInviteResponse create(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @Valid @RequestBody CreateServerInviteRequest request) {
        return response(invites.create(authentication.getName(), serverId, request.expiresIn()));
    }

    @Operation(summary = "서버 초대 링크 만료", description = "**우선순위:** P0 · **인증:** 생성자/Owner")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "만료 완료. 이미 만료된 링크도 같은 응답. 본문 없음")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 만든 사람도 서버 소유자도 아님")
    @ApiResponse(responseCode = "404", description = "`INVITE_NOT_FOUND`: 없는 코드")
    @DeleteMapping("/servers/{server_id}/invites/{code}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @Parameter(description = "서버 초대 코드", example = "Qm4Zt8") @PathVariable String code) {
        invites.delete(authentication.getName(), serverId, code);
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
        return invites.preview(code);
    }

    @Operation(
            summary = "초대로 서버 가입",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 초대 화면을 연 회원을 함께 보낸다. 규칙이 있는 서버는 읽고 동의한 `rules_version`도 보낸다.
                    - 이전 웹은 본문 없이 보낸다. 규칙이 없는 서버만 그대로 가입한다.
                    - 이미 멤버이면 규칙을 확인하지 않는다. WebSocket `server.updated`는 서버 멤버용 연결이 생기면 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "서버 가입", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "200", description = "이미 가입한 서버 반환", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "404", description = "`INVITE_NOT_FOUND`: 없는 코드")
    @ApiResponse(responseCode = "410", description = "`INVITE_EXPIRED`: 만료된 코드")
    @ApiResponse(
            responseCode = "403",
            description = "`FORBIDDEN`: 초대 화면을 연 회원과 로그인한 회원이 다름, `SERVER_BANNED`: 이 서버에서 차단됨")
    @ApiResponse(
            responseCode = "409",
            description = "`SERVER_RULES_NOT_AGREED`: 규칙에 동의하지 않았거나 그사이 규칙이 바뀜")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 본문에 회원 ID 누락")
    @PostMapping("/server-invites/{code}/join")
    ResponseEntity<ServerResponse> join(
            Authentication authentication,
            @Parameter(description = "서버 초대 코드", example = "Qm4Zt8") @PathVariable String code,
            @Nullable @Valid @RequestBody(required = false) JoinServerRequest request) {
        if (request != null) request.requireSentBy(authentication.getName());
        var joined =
                invites.join(
                        authentication.getName(),
                        code,
                        request == null ? null : request.rulesVersion());
        return ResponseEntity.status(joined.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(joined.server());
    }

    private ServerInviteResponse response(ServerInviteService.Invite invite) {
        return new ServerInviteResponse(
                invite.code(),
                inviteBase + invite.code(),
                invite.createdBy(),
                invite.expiresAt(),
                invite.canDelete());
    }
}
