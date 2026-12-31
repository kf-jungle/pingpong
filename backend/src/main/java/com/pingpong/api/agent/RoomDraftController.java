package com.pingpong.api.agent;

import com.pingpong.api.auth.RoomParticipant;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "방 초안과 초대 문구")
@RestController
@RequestMapping("/api/v1")
class RoomDraftController {

    private final RoomDraftService drafts;

    RoomDraftController(RoomDraftService drafts) {
        this.drafts = drafts;
    }

    @Operation(
            summary = "자연어로 방 설정 초안 생성",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 사용자가 초안을 확인하고 `POST /rooms`를 호출해야 방이 만들어진다.
                    - 문장에 없는 값은 `null`이다. 화면이 기본값을 채우고 따로 묶어 보여 준다. 공개 여부의 기본값은 의도하지 않은 공개를 막게 `private`다.
                    - 티어, 게임 서버, 게임 방식처럼 칸이 없는 조건은 `name`에 남긴다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "초안 생성. 방은 아직 만들지 않음",
            useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "422",
            description =
                    "`CONSENT_REQUIRED`: 계정의 AI 처리 동의가 꺼져 있거나 아직 동의하지 않음. `PATCH /me`로 동의한 뒤 다시 요청")
    @ApiResponse(
            responseCode = "429",
            description = "`AI_LIMIT_REACHED`: 오늘 쓸 수 있는 AI 횟수를 다 씀. 한국 시간 자정에 다시 쓸 수 있음")
    @ApiResponse(responseCode = "502", description = "`AI_FAILED`: 초안 생성 실패")
    @PostMapping("/rooms/draft")
    DraftRoomResponse draftRoom(
            Authentication authentication, @Valid @RequestBody DraftRoomRequest request) {
        return drafts.draft(authentication.getName(), request.text());
    }

    @Operation(
            summary = "초대 문구 번역 생성",
            description =
                    """
                    **우선순위:** P0 · **인증:** Participant

                    - 방 이름과 게임은 서버가 `room_id`로 조회한다. 초대 링크는 화면에서 문구 뒤에 붙인다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "문구 생성", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "429",
            description = "`AI_LIMIT_REACHED`: 오늘 쓸 수 있는 AI 횟수를 다 씀. 한국 시간 자정에 다시 쓸 수 있음")
    @ApiResponse(responseCode = "502", description = "`AI_FAILED`: 문구 생성 실패")
    @PostMapping("/rooms/{room_id}/invite-message")
    CreateInviteMessageResponse createInviteMessage(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant me,
            @Valid @RequestBody CreateInviteMessageRequest request) {
        return drafts.inviteMessage(me, request.lang(), request.tone());
    }
}
