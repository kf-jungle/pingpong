package com.pingpong.api.member;

import com.pingpong.api.server.ChannelPermissionRequest;
import com.pingpong.api.server.ChannelPermissionResponse;
import com.pingpong.api.server.ChannelPermissionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "역할과 권한")
@RestController
@RequestMapping(ChannelPermissionController.PATH)
@SecurityRequirement(name = "session")
@ConditionalOnProperty(name = ChannelPermissionController.ENABLED, havingValue = "true")
class ChannelPermissionController {
    static final String PATH = "/api/v1/channels/{channel_id}/permissions";
    static final String ENABLED = "pingpong.channel-permissions.enabled";
    private final ChannelPermissionService service;

    ChannelPermissionController(ChannelPermissionService service) {
        this.service = service;
    }

    @Operation(summary = "[P1] 소유자의 문자·공지·음성 채널 권한 조회")
    @ApiResponse(
            responseCode = "200",
            description = "현재 설정과 교체에 필요한 버전",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`")
    @GetMapping
    ChannelPermissionResponse get(
            Authentication auth, @PathVariable("channel_id") String channelId) {
        return service.get(auth.getName(), channelId);
    }

    @Operation(
            summary = "[P1] 소유자의 문자·공지·음성 채널 권한 교체 또는 초기화",
            description =
                    "replace는 operation, version, is_private, rules를 모두 보낸다. reset은 operation과 version만 보낸다. 음성 채널은 read 규칙만 받고, 읽을 수 있으면 들어갈 수 있다. 통화 중에 읽기 권한을 잃은 사람은 저장하는 순간 내보낸다.")
    @ApiResponse(responseCode = "200", description = "저장 후 설정과 버전", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`")
    @ApiResponse(responseCode = "409", description = "`CHANNEL_PERMISSIONS_CHANGED`")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`")
    @PutMapping
    ChannelPermissionResponse put(
            Authentication auth,
            @PathVariable("channel_id") String channelId,
            @RequestBody ChannelPermissionRequest request) {
        return service.update(auth.getName(), channelId, request);
    }
}

// PP-105가 서버 목록을 필터링하기 전에는 요청 본문을 해석하거나 설정을 노출하지 않는다.
@Tag(name = "역할과 권한")
@RestController
@RequestMapping(ChannelPermissionController.PATH)
@SecurityRequirement(name = "session")
@ConditionalOnProperty(
        name = ChannelPermissionController.ENABLED,
        havingValue = "false",
        matchIfMissing = true)
class DisabledChannelPermissionController {
    @Operation(summary = "[P1] 채널 권한 조회 (비활성)")
    @ApiResponse(responseCode = "501", description = "채널 권한 설정 비활성")
    @GetMapping
    void get(@PathVariable("channel_id") String channelId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(summary = "[P1] 채널 권한 수정 (비활성)")
    @ApiResponse(responseCode = "501", description = "채널 권한 설정 비활성")
    @PutMapping
    void put(@PathVariable("channel_id") String channelId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
