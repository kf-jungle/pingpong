package com.pingpong.api.room;

import com.pingpong.api.common.Visibility;
import io.swagger.v3.oas.annotations.media.Schema;

record UpdateRoomRequest(
        @Schema(description = "공개 범위. `public`, `private`") Visibility visibility) {}
