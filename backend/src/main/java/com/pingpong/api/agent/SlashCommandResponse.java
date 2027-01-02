package com.pingpong.api.agent;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;

@Schema(description = "슬래시 명령 하나.")
record SlashCommandResponse(
        @NotNull @Schema(description = "명령 이름", example = "set_volume") String command,
        @NotNull @Schema(description = "`/` 뒤에 적는 이름. 언어 코드마다 하나") Map<Lang, String> names,
        @Nullable
                @Schema(
                        description = "이름 뒤에 적는 값의 예. 없으면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                Map<Lang, String> usage,
        @NotNull @Schema(description = "방 안에서만 쓸 수 있는지") Boolean inRoomOnly,
        @NotNull @Schema(description = "방장만 쓸 수 있는지") Boolean hostOnly) {

    @Schema(description = "지금 쓸 수 있는 슬래시 명령.")
    record All(@NotNull List<SlashCommandResponse> commands) {}
}
