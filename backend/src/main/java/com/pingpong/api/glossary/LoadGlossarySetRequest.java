package com.pingpong.api.glossary;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

record LoadGlossarySetRequest(
        @NotNull @Schema(description = "불러올 용어집 ID", example = "gs_1") String glossarySetId) {}
