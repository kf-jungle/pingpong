package com.pingpong.api.call;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomParticipation;
import com.pingpong.api.room.RoomRecoveryService;
import com.pingpong.api.room.RoomSettingsService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "통화와 통역 설정")
@RestController
@RequestMapping("/api/v1")
class RoomCallController {

    private final RoomRecoveryService recovery;
    private final InterpretationQuality quality;
    private final RoomParticipation participation;
    private final RoomSettingsService settings;

    RoomCallController(
            RoomRecoveryService recovery,
            InterpretationQuality quality,
            RoomParticipation participation,
            RoomSettingsService settings) {
        this.recovery = recovery;
        this.quality = quality;
        this.participation = participation;
        this.settings = settings;
    }

    @Operation(
            summary = "LiveKit 토큰 재발급",
            description =
                    """
                    **우선순위:** P0 · **인증:** Participant

                    - 요청 본문은 없다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "새 토큰 발급", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "401",
            description = "`ROOM_TOKEN_INVALID`: `room_token`이 없거나 무효함(만료, 퇴장, 내보내짐)")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 방이 없음")
    @ApiResponse(responseCode = "422", description = "`CONSENT_REQUIRED`: AI 처리 미동의")
    @PostMapping("/rooms/{room_id}/livekit-token")
    IssueLiveKitTokenResponse issueLiveKitToken(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant me,
            HttpServletRequest request) {
        return new IssueLiveKitTokenResponse(
                recovery.issueLiveKitToken(me, RoomTokenService.bearer(request)));
    }

    @Operation(
            summary = "발화·수신 언어, 통역 설정 변경",
            description =
                    """
                    **우선순위:** P0 · **인증:** Participant

                    - 바꿀 필드만 하나 이상 보낸다. 변경한 설정은 다음 발화부터 적용한다.
                    - 발화 언어가 바뀌면 방 전체에 WebSocket `participant.updated`를 보낸다.
                    - 목소리 복제는 `PUT /rooms/{room_id}/participants/me/voice-sample`로 바꾼다.
                    - 이후 확장(REST 명세서): P2에서 `filter_mode` 추가\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "변경한 전체 설정 반환", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "401",
            description = "`ROOM_TOKEN_INVALID`: `room_token`이 없거나 무효함(만료, 퇴장, 내보내짐)")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 바꿀 필드가 없거나 지원하지 않는 언어")
    @PatchMapping("/rooms/{room_id}/participants/me/settings")
    InterpretationSettingsResponse updateMySettings(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant me,
            @Valid @RequestBody UpdateInterpretationSettingsRequest request,
            HttpServletRequest http) {
        return settings.update(me, request, RoomTokenService.bearer(http));
    }

    @Operation(
            summary = "이 방의 통역 지연 조회",
            description =
                    """
                    **우선순위:** P0 · **인증:** Participant

                    - `playback`은 말한 사람의 기기에서 말이 끝난 때부터 듣는 사람의 기기에서 들린 때까지다. 발화와 듣는 사람마다 센다.
                    - `worker_latency_*`는 워커가 통역음을 내보낸 때까지다. 청자 기기까지의 전송과 재생은 빠져 있어 실제로 들은 시간보다 짧다.
                    - 이 방에 쌓인 기록 전체를 집계한다. 판마다 나누지 않는다.
                    - 예시 숫자는 형식 설명용이며 측정 결과가 아니다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "401",
            description =
                    "`ROOM_TOKEN_INVALID`: `room_token`이 없거나 무효함(만료, 퇴장, 내보내짐). 토큰이 남아 있어도 이미 퇴장한 참여자면 거절함")
    @GetMapping("/rooms/{room_id}/metrics")
    RoomMetricsResponse getMetrics(
            @PathVariable("room_id") String roomId, @AuthenticationPrincipal RoomParticipant me) {
        // 퇴장할 때 토큰을 바로 지우지 못했을 수 있다. 이미 나간 사람은 통계를 보지 못하게 한다.
        if (!participation.isActive(roomId, me.participantId())) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
        return new RoomMetricsResponse(quality.summarize(roomId));
    }

    @Operation(
            summary = "[P2] 내 방송 시청자 목록",
            description =
                    """
                    **우선순위:** P2 · **인증:** 공유자

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/rooms/{room_id}/streams/{participant_id}/viewers")
    void listStreamViewers(
            @PathVariable("room_id") String roomId,
            @PathVariable("participant_id") String participantId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 시청 권한 회수",
            description =
                    """
                    **우선순위:** P2 · **인증:** 공유자

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @DeleteMapping("/rooms/{room_id}/streams/{participant_id}/viewers/{viewer_id}")
    void removeStreamViewer(
            @PathVariable("room_id") String roomId,
            @PathVariable("participant_id") String participantId,
            @PathVariable("viewer_id") String viewerId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
