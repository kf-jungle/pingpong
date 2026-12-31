package com.pingpong.api.room;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import org.jspecify.annotations.Nullable;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@Tag(name = "방")
@RestController
@RequestMapping("/api/v1/room-sessions")
class RoomRecoveryController {
    private final RoomRecoveryService recovery;

    RoomRecoveryController(RoomRecoveryService recovery) {
        this.recovery = recovery;
    }

    @Operation(summary = "기존 세션의 현재 참여 조회", description = "게스트를 생성하거나 방 토큰을 교체하지 않는다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "세션이 없으면 no_session, 참여 중이 아니면 none",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "이 세션의 참여가 아님")
    @ApiResponse(
            responseCode = "409",
            description =
                    "`IN_ROOM_ON_OTHER_DEVICE`: 다른 기기에서 참여 중. `ROOM_SESSION_CHANGED`: 활성 참여가 여러 건")
    @ApiResponse(responseCode = "503", description = "통화 또는 참여 상태 확인 불가")
    @GetMapping("/current")
    CurrentRoomResponse current(HttpServletRequest request) {
        return CurrentUser.existing(request)
                .map(recovery::current)
                .orElseGet(() -> new CurrentRoomResponse("no_session", null));
    }

    @Operation(
            summary = "현재 참여자로 복귀",
            description = "기존 화면 또는 통화 이동은 사용자 확인이 필요하다. 참여자 ID와 설정을 유지한다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "교체한 방·통화 토큰 및 복귀 대상",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "기존 참여자의 세션이 아님")
    @ApiResponse(responseCode = "404", description = "알 수 없는 초대")
    @ApiResponse(
            responseCode = "409",
            description =
                    "`IN_ROOM_ON_OTHER_DEVICE`: 다른 기기에서 참여 중. `ROOM_SESSION_CHANGED`: 다른 방이거나 상태가 바뀜")
    @ApiResponse(responseCode = "410", description = "만료된 초대")
    @ApiResponse(responseCode = "422", description = "잘못된 입력 또는 AI 처리 동의 누락")
    @ApiResponse(responseCode = "503", description = "통화 또는 참여 상태 확인 불가")
    @PostMapping("/resume")
    ResumeRoomResponse resume(HttpServletRequest request, @RequestBody ResumeRoomRequest input) {
        var user =
                CurrentUser.existing(request)
                        .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        return recovery.resume(user, input);
    }
}

record CurrentRoomResponse(
        @Schema(
                        allowableValues = {
                            "no_session",
                            "none",
                            "ready",
                            "reconnecting",
                            "confirm_transfer",
                            "pending"
                        })
                String state,
        @JsonUnwrapped @Nullable CurrentRoomDetails details) {}

record CurrentRoomDetails(
        String roomId,
        String participantId,
        long sessionVersion,
        @Nullable Instant reconnectDeadlineAt) {}

record ResumeRoomResponse(
        String roomId,
        String participantId,
        String roomToken,
        String livekitToken,
        @Schema(allowableValues = {"room", "call"}) String resumeTarget,
        long sessionVersion) {}

record ResumeRoomRequest(
        String expectedParticipantId,
        long expectedSessionVersion,
        boolean confirmTransfer,
        @Nullable String code) {
    // Jackson의 기본 문자열·숫자 변환으로 잘못된 입력을 이동 동의로 받아들이지 않는다.
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static ResumeRoomRequest parse(JsonNode input) {
        var id = input.path("expected_participant_id");
        var version = input.path("expected_session_version");
        var confirm = input.path("confirm_transfer");
        var code = input.get("code");
        if (!id.isString()
                || id.asString().isBlank()
                || id.asString().length() > 128
                || (!version.isInt() && !version.isLong())
                || version.longValue() < 0
                || version.longValue() > 9007199254740991L
                || !confirm.isBoolean()
                || (code != null
                        && (!code.isString()
                                || !code.asString().matches("[A-Za-z0-9_-]{1,128}")))) {
            throw new IllegalArgumentException("복귀 요청 형식 오류");
        }
        return new ResumeRoomRequest(
                id.asString(),
                version.longValue(),
                confirm.asBoolean(),
                code == null ? null : code.asString());
    }
}
