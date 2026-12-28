package com.pingpong.api.room;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@Tag(name = "방")
@RestController
class RoomCallStateController {
    private final RoomCallStateService service;

    RoomCallStateController(RoomCallStateService service) {
        this.service = service;
    }

    @Operation(summary = "내 통화 연결 확인 또는 방 대기 전환", description = "통화만 종료해도 방 참여자와 권한은 유지한다.")
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "확인된 상태 및 변경 번호", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "방 토큰이 교체됐거나 퇴장한 참여자")
    @ApiResponse(responseCode = "409", description = "연결 ID 또는 변경 번호 불일치")
    @ApiResponse(responseCode = "422", description = "잘못된 요청 또는 AI 처리 동의 누락")
    @ApiResponse(responseCode = "503", description = "통화 또는 참여 상태 확인 불가")
    @PutMapping("/api/v1/rooms/{room_id}/participants/me/call")
    RoomCallStateResponse put(
            @AuthenticationPrincipal RoomParticipant me,
            @PathVariable("room_id") String roomId,
            HttpServletRequest http,
            @RequestBody RoomCallStateRequest request) {
        return service.update(me, RoomTokenService.bearer(http), request);
    }
}

record RoomCallStateRequest(
        @Schema(allowableValues = {"call", "room"}) String target,
        @Schema(minimum = "0", maximum = "9007199254740991") long expectedSessionVersion,
        @Schema(description = "본인의 LiveKit 연결 SID") String participantSid) {
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static RoomCallStateRequest parse(JsonNode input) {
        var target = input.path("target");
        var sid = input.path("participant_sid");
        var version = input.path("expected_session_version");
        if (!target.isString()
                || !("call".equals(target.asString()) || "room".equals(target.asString()))
                || !sid.isString()
                || sid.asString().isBlank()
                || sid.asString().length() > 128
                || (!version.isInt() && !version.isLong())
                || version.longValue() < 0
                || version.longValue() > 9007199254740991L) {
            throw new IllegalArgumentException("통화 상태 요청 형식 오류");
        }
        return new RoomCallStateRequest(target.asString(), version.longValue(), sid.asString());
    }
}

record RoomCallStateResponse(
        @Schema(allowableValues = {"call", "room"}) String target, long sessionVersion) {}
