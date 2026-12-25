package com.pingpong.api.chat;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "GIF와 스티커")
@RestController
@RequestMapping("/api/v1")
class StickerController {

    @Operation(
            summary = "[P1] GIF 검색 (외부 서비스 중계)",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/gifs/search")
    void searchGifs() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 스티커 목록",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/stickers")
    void listStickers() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
