package com.pingpong.api.agent;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "방 초안과 초대 문구")
@RestController
@RequestMapping("/api/v1")
class RoomDraftController {

    @Operation(
            summary = "자연어로 방 설정 초안 생성",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 사용자가 초안을 확인하고 `POST /rooms`를 호출해야 방이 만들어진다.
                    - 문장에 공개 여부가 없을 때 `private`로 두는 것은 의도하지 않은 공개를 막기 위한 제안이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "초안 생성. 방은 아직 만들지 않음",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "502", description = "`AI_FAILED`: 초안 생성 실패")
    @PostMapping("/rooms/draft")
    DraftRoomResponse draftRoom(@Valid @RequestBody DraftRoomRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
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
    @ApiResponse(responseCode = "502", description = "`AI_FAILED`: 문구 생성 실패")
    @PostMapping("/rooms/{room_id}/invite-message")
    CreateInviteMessageResponse createInviteMessage(
            @PathVariable("room_id") String roomId,
            @Valid @RequestBody CreateInviteMessageRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
