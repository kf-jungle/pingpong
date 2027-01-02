package com.pingpong.api.dm;

import com.pingpong.api.chat.MessageResponse;
import com.pingpong.api.profile.UserResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.jspecify.annotations.Nullable;

@Schema(description = "DM.")
record DmResponse(
        @NotNull @Schema(description = "DM ID. 메시지 API의 `channel_id`로 사용", example = "c_9")
                String channelId,
        @NotNull @Schema(description = "`direct`(1:1), `group`(그룹) (제안)") DmType type,
        @Nullable
                @Schema(
                        description = "그룹 이름. 1:1이거나 정하지 않았으면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                String name,
        @NotNull @Schema(description = "나를 포함한 참여자. 내가 맨 앞 (제안)") List<UserResponse> members,
        @Nullable
                @Schema(
                        description = "마지막 메시지. 없으면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                MessageResponse lastMessage) {}
