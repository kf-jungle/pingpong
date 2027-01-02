package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "채널")
@RestController
@RequestMapping("/api/v1")
class ServerChannelController {
    private final ServerService servers;

    ServerChannelController(ServerService servers) {
        this.servers = servers;
    }

    @Operation(
            summary = "카테고리 생성",
            description =
                    """
                    **우선순위:** P0 · **인증:** Owner

                    - 서버 멤버에게 WebSocket `server.updated`를 보낸다. 아직 보내지 않는다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "카테고리 생성", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 서버 소유자가 아님")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 이름 규칙 위반")
    @PostMapping("/servers/{server_id}/categories")
    @ResponseStatus(HttpStatus.CREATED)
    CategoryResponse createCategory(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @Valid @RequestBody CreateCategoryRequest request) {
        return servers.createCategory(authentication.getName(), serverId, request);
    }

    @Operation(
            summary = "채널 생성",
            description =
                    """
                    **우선순위:** P0 · **인증:** Owner

                    - 서버 멤버에게 WebSocket `server.updated`를 보낸다. 아직 보내지 않는다.
                    - 이후 확장(REST 명세서): 채널 생성 (`text`, `voice`, `announcement`). P1에서 `forum`, `stage` 추가\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "채널 생성", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 서버 소유자가 아님")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 이름 규칙 위반")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없는 카테고리")
    @PostMapping("/servers/{server_id}/channels")
    @ResponseStatus(HttpStatus.CREATED)
    ChannelResponse createChannel(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @Valid @RequestBody CreateChannelRequest request) {
        return servers.createChannel(authentication.getName(), serverId, request);
    }

    @Operation(
            summary = "[P1] 채널 이름 변경",
            description =
                    """
                    **우선순위:** P1 · **인증:** 채널 관리 권한

                    - 소유자, 관리자, 채널 관리가 켜진 역할이 바꾼다. 볼 수 없는 채널은 관리 권한이 있어도 바꾸지 못한다.
                    - 통화 중인 음성 채널이면 방 이름도 바꾸고 `room.updated`를 보낸다.
                    - 읽기·쓰기 권한은 `PUT /channels/{channel_id}/permissions`에서 바꾼다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "저장한 이름", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 권한이 없거나 없는 채널")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 이름 규칙 위반")
    @PatchMapping("/channels/{channel_id}")
    UpdateChannelResponse update(
            Authentication authentication,
            @PathVariable("channel_id") String channelId,
            @Valid @RequestBody UpdateChannelRequest request) {
        return servers.renameChannel(authentication.getName(), channelId, request);
    }

    @Operation(
            summary = "[P1] 채널 삭제",
            description =
                    """
                    **우선순위:** P1 · **인증:** 채널 관리 권한

                    - 권한은 이름 변경과 같다. 채널의 글과 알림·권한 설정도 함께 지우며 되돌릴 수 없다.
                    - 통화 중인 음성 채널이면 모두 내보낸다. `participant.left`의 `reason`은 `channel_deleted`다.
                    - 초대 링크는 서버마다 있으므로 그대로 둔다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "삭제")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 권한이 없거나 없는 채널")
    @DeleteMapping("/channels/{channel_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(Authentication authentication, @PathVariable("channel_id") String channelId) {
        servers.deleteChannel(authentication.getName(), channelId);
    }
}
