package com.pingpong.api.common;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** 나누어 조회하는 목록 응답. */
public record PageResponse<T>(
        @NotNull List<T> items,
        @Nullable
                @Schema(
                        description = "다음 조회에 `before`로 보낼 값. 마지막 페이지면 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                String nextBefore) {}
