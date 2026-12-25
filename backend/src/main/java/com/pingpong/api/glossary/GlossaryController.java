package com.pingpong.api.glossary;

import com.pingpong.api.common.ItemsResponse;
import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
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

    @Operation(
            summary = "기본 용어 검색",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - 기본 용어는 참여자가 등록한 것이 아니므로 `term_id`와 `created_by`를 넣지 않는다.\
                    """)
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 결과가 없으면 `items`는 빈 배열. 기본 용어 (제안)",
            useReturnTypeSchema = true)
    @GetMapping("/glossary")
    ItemsResponse<GlossaryTermResponse> search(
            @Parameter(description = "검색어") @RequestParam(required = false) String q,
            @Parameter(description = "게임 키") @RequestParam(required = false) String game,
            @Parameter(description = "맵 키") @RequestParam(required = false) String map,
            @Parameter(description = "검색할 언어") @RequestParam(required = false) Lang lang) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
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
