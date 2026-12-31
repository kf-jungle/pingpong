package com.pingpong.api.friend;

import com.pingpong.api.auth.RoomParticipant;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "친구")
@RestController
class FriendInviteController {
    private final FriendInviteService invites;

    FriendInviteController(FriendInviteService invites) {
        this.invites = invites;
    }

    @Operation(summary = "친구를 현재 방으로 초대", description = "회원으로 참여 중인 방에서만 친구를 초대한다.")
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "204", description = "초대 전송. 응답 본문 없음")
    @ApiResponse(responseCode = "401", description = "`ROOM_TOKEN_INVALID`: 방 인증 실패")
    @ApiResponse(
            responseCode = "403",
            description = "`FORBIDDEN`: 회원 참여자 아님, `CANNOT_MESSAGE`: 초대 불가")
    @ApiResponse(responseCode = "404", description = "`USER_NOT_FOUND`: 없는 사용자")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 잘못된 입력 또는 요청 ID 재사용")
    @ApiResponse(responseCode = "501", description = "DM 전송 연동 전에는 초대를 저장하지 않음")
    @PostMapping("/api/v1/rooms/{room_id}/friend-invites")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void inviteToRoom(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant caller,
            @Valid @RequestBody InviteFriendRequest request) {
        invites.send(caller, request);
    }
}
