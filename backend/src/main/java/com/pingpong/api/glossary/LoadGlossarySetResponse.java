package com.pingpong.api.glossary;

import io.swagger.v3.oas.annotations.media.Schema;

record LoadGlossarySetResponse(
        @Schema(description = "방에 새로 넣은 용어 수. 숨긴 용어도 센다", example = "10") int added,
        @Schema(description = "방에 이미 있어 그대로 둔 용어 수", example = "2") int kept,
        @Schema(description = "새로 넣었지만 다른 게임의 용어라 지금은 보이지 않는 수", example = "0") int hidden) {}
