package com.pingpong.api.room;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "기능별 허용 범위. 값은 `host`, `all`")
public record RoomPermissions(
        @NotNull @Schema(description = "6자리 코드를 볼 수 있는 범위") PermissionScope roomCodeView,
        @NotNull @Schema(description = "기존 용어를 수정할 수 있는 범위") PermissionScope glossaryEdit) {}
