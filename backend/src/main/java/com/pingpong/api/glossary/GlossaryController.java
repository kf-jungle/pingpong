package com.pingpong.api.glossary;

import com.pingpong.api.common.ItemsResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.jspecify.annotations.Nullable;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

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
}
