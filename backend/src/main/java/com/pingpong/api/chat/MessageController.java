package com.pingpong.api.chat;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "메시지")
@RestController
@RequestMapping("/api/v1")
class MessageController {
    private final MessageService messages;

    MessageController(MessageService messages) {
        this.messages = messages;
    }

    @Operation(
            summary = "메시지 목록",
            description =
                    """
                    **우선순위:** P0 · **인증:** Channel

                    - WebSocket이 끊긴 동안 놓친 메시지를 채울 때도 이 API를 쓴다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 메시지가 없으면 `items`는 빈 배열. 기본 최신순, after 조회는 순번 오름차순",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 채널에 접근할 수 없음")
    @GetMapping("/channels/{channel_id}/messages")
    MessagePage list(
            Authentication auth,
            @Parameter(description = "누락 조회를 시작할 순번. 이 순번은 제외") @RequestParam(required = false)
                    String after,
            @Parameter(description = "누락 조회의 고정 상한 순번. after와 함께 사용")
                    @RequestParam(required = false)
                    String through,
            @PathVariable("channel_id") String channelId,
            @Parameter(description = "이전 응답의 `next_before` 값. 첫 조회에서는 생략")
                    @RequestParam(required = false)
                    String before,
            @Parameter(description = "한 번에 받을 개수. 기본값 50, 최대 100") @RequestParam(required = false)
                    Integer limit,
            @Parameter(description = "원문에 연결된 한 단계 답글만 조회")
                    @RequestParam(name = "thread_root_id", required = false)
                    String threadRootId,
            @RequestParam(name = "include_threads", defaultValue = "false")
                    boolean includeThreads) {
        return messages.list(
                auth.getName(),
                channelId,
                before,
                after,
                through,
                limit,
                threadRootId,
                includeThreads);
    }

    @org.springframework.web.bind.annotation.PutMapping(
            "/channels/{channel_id}/messages/{message_id}/share")
    MessageResponse share(
            Authentication auth,
            @PathVariable("channel_id") String channel,
            @PathVariable("message_id") String id) {
        return messages.share(auth.getName(), channel, id);
    }

    @Operation(
            summary = "메시지 전송",
            description =
                    """
                    **우선순위:** P0 · **인증:** Channel

                    - 채널 전체에 WebSocket `message.created`를 보내고, 멘션한 사용자에게 `mention.created`를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "메시지 생성", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "200",
            description = "같은 `client_message_id`로 이미 만든 메시지 반환",
            useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "403",
            description =
                    """
                    - `FORBIDDEN`: 없는 채널, DM 비참여자 또는 공지 채널 등 쓰기 권한이 없음
                    - `CANNOT_MESSAGE`: DM 참여자가 상대에게 보낼 수 없음. 차단 방향은 알리지 않음\
                    """)
    @ApiResponse(responseCode = "413", description = "`FILE_TOO_LARGE`: 실제 업로드된 파일이 크기 한도 초과")
    @ApiResponse(
            responseCode = "422",
            description = "`INVALID_REQUEST`: 본문 또는 요청 ID 오류, 같은 ID에 다른 내용, 미지원 첨부 또는 잘못된 공유 옵션")
    @PostMapping("/channels/{channel_id}/messages")
    ResponseEntity<MessageResponse> send(
            Authentication auth,
            @PathVariable("channel_id") String channelId,
            @Valid @RequestBody SendMessageRequest request) {
        var result = messages.send(auth.getName(), channelId, request);
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(result.message());
    }

    @Operation(
            summary = "텍스트 메시지 수정",
            description =
                    """
                    **우선순위:** P0 · **인증:** 작성자

                    - 채널 전체에 WebSocket `message.updated`를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "수정한 메시지 반환", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "403",
            description = "`FORBIDDEN`: 작성자 또는 쓰기 권한 확인 실패, `CANNOT_MESSAGE`: DM 전송 제한")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 공백 또는 4천 자 초과")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 삭제된 메시지")
    @PatchMapping("/channels/{channel_id}/messages/{message_id}")
    MessageResponse update(
            Authentication auth,
            @PathVariable("channel_id") String channelId,
            @PathVariable("message_id") String messageId,
            @Valid @RequestBody UpdateMessageRequest request) {
        return messages.edit(auth.getName(), channelId, messageId, request.text());
    }

    @Operation(
            summary = "텍스트 메시지 삭제",
            description =
                    """
                    **우선순위:** P0 · **인증:** 작성자/서버 소유자/메시지 관리 위임자

                    - 위임자는 동급·하위 작성자 글만 삭제할 수 있다. 서버 소유자의 글은 보호한다.
                    - 현재 채널 열람자에게 WebSocket `message.deleted`를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "삭제 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 읽기 또는 삭제 권한 없음")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 이미 삭제된 메시지")
    @DeleteMapping("/channels/{channel_id}/messages/{message_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(
            Authentication auth,
            @PathVariable("channel_id") String channelId,
            @PathVariable("message_id") String messageId) {
        messages.delete(auth.getName(), channelId, messageId);
    }

    @Operation(
            summary = "[P1] 메시지 검색 (q, author, channel, 기간)",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 기간으로도 거른다. 기간 파라미터의 이름은 미정이다.
                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/messages/search")
    void search(
            @Parameter(description = "이름만 정해졌고 필수 여부는 미정") @RequestParam(required = false) String q,
            @Parameter(description = "이름만 정해졌고 필수 여부는 미정") @RequestParam(required = false)
                    String author,
            @Parameter(description = "이름만 정해졌고 필수 여부는 미정") @RequestParam(required = false)
                    String channel) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 메시지 일괄 삭제",
            description =
                    """
                    **우선순위:** P2 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PostMapping("/channels/{channel_id}/messages/bulk-delete")
    void bulkDelete(@PathVariable("channel_id") String channelId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
