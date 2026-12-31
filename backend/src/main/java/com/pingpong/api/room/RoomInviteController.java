package com.pingpong.api.room;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.MemberSessions;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "초대로 입장")
@RestController
@RequestMapping("/api/v1")
class RoomInviteController {
    private final PartyRoomService rooms;
    private final MemberSessions sessions;

    RoomInviteController(PartyRoomService rooms, MemberSessions sessions) {
        this.rooms = rooms;
        this.sessions = sessions;
    }

    @Operation(
            summary = "초대 정보 조회",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - `{code}`에는 링크 코드와 6자리 코드를 모두 쓸 수 있다.
                    - 로그인 없이 조회하므로 참여자 닉네임과 ID는 넣지 않는다.
                    - 만석인 방에서도 내보낸 계정에는 403을, 다른 사용자에게는 200을 반환한다. 화면은 `participants`와 `capacity`를 비교해 안내하고, `ROOM_FULL`은 입장 요청에서 반환한다.\
                    """)
    @ApiResponse(responseCode = "200", description = "유효한 초대", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "403",
            description = "`ROOM_REENTRY_DENIED`: 방장이 내보낸 계정으로 같은 방의 초대 조회")
    @ApiResponse(responseCode = "404", description = "`INVITE_NOT_FOUND`: 없는 코드")
    @ApiResponse(responseCode = "410", description = "`INVITE_EXPIRED`: 만료된 초대, 종료된 방")
    @ApiResponse(responseCode = "429", description = "`TOO_MANY_REQUESTS`: 짧은 시간에 너무 많이 조회함")
    @GetMapping("/invites/{code}")
    RoomSummaryResponse get(
            @Parameter(description = "초대 코드. 링크 코드와 6자리 코드를 모두 쓸 수 있다", example = "k7Qx2m")
                    @PathVariable
                    String code,
            HttpServletRequest http) {
        var preview = rooms.preview(code, CurrentUser.existing(http).orElse(null));
        CurrentUser.of(http);
        return preview;
    }

    @Operation(
            summary = "초대로 방 입장",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - 방 전체에 WebSocket `participant.joined`를 보낸다.
                    - 목소리 복제가 끝나기를 기다리지 않고 입장한다. 준비되기 전에는 기본 음성을 쓰고, 진행 상태는 WebSocket `voice_clone.status`로 알린다.\
                    """)
    @ApiResponse(responseCode = "201", description = "참여자 생성, 토큰 발급", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "403",
            description =
                    """
                    - `ROOM_REENTRY_DENIED`: 방장이 내보낸 계정으로 같은 방에 재입장 시도
                    - `FORBIDDEN`: 중복 참여 또는 기존 요청의 활성 본인이 아님\
                    """)
    @ApiResponse(responseCode = "404", description = "`INVITE_NOT_FOUND`: 없는 코드")
    @ApiResponse(
            responseCode = "409",
            description =
                    """
                    - `ROOM_FULL`: 정원이 참
                    - `ROOM_SESSION_CHANGED`: 재시도 전 기존 참여 상태 확인 필요
                    - `IN_ROOM_ON_OTHER_DEVICE`: 회원이 다른 기기에서 방에 참여 중\
                    """)
    @ApiResponse(responseCode = "410", description = "`INVITE_EXPIRED`: 만료된 초대, 종료된 방")
    @ApiResponse(
            responseCode = "422",
            description =
                    """
                    - `INVALID_REQUEST`: 약관 동의 또는 안내 버전 누락, 잘못된 안내 버전, 요청 ID 형식 또는 내용 불일치
                    - `CONSENT_REQUIRED`: `ai_processing` 또는 `terms_accepted`가 `false`인 경우
                    - `VOICE_SAMPLE_INVALID`: `voice_sample_id`의 녹음이 업로드되지 않았거나 내 것이 아님(제안)\
                    """)
    @ApiResponse(responseCode = "429", description = "`TOO_MANY_REQUESTS`: 짧은 시간에 너무 많이 시도함")
    @PostMapping("/invites/{code}/join")
    @ResponseStatus(HttpStatus.CREATED)
    JoinRoomResponse join(
            @Parameter(description = "초대 코드. 링크 코드와 6자리 코드를 모두 쓸 수 있다", example = "k7Qx2m")
                    @PathVariable
                    String code,
            @Valid @RequestBody JoinByInviteRequest request,
            HttpServletRequest http) {
        return rooms.join(
                code,
                request,
                allowNewGuest ->
                        allowNewGuest
                                ? sessions.live(http)
                                : CurrentUser.existing(http).orElse(null));
    }
}
