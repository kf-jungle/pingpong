package com.pingpong.api.glossary;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.ItemsResponse;
import com.pingpong.api.websocket.GlossaryAction;
import com.pingpong.api.websocket.RoomEventPublisher;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "방 용어집")
@RestController
@RequestMapping("/api/v1")
class RoomGlossaryController {

    private final RoomTermService roomTerms;
    private final RoomEventPublisher events;

    RoomGlossaryController(RoomTermService roomTerms, RoomEventPublisher events) {
        this.roomTerms = roomTerms;
        this.events = events;
    }

    @Operation(summary = "방 용어 목록", description = "**우선순위:** P0 · **인증:** Participant")
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(
            responseCode = "200",
            description = "조회 성공. 이 방에서 등록·교정한 용어 (제안)",
            useReturnTypeSchema = true)
    @GetMapping("/rooms/{room_id}/glossary")
    ItemsResponse<TermResponse> list(
            @PathVariable("room_id") String roomId, @AuthenticationPrincipal RoomParticipant me) {
        return new ItemsResponse<>(roomTerms.list(me));
    }

    @Operation(
            summary = "용어 등록, 오역 교정",
            description =
                    """
                    **우선순위:** P0 · **인증:** Participant

                    - 이미 등록된 용어면 보낸 언어의 번역 표현만 덮어쓴다.
                    - 방 전체에 WebSocket `glossary.updated`를 보낸다. 다음 발화부터 적용한다.
                    - 이후 확장(REST 명세서): '통역 확인 요청'으로 시작한 교정이면 P1에서 `utterance_id`도 보낸다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "201", description = "새 용어 등록", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "200", description = "기존 용어 수정", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "403",
            description = "`FORBIDDEN`: 기존 용어를 수정할 `glossary_edit` 권한이 없음")
    @ApiResponse(responseCode = "409", description = "`TERM_CONFLICT`: 화면에서 본 번역이 그사이 바뀜")
    @ApiResponse(
            responseCode = "422",
            description = "`INVALID_REQUEST`: 원래 표현이나 번역이 비었거나 너무 김, 원래 언어의 번역을 보냄")
    @PostMapping("/rooms/{room_id}/glossary")
    ResponseEntity<TermResponse> register(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant me,
            @Valid @RequestBody RegisterTermRequest request,
            HttpServletRequest httpRequest) {
        var registered = roomTerms.register(me, request, RoomTokenService.bearer(httpRequest));
        // register 가 저장을 확정하고 돌아온 뒤에 보낸다. 먼저 보내면 취소된 용어가 화면에 남을 수 있다.
        events.publishGlossaryUpdated(me.roomId(), GlossaryAction.UPSERT, registered.term());
        return ResponseEntity.status(registered.isNew() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(registered.term());
    }

    @Operation(
            summary = "용어 번역 미리 보기. 저장하지 않음",
            description =
                    """
                    **우선순위:** P0 · **인증:** Participant

                    - 저장할 때 `old_translations`를 용어 등록 API에 그대로 보낸다.
                    - `target_lang`의 표현 하나를 만든다. 생략하면 한국어 용어는 영어, 그 밖의 언어 용어는 한국어 표현을 만든다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "미리 보기 생성", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 원래 표현이나 뜻이 비었거나 너무 김")
    @ApiResponse(
            responseCode = "429",
            description = "`AI_LIMIT_REACHED`: 오늘 쓸 수 있는 AI 횟수를 다 씀. 한국 시간 자정에 다시 쓸 수 있음")
    @ApiResponse(
            responseCode = "502",
            description = "`AI_FAILED`: 번역 생성 실패. 사용자가 번역 표현을 직접 입력해 등록할 수 있음")
    @PostMapping("/rooms/{room_id}/glossary/preview")
    PreviewTermResponse preview(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant me,
            @Valid @RequestBody PreviewTermRequest request) {
        return roomTerms.preview(me, request);
    }

    @Operation(
            summary = "[P1] 등록 용어 삭제, 기본 용어로 복귀",
            description =
                    """
                    **우선순위:** P1 · **인증:** 등록자 / Host

                    - 기본 용어를 고친 것이면 기본 용어로 돌아가고, 새로 등록한 용어면 사라진다.
                    - 방 전체에 WebSocket `glossary.updated`(`action: delete`)를 보낸다. 다음 발화부터 적용한다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "204", description = "삭제 성공")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 등록자도 방장도 아님")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 이 방에 없는 용어. 이미 지웠을 때도 같음")
    @DeleteMapping("/rooms/{room_id}/glossary/{term_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant me,
            @PathVariable("term_id") String termId,
            HttpServletRequest httpRequest) {
        var deleted = roomTerms.delete(me, termId, RoomTokenService.bearer(httpRequest));
        events.publishGlossaryUpdated(me.roomId(), GlossaryAction.DELETE, deleted);
    }

    @Operation(
            summary = "[P1] 저장한 용어집을 방에 적용",
            description =
                    """
                    **우선순위:** P1 · **인증:** Host

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PostMapping("/rooms/{room_id}/glossary-sets")
    void applySet(@PathVariable("room_id") String roomId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
