package com.pingpong.api.translation;

import com.pingpong.api.common.ItemsResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "메시지 번역")
@RestController
@RequestMapping("/api/v1")
class MessageTranslationController {

    private final MessageTranslationService translations;

    MessageTranslationController(MessageTranslationService translations) {
        this.translations = translations;
    }

    @Operation(
            summary = "메시지 여러 건 번역",
            description =
                    """
                    **우선순위:** P0 · **인증:** Channel

                    - 성공 여부는 HTTP 상태 코드와 메시지별 `status`를 함께 확인한다. 모든 메시지가 실패해도 200이고, 메시지마다 `failed`로 표시한다. 이 API만 부분 실패가 있다.
                    - `skipped`는 다시 요청해도 번역하지 않는 글이다. 이미 그 언어로 쓴 글, 작성자가 AI 처리에 동의하지 않은 글, 지웠거나 일반 글이 아닌 것이 여기에 든다.
                    - `limited`는 요청한 사람이 오늘 새 번역 1,000번을 다 쓴 것이다. AI를 부를 때마다 한 번 세며, 저장된 번역은 세지 않고 계속 `ok`로 준다.
                    - 한 사람이 이어 쓴 글을 함께 요청하면 AI에 한 번에 보내고 글마다 나눠 답한다.
                    - 멘션(`<@user_id>`)은 번역하지 않고 유지한다. 번역 결과는 서버가 저장해 재사용한다. 글을 고치거나 지우면 저장한 번역도 지운다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "번역 처리 완료. 일부 메시지가 실패해도 200. 요청한 순서대로 정렬한 번역 결과",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 채널에 접근할 수 없음")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 메시지 ID가 없거나 20개를 넘음")
    @PostMapping("/channels/{channel_id}/translations")
    ItemsResponse<MessageTranslationResponse> translate(
            Authentication auth,
            @PathVariable("channel_id") String channelId,
            @Valid @RequestBody TranslateMessagesRequest request) {
        return new ItemsResponse<>(
                translations.translate(
                        auth.getName(), channelId, request.messageIds(), request.lang()));
    }
}
