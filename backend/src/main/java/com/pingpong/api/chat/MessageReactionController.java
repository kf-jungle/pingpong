package com.pingpong.api.chat;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "반응과 고정")
@RestController
@RequestMapping("/api/v1")
class MessageReactionController {
    private final MessageActivity activity;

    MessageReactionController(MessageActivity activity) {
        this.activity = activity;
    }

    @GetMapping("/channels/{channel_id}/messages/{message_id}/reactions/{emoji}")
    @Operation(summary = "이모지 반응 참여자")
    @SecurityRequirement(name = "session")
    MessageActivity.People people(
            Authentication auth,
            @PathVariable("channel_id") String channel,
            @PathVariable("message_id") String id,
            @PathVariable String emoji,
            @RequestParam(defaultValue = "0") long after,
            @RequestParam(defaultValue = "50") int limit) {
        return activity.people(auth.getName(), channel, id, emoji, after, limit);
    }

    @Operation(
            summary = "이모지 반응 추가",
            description =
                    """
                    **우선순위:** P0 · **인증:** Channel

                    - 요청 본문은 없다. `{emoji}`는 URL 인코딩한다. 이미 반응했어도 204를 반환한다.
                    - 바뀐 개수는 WebSocket `reaction.updated`로 채널 전체에 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "추가 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 채널 접근 불가 또는 타임아웃 중")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 삭제된 메시지")
    @PutMapping("/channels/{channel_id}/messages/{message_id}/reactions/{emoji}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void addReaction(
            Authentication auth,
            @PathVariable("channel_id") String channelId,
            @PathVariable("message_id") String messageId,
            @Parameter(description = "이모지. URL 인코딩해서 보낸다", example = "👍") @PathVariable
                    String emoji) {
        activity.react(auth.getName(), channelId, messageId, emoji, true);
    }

    @Operation(
            summary = "내 이모지 반응 취소",
            description =
                    """
                    **우선순위:** P0 · **인증:** 본인

                    - 반응하지 않은 상태여도 204를 반환한다. 바뀐 개수는 WebSocket `reaction.updated`로 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "취소 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 채널 접근 불가 또는 타임아웃 중")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 삭제된 메시지")
    @DeleteMapping("/channels/{channel_id}/messages/{message_id}/reactions/{emoji}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void removeReaction(
            Authentication auth,
            @PathVariable("channel_id") String channelId,
            @PathVariable("message_id") String messageId,
            @Parameter(description = "이모지. URL 인코딩해서 보낸다", example = "👍") @PathVariable
                    String emoji) {
        activity.react(auth.getName(), channelId, messageId, emoji, false);
    }

    @Operation(summary = "고정 메시지 목록", description = "**우선순위:** P0 · **인증:** Channel")
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 고정한 메시지. 없으면 빈 배열 (제안)",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 채널에 접근할 수 없음")
    @GetMapping("/channels/{channel_id}/pins")
    MessageActivity.Pins listPins(
            Authentication auth, @PathVariable("channel_id") String channelId) {
        return activity.pins(auth.getName(), channelId);
    }

    @Operation(
            summary = "메시지 고정",
            description =
                    """
                    **우선순위:** P0 · **인증:** Owner/메시지 고정 위임/DM 참여자

                    - 요청 본문은 없다. 채널 전체에 WebSocket `pin.updated`를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "고정 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 고정 권한이 없거나 타임아웃 중")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 삭제된 메시지")
    @PutMapping("/channels/{channel_id}/messages/{message_id}/pin")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void pin(
            Authentication auth,
            @PathVariable("channel_id") String channelId,
            @PathVariable("message_id") String messageId) {
        activity.pin(auth.getName(), channelId, messageId, true);
    }

    @Operation(
            summary = "메시지 고정 해제",
            description =
                    """
                    **우선순위:** P0 · **인증:** Owner/메시지 고정 위임/DM 참여자

                    - 채널 전체에 WebSocket `pin.updated`를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "해제 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 고정 권한이 없거나 타임아웃 중")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 삭제된 메시지")
    @DeleteMapping("/channels/{channel_id}/messages/{message_id}/pin")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void unpin(
            Authentication auth,
            @PathVariable("channel_id") String channelId,
            @PathVariable("message_id") String messageId) {
        activity.pin(auth.getName(), channelId, messageId, false);
    }
}
