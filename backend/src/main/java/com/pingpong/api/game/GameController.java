package com.pingpong.api.game;

import com.pingpong.api.common.ItemsResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "게임")
@RestController
@RequestMapping("/api/v1")
class GameController {

    @Operation(summary = "지원 게임·맵 목록", description = "**우선순위:** P0 · **인증:** Public")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 지원 게임 (제안)",
            useReturnTypeSchema = true)
    @GetMapping("/games")
    ItemsResponse<GameResponse> list() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 미등록 게임의 용어 팩 연결, 부족한 용어 초안 생성",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 방장이 확인하고 고친 뒤 `POST /rooms`에 `game_draft`로 보낸다. 확정한 초안은 그 방에만 적용하고, 공용 용어집에는 자동으로 넣지 않는다.
                    - AI가 실패하거나 늦으면 `packs`는 `["COMMON"]`, `terms`는 빈 배열이다. 방은 그대로 열 수 있다.
                    - 이미 등록된 게임의 다른 이름이면 새로 만들지 않고 `game` 값을 돌려준다.
                    - 설계 후보다. 필수 여부와 상태 코드는 구현할 때 정한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 상태 코드 미정", useReturnTypeSchema = true)
    @PostMapping("/games/drafts")
    CreateGameDraftResponse createDraft(@Valid @RequestBody CreateGameDraftRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
