package com.pingpong.api.translation;

import com.pingpong.api.common.ItemsResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "메시지 번역")
@RestController
@RequestMapping("/api/v1")
class MessageTranslationController {

    @Operation(
            summary = "메시지 여러 건 번역",
            description =
                    """
                    **우선순위:** P0 · **인증:** Channel

                    - 성공 여부는 HTTP 상태 코드와 메시지별 `status`를 함께 확인한다. 모든 메시지가 실패해도 200이고, 메시지마다 `failed`로 표시한다. 이 API만 부분 실패가 있다.
                    - 멘션(`<@user_id>`)은 번역하지 않고 유지한다. 번역 결과는 서버가 저장해 재사용한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "번역 처리 완료. 일부 메시지가 실패해도 200. 요청한 순서대로 정렬한 번역 결과 (제안)",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 채널에 접근할 수 없음")
    @PostMapping("/channels/{channel_id}/translations")
    ItemsResponse<MessageTranslationResponse> translate(
            @PathVariable("channel_id") String channelId,
            @Valid @RequestBody TranslateMessagesRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
