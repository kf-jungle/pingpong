package com.pingpong.api.chat;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import org.jspecify.annotations.Nullable;

record MessagePage(
        List<MessageResponse> items,
        @Nullable String nextBefore,
        @Nullable String nextAfter,
        String through,
        @Nullable @JsonInclude(JsonInclude.Include.NON_NULL) Boolean directCanWrite) {}
