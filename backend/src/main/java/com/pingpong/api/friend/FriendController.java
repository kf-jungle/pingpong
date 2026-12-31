package com.pingpong.api.friend;

import com.pingpong.api.common.ItemsResponse;
import com.pingpong.api.profile.UserResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "친구")
@RestController
@RequestMapping("/api/v1")
class FriendController {

    @Operation(summary = "받은·보낸 친구 요청 목록", description = "**우선순위:** P0 · **인증:** User")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @GetMapping("/friend-requests")
    FriendRequestListResponse listRequests() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "친구 요청 보내기",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 상대에게 WebSocket `friend.requested`를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "친구 요청 생성", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "403",
            description = "`CANNOT_MESSAGE`: 상대에게 요청할 수 없음. 차단 여부는 알리지 않음")
    @ApiResponse(responseCode = "404", description = "`USER_NOT_FOUND`: 닉네임과 식별번호가 일치하는 사용자가 없음")
    @ApiResponse(responseCode = "409", description = "`ALREADY_FRIENDS`: 이미 친구임")
    @PostMapping("/friend-requests")
    @ResponseStatus(HttpStatus.CREATED)
    FriendRequestResponse sendRequest(@Valid @RequestBody SendFriendRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "친구 요청 수락",
            description =
                    """
                    **우선순위:** P0 · **인증:** 수신자

                    - 요청 본문은 없다. 두 사용자에게 WebSocket `friend.updated`(`state: added`)를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "새 친구 정보 반환", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 이미 처리한 요청")
    @PostMapping("/friend-requests/{request_id}/accept")
    UserResponse acceptRequest(@PathVariable("request_id") String requestId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "친구 요청 거절",
            description =
                    """
                    **우선순위:** P0 · **인증:** 수신자

                    - 요청 본문은 없다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "거절 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 이미 처리한 요청")
    @PostMapping("/friend-requests/{request_id}/decline")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void declineRequest(@PathVariable("request_id") String requestId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(summary = "친구 목록", description = "**우선순위:** P0 · **인증:** User")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 친구. `status`를 포함 (제안)",
            useReturnTypeSchema = true)
    @GetMapping("/friends")
    ItemsResponse<UserResponse> list() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "친구 삭제",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 두 사용자에게 WebSocket `friend.updated`(`state: removed`)를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "삭제 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 친구가 아님")
    @DeleteMapping("/friends/{user_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable("user_id") String userId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "친구를 현재 방으로 초대",
            description =
                    """
                    **우선순위:** P0 · **인증:** Participant(User)

                    - 1:1 DM에 ROOM_INVITE를 저장하고 커밋 후 message.created로 전달한다. 초대 코드는 포함하지 않는다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "204", description = "초대 전송. 응답 본문 없음")
    @ApiResponse(responseCode = "403", description = "`CANNOT_MESSAGE`: 초대할 수 없는 상대. 차단 여부는 알리지 않음")
    @ApiResponse(responseCode = "404", description = "`USER_NOT_FOUND`: 없는 사용자")
    @PostMapping("/rooms/{room_id}/friend-invites")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void inviteToRoom(
            @PathVariable("room_id") String roomId,
            @Valid @RequestBody InviteFriendRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
