package com.pingpong.api.call;

import com.pingpong.api.room.JoinRoomRequest;
import com.pingpong.api.room.JoinRoomResponse;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "1:1 통화")
@RestController
@RequestMapping("/api/v1")
class DirectCallController {

    @Operation(
            summary = "1:1 음성 통화 발신",
            description =
                    """
                    **우선순위:** P0 · **인증:** DM 참여자

                    - 상대에게 WebSocket `call.incoming`을 보낸다.
                    - 발신을 취소하거나 통화를 끝낼 때는 `DELETE /rooms/{room_id}/participants/me`를 쓴다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "통화방 생성, 발신자 입장", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "403",
            description = "`CANNOT_MESSAGE`: 상대에게 연락할 수 없음. 차단 여부는 알리지 않음")
    @ApiResponse(
            responseCode = "422",
            description =
                    """
                    - `CONSENT_REQUIRED`: 발화 시 `ai_processing` 또는 `voice_use` 미동의
                    - `VOICE_SAMPLE_INVALID`: 샘플 사용에 동의했지만 `voice_sample_id`의 녹음이 업로드되지 않았거나 내 것이 아님(제안)
                    - `INVALID_REQUEST`: 그룹 DM에서 발신함\
                    """)
    @PostMapping("/dms/{channel_id}/call")
    @ResponseStatus(HttpStatus.CREATED)
    JoinRoomResponse call(
            @PathVariable("channel_id") String channelId,
            @Valid @RequestBody JoinRoomRequest request) {
        request.consents().validateFor(false);
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "1:1 통화 수락",
            description =
                    """
                    **우선순위:** P0 · **인증:** 수신자

                    - 발신자에게 WebSocket `call.accepted`를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "수신자 입장", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "410", description = "`CALL_ENDED`: 발신자가 끊었거나 응답 시간이 지남")
    @ApiResponse(
            responseCode = "422",
            description =
                    """
                    - `CONSENT_REQUIRED`: 발화 시 `ai_processing` 또는 `voice_use` 미동의
                    - `VOICE_SAMPLE_INVALID`: 샘플 사용에 동의했지만 `voice_sample_id`의 녹음이 업로드되지 않았거나 내 것이 아님(제안)\
                    """)
    @PostMapping("/calls/{room_id}/accept")
    @ResponseStatus(HttpStatus.CREATED)
    JoinRoomResponse accept(
            @PathVariable("room_id") String roomId, @Valid @RequestBody JoinRoomRequest request) {
        request.consents().validateFor(false);
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "1:1 통화 거절",
            description =
                    """
                    **우선순위:** P0 · **인증:** 수신자

                    - 요청 본문은 없다. 발신자에게 WebSocket `call.ended`(`reason: declined`)를 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "거절 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "410", description = "`CALL_ENDED`: 이미 끝난 통화")
    @PostMapping("/calls/{room_id}/decline")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void decline(@PathVariable("room_id") String roomId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
