package com.pingpong.api.auth;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "로그인")
@RestController
class GuestSessionController {

    // 첫 응답에 쿠키가 실리므로, 방을 만들면서 세션까지 만들면 응답을 잃었을 때 재시도를 같은 사람으로 알아볼 수 없다.
    // 게스트 방 생성을 닫을 때 화면의 호출과 함께 지운다. 서버만 지우면 화면이 204를 못 받아 방을 못 만든다(PP-48).
    @Operation(
            summary = "방 만들기 전 게스트 세션 발급",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - 게스트는 `POST /rooms`를 부르기 전에 한 번 부른다. 이미 세션이 있거나 로그인한 회원이면 그대로 둔다.
                    - 12/30 발표의 게스트 방 생성용이다.\
                    """)
    @ApiResponse(responseCode = "204", description = "응답 본문 없음. 게스트에게 세션이 없었으면 `Set-Cookie`로 발급")
    @PostMapping("/api/v1/guest-sessions")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void create(HttpServletRequest request) {
        CurrentUser.of(request);
    }
}
