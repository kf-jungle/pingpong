package com.pingpong.api.consent;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "동의")
@RestController
@RequestMapping("/api/v1")
class RoomConsentController {

    @Operation(
            summary = "동의 항목 변경",
            description =
                    """
                    **우선순위:** P0 · **인증:** Participant

                    - PUT이므로 세 항목을 모두 보낸다.
                    - 통화 중 필수 동의를 철회할 때의 처리는 미정이다. `docs/api/p0/README.md` "팀 확인이 필요한 항목" 10번 참고.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "200", description = "변경한 전체 동의 상태 반환", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "422", description = "`CONSENT_REQUIRED`: 필수 동의 항목을 `false`로 보냄")
    @PutMapping("/rooms/{room_id}/participants/me/consents")
    Consents update(@PathVariable("room_id") String roomId, @Valid @RequestBody Consents request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
