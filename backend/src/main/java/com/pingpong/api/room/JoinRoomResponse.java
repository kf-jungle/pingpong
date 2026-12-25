package com.pingpong.api.room;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "입장 응답. 토큰은 로그에 남기지 않는다.")
public record JoinRoomResponse(
        @NotNull @Schema(description = "방 ID. 이후 `/rooms/{room_id}` API에 사용", example = "r_7")
                String roomId,
        @NotNull @Schema(description = "이 방에서 쓰는 내 참여자 ID", example = "p_1") String participantId,
        @NotNull
                @Schema(
                        description = "방 안 API 인증 토큰. `Authorization: Bearer`로 전송",
                        example = "<room_token>")
                String roomToken,
        @NotNull @Schema(description = "LiveKit 연결 토큰", example = "<livekit_token>")
                String livekitToken) {}
