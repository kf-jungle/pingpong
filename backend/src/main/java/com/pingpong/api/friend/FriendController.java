package com.pingpong.api.friend;

import com.pingpong.api.common.ItemsResponse;
import com.pingpong.api.profile.Presence;
import com.pingpong.api.profile.UserResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.security.Principal;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "친구")
@RestController
@RequestMapping("/api/v1")
class FriendController {
    private final FriendService friends;
    // FriendService에서 부르면 개인 소켓의 DM 권한 확인과 서로 의존하게 된다.
    private final Presence presence;

    FriendController(FriendService friends, Presence presence) {
        this.friends = friends;
        this.presence = presence;
    }

    @Operation(summary = "받은·보낸 친구 요청 목록", description = "**우선순위:** P0 · **인증:** User")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @GetMapping("/friend-requests")
    FriendRequestListResponse listRequests(Principal principal) {
        return friends.requests(principal.getName());
    }

    @Operation(
            summary = "친구 요청 보내기",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 이미 보낸 요청은 재사용하고 반대 방향의 요청은 수락한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "201",
            description = "친구 요청 생성",
            content = @Content(schema = @Schema(implementation = FriendRequestResponse.class)))
    @ApiResponse(
            responseCode = "200",
            description = "기존 요청 반환 또는 자동 수락한 친구 정보",
            content =
                    @Content(
                            schema =
                                    @Schema(
                                            oneOf = {
                                                FriendRequestResponse.class,
                                                UserResponse.class
                                            })))
    @ApiResponse(
            responseCode = "403",
            description = "`CANNOT_MESSAGE`: 상대에게 요청할 수 없음. 차단 여부는 알리지 않음")
    @ApiResponse(responseCode = "404", description = "`USER_NOT_FOUND`: 닉네임과 식별번호가 일치하는 사용자가 없음")
    @ApiResponse(responseCode = "409", description = "`ALREADY_FRIENDS`: 이미 친구임")
    @PostMapping("/friend-requests")
    ResponseEntity<?> sendRequest(
            Principal principal, @Valid @RequestBody SendFriendRequest request) {
        return switch (friends.send(principal.getName(), request)) {
            case FriendService.Pending pending ->
                    ResponseEntity.status(pending.created() ? HttpStatus.CREATED : HttpStatus.OK)
                            .body(pending.request());
            case FriendService.Accepted accepted -> ResponseEntity.ok(accepted.friend());
        };
    }

    @Operation(
            summary = "친구 요청 수락",
            description =
                    """
                    **우선순위:** P0 · **인증:** 수신자

                    - 요청 본문은 없다. 수락하면 두 사용자가 친구가 된다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "새 친구 정보 반환", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 이미 처리한 요청")
    @PostMapping("/friend-requests/{request_id}/accept")
    UserResponse acceptRequest(Principal principal, @PathVariable("request_id") String requestId) {
        return friends.accept(principal.getName(), requestId);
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
    void declineRequest(Principal principal, @PathVariable("request_id") String requestId) {
        friends.decline(principal.getName(), requestId);
    }

    @Operation(summary = "친구 목록", description = "**우선순위:** P0 · **인증:** User")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. `status`는 지금 보이는 활동 상태",
            useReturnTypeSchema = true)
    @GetMapping("/friends")
    ItemsResponse<UserResponse> list(Principal principal) {
        return new ItemsResponse<>(
                friends.list(principal.getName()).stream()
                        .map(friend -> friend.withStatus(presence.of(friend.userId())))
                        .toList());
    }

    @Operation(
            summary = "친구 삭제",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 삭제하면 양쪽 친구 목록에서 사라진다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "삭제 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 친구가 아님")
    @DeleteMapping("/friends/{user_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(Principal principal, @PathVariable("user_id") String userId) {
        friends.delete(principal.getName(), userId);
    }
}
