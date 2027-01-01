package com.pingpong.api.friend;

import com.pingpong.api.common.ItemsResponse;
import com.pingpong.api.profile.UserResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.security.Principal;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "차단")
@RestController
@RequestMapping("/api/v1")
class BlockController {
    private final BlockService blocks;

    BlockController(BlockService blocks) {
        this.blocks = blocks;
    }

    @Operation(summary = "차단한 사용자 목록", description = "**우선순위:** P0 · **인증:** User")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 최근에 차단한 순. `status`는 넣지 않음",
            useReturnTypeSchema = true)
    @GetMapping("/blocks")
    ItemsResponse<UserResponse> list(Principal principal) {
        return new ItemsResponse<>(blocks.list(principal.getName()));
    }

    @Operation(
            summary = "사용자 차단",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 요청 본문은 없다. 이미 차단한 사용자여도 204를 반환한다.
                    - 친구 관계와 대기 중인 친구 요청을 함께 지운다.
                    - 어느 쪽이 차단했든 서로 친구 요청과 1:1 메시지를 보낼 수 없다. 지난 대화는 읽을 수 있다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "차단 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "404", description = "`USER_NOT_FOUND`: 없는 사용자")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 자신을 차단할 수 없음")
    @PutMapping("/blocks/{user_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void block(Principal principal, @PathVariable("user_id") String userId) {
        blocks.block(principal.getName(), userId);
    }

    @Operation(
            summary = "차단 해제",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 차단하지 않은 사용자여도 204를 반환한다.
                    - 끊어진 친구 관계는 되살리지 않는다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "해제 완료. 응답 본문 없음")
    @DeleteMapping("/blocks/{user_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void unblock(Principal principal, @PathVariable("user_id") String userId) {
        blocks.unblock(principal.getName(), userId);
    }
}
