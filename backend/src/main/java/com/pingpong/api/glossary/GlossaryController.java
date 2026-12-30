package com.pingpong.api.glossary;

import com.pingpong.api.common.ItemsResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "기본 용어")
@RestController
@RequestMapping("/api/v1")
class GlossaryController {

    private final DefaultTerms defaultTerms;

    GlossaryController(DefaultTerms defaultTerms) {
        this.defaultTerms = defaultTerms;
    }

    @Operation(
            summary = "게임의 기본 용어 목록",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - 그 게임의 용어를 한 번에 모두 준다. 검색은 화면이 받은 목록 안에서 한다.
                    - 같은 말이 여러 범위에 있으면 가장 좁은 범위의 용어만 준다. 워커가 쓰는 용어와 같다.
                    - 기본 용어는 참여자가 등록한 것이 아니므로 `term_id`와 `created_by`를 넣지 않는다.\
                    """)
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 등록된 용어가 없는 게임이면 `items`는 빈 배열",
            useReturnTypeSchema = true)
    @GetMapping("/glossary")
    ItemsResponse<GlossaryTermResponse> list(
            @Parameter(description = "게임 키", example = "pubg") @RequestParam String game,
            @Parameter(description = "맵 키. 생략하면 그 게임의 모든 맵 용어를 넣는다", example = "erangel")
                    @RequestParam(required = false)
                    @Nullable String map) {
        return new ItemsResponse<>(defaultTerms.list(game, map));
    }

    @Operation(
            summary = "[P1] 내 용어집·공유받은 용어집 목록",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/glossary-sets")
    void listSets() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 방 용어를 용어집으로 저장",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PostMapping("/glossary-sets")
    void createSet() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
