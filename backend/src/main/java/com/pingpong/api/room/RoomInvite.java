package com.pingpong.api.room;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.jspecify.annotations.Nullable;

@Schema(description = "초대 정보. `room_code_view` 권한이 있는 참여자(기본은 방장)에게만 포함")
record RoomInvite(
        @NotNull @Schema(description = "초대 링크", example = "https://<서비스 주소>/i/k7Qx2m")
                String inviteUrl,
        @Nullable
                @Pattern(regexp = "^\\d{6}$")
                @Schema(
                        description = "현재 유효한 6자리 코드. 발급 전이면 `null`",
                        example = "482913",
                        requiredMode = RequiredMode.REQUIRED)
                String roomCode) {}
