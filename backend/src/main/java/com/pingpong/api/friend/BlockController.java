package com.pingpong.api.friend;

import com.pingpong.api.common.ItemsResponse;
import com.pingpong.api.profile.UserResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "차단")
@RestController
@RequestMapping("/api/v1")
class BlockController {

    @Operation(summary = "차단한 사용자 목록", description = "**우선순위:** P0 · **인증:** User")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 차단한 사용자. `status`는 넣지 않음 (제안)",
            useReturnTypeSchema = true)
    @GetMapping("/blocks")
    ItemsResponse<UserResponse> list() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "사용자 차단",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 요청 본문은 없다. 이미 차단한 사용자여도 204를 반환한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "차단 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "404", description = "`USER_NOT_FOUND`: 없는 사용자")
    @PutMapping("/blocks/{user_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void block(@PathVariable("user_id") String userId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "차단 해제",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 차단하지 않은 사용자여도 204를 반환한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "해제 완료. 응답 본문 없음")
    @DeleteMapping("/blocks/{user_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void unblock(@PathVariable("user_id") String userId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
