package com.pingpong.api.glossary;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.glossary.GlossarySetsResponse.GlossarySetResponse;
import com.pingpong.api.websocket.GlossaryAction;
import com.pingpong.api.websocket.RoomEventPublisher;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "저장한 용어집")
@RestController
@RequestMapping("/api/v1")
class GlossarySetController {

    private final GlossarySetService sets;
    private final RoomEventPublisher events;

    GlossarySetController(GlossarySetService sets, RoomEventPublisher events) {
        this.sets = sets;
        this.events = events;
    }

    @Operation(
            summary = "내 용어집과 서버 용어집 목록",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 내가 저장한 용어집과 내가 멤버인 서버의 용어집을 준다. 용어는 넣지 않고 수만 준다.
                    - `save_to`는 내가 용어집을 저장할 수 있는 서버다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @GetMapping("/glossary-sets")
    GlossarySetsResponse list(Authentication authentication) {
        return sets.list(authentication.getName());
    }

    @Operation(
            summary = "용어집에 들어 있는 용어",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 내가 저장한 용어집과 내가 멤버인 서버의 용어집을 볼 수 있다. 용어집 관리 권한은 필요하지 않다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 볼 수 없는 용어집")
    @GetMapping("/glossary-sets/{glossary_set_id}")
    GlossarySetTermsResponse terms(
            Authentication authentication, @PathVariable("glossary_set_id") String glossarySetId) {
        return sets.terms(authentication.getName(), glossarySetId);
    }

    @Operation(
            summary = "방 용어를 용어집으로 저장",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 참여 중인 방에서 지금 보이는 용어를 새 용어집으로 복사한다. 이름이 같은 용어집이 있어도 덮어쓰지 않는다.
                    - 서버 용어집은 소유자, 관리자, `manage_glossary`가 켜진 역할을 맡은 멤버만 저장한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "저장 성공", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 참여 중인 방이 아니거나 그 서버에 저장할 권한이 없음")
    @ApiResponse(responseCode = "409", description = "`ROOM_GAME_CHANGED`: 방의 게임이 그사이 바뀜")
    @ApiResponse(
            responseCode = "422",
            description = "`INVALID_REQUEST`: 이름이 비었거나 40자를 넘음, 방에 저장할 용어가 없음")
    @PostMapping("/glossary-sets")
    @ResponseStatus(HttpStatus.CREATED)
    GlossarySetResponse create(
            Authentication authentication, @Valid @RequestBody CreateGlossarySetRequest request) {
        return sets.create(authentication.getName(), request);
    }

    @Operation(
            summary = "용어집 삭제",
            description =
                    """
                    **우선순위:** P1 · **인증:** 저장한 회원 또는 용어집 관리 권한

                    - 이미 방에 불러온 용어는 그대로 남는다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "삭제 성공. 응답 본문 없음")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 서버 용어집을 지울 권한이 없음")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 볼 수 없는 용어집")
    @DeleteMapping("/glossary-sets/{glossary_set_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(
            Authentication authentication, @PathVariable("glossary_set_id") String glossarySetId) {
        sets.delete(authentication.getName(), glossarySetId);
    }

    @Operation(
            summary = "저장한 용어집을 방에 불러오기",
            description =
                    """
                    **우선순위:** P1 · **인증:** Host

                    - 용어를 방에 복사한다. 같은 말이 방에 이미 있으면 방의 것을 남긴다.
                    - 새로 넣은 용어가 있으면 방 전체에 WebSocket `glossary.updated`(`action: reload`)를 보낸다. 다음 발화부터 적용한다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "불러오기 성공", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 방장이 아님")
    @ApiResponse(
            responseCode = "404",
            description = "`NOT_FOUND`: 없거나 방장이 볼 수 없는 용어집. 로그인하지 않은 방장도 같음")
    @PostMapping("/rooms/{room_id}/glossary-sets")
    LoadGlossarySetResponse load(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant me,
            @Valid @RequestBody LoadGlossarySetRequest request,
            HttpServletRequest httpRequest) {
        var loaded = sets.load(me, request.glossarySetId(), RoomTokenService.bearer(httpRequest));
        if (loaded.added() > 0) {
            events.publishGlossaryUpdated(me.roomId(), GlossaryAction.RELOAD, null);
        }
        return loaded;
    }
}
