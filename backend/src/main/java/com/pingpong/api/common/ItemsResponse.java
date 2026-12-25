package com.pingpong.api.common;

import jakarta.validation.constraints.NotNull;
import java.util.List;

/** 목록 응답. 배열을 그대로 반환하지 않고 items 에 담는다. */
public record ItemsResponse<T>(@NotNull List<T> items) {}
