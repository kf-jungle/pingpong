package com.pingpong.api.server;

import com.pingpong.api.room.JoinRoomRequest;
import com.pingpong.api.room.JoinRoomResponse;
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
import org.springframework.web.server.ResponseStatusException;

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
            summary = "[P1] 채널 이름·설정 수정",
            description =
                    """
                    **우선순위:** P1 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PatchMapping("/channels/{channel_id}")
    void update(@PathVariable("channel_id") String channelId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 채널 삭제, 채널 초대 만료",
            description =
                    """
                    **우선순위:** P1 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @DeleteMapping("/channels/{channel_id}")
    void delete(@PathVariable("channel_id") String channelId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "음성 채널 입장",
            description =
                    """
                    **우선순위:** P0 · **인증:** Member

                    - 입장한 뒤에는 파티방과 같은 `/rooms/{room_id}` API를 쓴다.
                    - 서버 멤버에게 WebSocket `voice.updated`를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "참여자 생성, 토큰 발급", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 서버 멤버가 아님")
    @ApiResponse(
            responseCode = "422",
            description =
                    """
                    - `CONSENT_REQUIRED`: `ai_processing`이 `false`인 경우
                    - `VOICE_SAMPLE_INVALID`: `voice_sample_id`의 녹음이 업로드되지 않았거나 내 것이 아님(제안)
                    - `INVALID_REQUEST`: 음성 채널이 아님\
                    """)
    @PostMapping("/channels/{channel_id}/join")
    @ResponseStatus(HttpStatus.CREATED)
    JoinRoomResponse joinVoice(
            @PathVariable("channel_id") String channelId,
            @Valid @RequestBody JoinRoomRequest request) {
        request.consents().requireAiProcessing();
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
