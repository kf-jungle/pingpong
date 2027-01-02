package com.pingpong.api.room;

import com.pingpong.api.auth.MemberSessions;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.net.URI;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "방")
@RestController
@RequestMapping("/api/v1")
class RoomController {
    private final PartyRoomService rooms;
    private final MemberSessions sessions;
    private final String inviteBase;

    RoomController(
            PartyRoomService rooms,
            MemberSessions sessions,
            @Value("${room.web-origin:https://ping-pong.tech}") String webOrigin) {
        this.rooms = rooms;
        this.sessions = sessions;
        // 초대 링크는 요청 헤더나 API 서버 주소가 아닌 웹 화면으로 연결한다.
        URI origin = URI.create(webOrigin);
        if (!("https".equalsIgnoreCase(origin.getScheme())
                        || "http".equalsIgnoreCase(origin.getScheme()))
                || origin.getHost() == null
                || origin.getRawAuthority().endsWith(":")
                || origin.getPort() == 0
                || origin.getPort() > 65535
                || origin.getRawUserInfo() != null
                || !(origin.getRawPath().isEmpty() || origin.getRawPath().equals("/"))
                || origin.getRawQuery() != null
                || origin.getRawFragment() != null) {
            throw new IllegalArgumentException("room.web-origin은 HTTP(S) 웹 출처여야 합니다.");
        }
        this.inviteBase = origin.resolve("/i/").toString();
    }

    @Operation(
            summary = "공개 파티 목록",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 이후 확장(REST 명세서): P1에서 목록 항목에 `server`(`server_id`, `name`, `official`)를 추가한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "활성 초대 링크와 빈자리가 있는 공개 방. 결과가 없으면 `items`는 빈 배열",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`: 회원 로그인 필요")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 잘못된 필터 또는 페이지 조건")
    @GetMapping("/rooms")
    PublicRoomPage list(
            HttpServletRequest http,
            @Parameter(description = "사이드바에서 참여 중인 방과 내보내진 방을 빼고 음성 참여자를 함께 조회")
                    @RequestParam(defaultValue = "false")
                    boolean sidebar,
            @Parameter(description = "sidebar=true일 때 공개 파티 수만 조회. 페이지 조건과 함께 사용할 수 없음")
                    @RequestParam(defaultValue = "false")
                    boolean summary,
            @Parameter(description = "게임 키로 거르기") @RequestParam(required = false) String game,
            @Parameter(description = "참여자 중 한 명 이상이 말하는 언어로 거르기") @RequestParam(required = false)
                    Lang lang,
            @Parameter(description = "방 ID 내림차순. 이전 응답의 `next_before` 값 미만을 조회하며 첫 조회에서는 생략")
                    @RequestParam(required = false)
                    String before,
            @Parameter(
                            description =
                                    "한 번에 받을 개수. 현재 기본 "
                                            + PartyRoomService.DEFAULT_PAGE_SIZE
                                            + "개, 최대 "
                                            + PartyRoomService.MAX_PAGE_SIZE
                                            + "개")
                    @RequestParam(required = false)
                    Integer limit) {
        return rooms.publicRooms(
                game,
                lang,
                before,
                limit,
                sidebar ? http.getUserPrincipal().getName() : null,
                summary);
    }

    @Operation(
            summary = "파티방 생성, 초대 링크 발급",
            description =
                    """
                    **우선순위:** P0 · **인증:** 회원 또는 게스트 (12/30 MVP)

                    - 이후 확장(REST 명세서): P1에서 `server_id`(생략 가능)를 추가한다. 그 서버의 멤버만 지정할 수 있고 비공개 서버는 지정할 수 없다.\
                    """)
    @ApiResponse(responseCode = "201", description = "방 생성, 방장 입장", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "422",
            description =
                    """
                    - `CONSENT_REQUIRED`: `ai_processing` 또는 `terms_accepted`가 `false`인 경우
                    - `VOICE_SAMPLE_INVALID`: `voice_sample_id`의 녹음이 업로드되지 않았거나 내 것이 아님(제안)
                    - `INVALID_REQUEST`: 없는 게임·맵, 정원 범위 초과, 약관 동의 또는 안내 버전 누락, 잘못된 안내 버전, 요청 ID 형식 또는 내용 불일치\
                    """)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 이미 방에 참여 중이거나 기존 요청의 활성 방장이 아님")
    @ApiResponse(
            responseCode = "409",
            description =
                    "`ROOM_SESSION_CHANGED`: 재시도 전 기존 참여 상태 확인 필요. `IN_ROOM_ON_OTHER_DEVICE`: 다른 기기에서 참여 중")
    @ApiResponse(responseCode = "429", description = "`TOO_MANY_REQUESTS`: 같은 요청 처리 중")
    @PostMapping("/rooms")
    @ResponseStatus(HttpStatus.CREATED)
    CreateRoomResponse create(
            @Valid @RequestBody CreateRoomRequest request, HttpServletRequest http) {
        return rooms.create(request, () -> sessions.live(http), inviteBase);
    }

    @Operation(summary = "음성 채널 입장", description = "서버 멤버만 입장한다. 빈 채널은 처음 참여한 회원이 방장이 된다.")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "403",
            description =
                    "`FORBIDDEN`: 서버 멤버가 아니거나 이미 방에 참여 중. `ROOM_REENTRY_DENIED`: 내보내진 방에 재입장할 수 없음")
    @ApiResponse(
            responseCode = "409",
            description =
                    "`ROOM_SESSION_CHANGED`: 방 변경 또는 모집 종료. `IN_ROOM_ON_OTHER_DEVICE`: 다른 기기에서 참여 중")
    @PostMapping("/channels/{channel_id}/join")
    @ResponseStatus(HttpStatus.CREATED)
    JoinRoomResponse joinVoice(
            @PathVariable("channel_id") String channelId,
            @Valid @RequestBody VoiceEntryRequest request,
            HttpServletRequest http) {
        return rooms.joinVoice(channelId, request, () -> sessions.live(http));
    }

    @Operation(
            summary = "방 상태, 참여자, 내 설정 조회",
            description =
                    """
                    **우선순위:** P0 · **인증:** Participant

                    - 입장 직후와 재연결했을 때 호출해 화면을 맞춘다. 끊긴 동안의 WebSocket 이벤트는 다시 보내지 않는다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "401",
            description = "`ROOM_TOKEN_INVALID`: `room_token`이 없거나 무효함(만료, 퇴장, 내보내짐)")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 토큰은 남아 있지만 이미 퇴장했거나 내보내진 참여자")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 방이 없음")
    @GetMapping("/rooms/{room_id}")
    RoomDetailResponse get(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant caller) {
        return rooms.detail(caller, inviteBase);
    }

    @Operation(
            summary = "공개 범위, 게임, 맵 변경",
            description =
                    """
                    **우선순위:** P0 · **인증:** Host

                    - 바꿀 값만 보낸다. 모두 생략하거나 현재 값과 같으면 변경과 알림 없이 현재 방 정보를 반환한다.
                    - 게임이나 맵을 바꾸면 다음 발화부터 그 게임의 용어집을 쓴다. 앞 게임에서 등록한 방 용어는 지우지 않고 숨긴다. 게임만 바꾸면 맵은 비운다.
                    - 음성 채널은 `recruitment_title`로 모집을 변경한다. 모집은 다른 값과 함께 보낼 수 없다.
                    - 방 전체에 WebSocket `room.updated`를 보낸다. `private`로 바꾸면 공개 목록에서만 숨기고 기존 초대는 유지한다.
                    - 이후 확장(REST 명세서): 권한 범위(`permissions`) 변경은 P1\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "변경한 방 정보 반환", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 방장이 아님")
    @ApiResponse(responseCode = "401", description = "`ROOM_TOKEN_INVALID`: 방 토큰이 없거나 무효함")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 잘못된 공개 범위, 지원하지 않는 게임이나 맵")
    @PatchMapping("/rooms/{room_id}")
    RoomResponse update(
            @PathVariable("room_id") String roomId,
            @Valid @RequestBody UpdateRoomRequest request,
            @AuthenticationPrincipal RoomParticipant caller,
            HttpServletRequest http) {
        if (request.recruitmentTitle() != null)
            return rooms.updateRecruitment(
                    caller,
                    RoomTokenService.bearer(http),
                    request.recruitmentTitle(),
                    request.recruitmentGame());
        return rooms.update(caller, RoomTokenService.bearer(http), request);
    }

    @Operation(
            summary = "6자리 코드 발급·재발급",
            description =
                    """
                    **우선순위:** P0 · **인증:** Host

                    - 요청 본문은 없다. 다시 발급하면 이전 6자리 코드만 만료되고 초대 링크는 유지된다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "새 코드 발급", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 방장이 아님")
    @PostMapping("/rooms/{room_id}/invite-code")
    IssueInviteCodeResponse issueInviteCode(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant caller,
            HttpServletRequest request) {
        return rooms.issueCode(caller, RoomTokenService.bearer(request));
    }

    @Operation(
            summary = "파티방 퇴장",
            description =
                    """
                    **우선순위:** P0 · **인증:** Participant

                    - 방 전체에 WebSocket `participant.left`를 보낸다. 방장이 바뀌면 `room.updated`를 이어서 보낸다.
                    - 파티방은 마지막 참여자가 나가면 방과 임시 기록을 삭제한다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "204", description = "퇴장 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "401", description = "`ROOM_TOKEN_INVALID`: 방 토큰이 없거나 무효함")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 이미 퇴장한 참여자")
    @DeleteMapping("/rooms/{room_id}/participants/me")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void leave(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant caller,
            HttpServletRequest request) {
        rooms.leave(caller, RoomTokenService.bearer(request));
    }

    @Operation(
            summary = "참여자 내보내기",
            description =
                    """
                    **우선순위:** P0 · **인증:** Host

                    - 대상의 `room_token`을 무효로 하고 LiveKit 연결을 끊는다. 방 전체와 대상에게 `participant.left`(`reason: removed`)를 보낸다.
                    - 회원을 내보내면 방이 끝날 때까지 해당 계정의 재입장을 거절한다. 기존 초대는 유지되므로 로그아웃 후 유효한 초대로 게스트 입장이 가능하다.
                    - 게스트를 내보내면 초대 링크와 발급된 6자리 코드를 바꾸며, 방장은 `GET /rooms/{room_id}`로 새 코드를 확인한다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "204", description = "내보내기 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "401", description = "`ROOM_TOKEN_INVALID`: 방 토큰이 없거나 무효함")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 방장이 아니거나 자신을 지정함")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 방에 없는 참여자")
    @DeleteMapping("/rooms/{room_id}/participants/{participant_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void removeParticipant(
            @PathVariable("room_id") String roomId,
            @PathVariable("participant_id") String participantId,
            @AuthenticationPrincipal RoomParticipant caller,
            HttpServletRequest request) {
        rooms.removeParticipant(caller, RoomTokenService.bearer(request), participantId);
    }
}
