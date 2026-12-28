package com.pingpong.api.consent;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "동의")
@RestController
@RequestMapping("/api/v1")
class RoomConsentController {
    private final RoomConsentService service;

    private final RoomConsentSync sync;

    RoomConsentController(RoomConsentService service, RoomConsentSync sync) {
        this.sync = sync;
        this.service = service;
    }

    @Operation(
            summary = "동의 항목 변경",
            description =
                    """
                    **우선순위:** P0 · **인증:** Participant

                    - 세 항목을 모두 보낸다.
                    - 통화 중 필수 동의를 철회할 때의 처리는 미정이다. `docs/api/p0/README.md` "팀 확인이 필요한 항목" 10번 참고.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "변경한 전체 동의 상태 반환", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "`ROOM_TOKEN_INVALID`: 유효한 참여자가 아님")
    @ApiResponse(responseCode = "422", description = "`CONSENT_REQUIRED`: `ai_processing` 미동의")
    @PutMapping("/rooms/{room_id}/participants/me/consents")
    Consents update(
            @AuthenticationPrincipal RoomParticipant participant,
            @Valid @RequestBody Consents request,
            HttpServletRequest http) {
        var saved = service.update(participant, request, RoomTokenService.bearer(http));
        // 저장 트랜잭션의 연결을 반납한 뒤 동기화한다. 중간에 종료해도 DB에 재시도 시각이 남는다.
        sync.sendPending(participant.participantId());
        return saved;
    }
}
