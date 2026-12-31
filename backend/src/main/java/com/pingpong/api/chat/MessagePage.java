package com.pingpong.api.chat;

import java.util.List;
import org.jspecify.annotations.Nullable;

record MessagePage(
        List<MessageResponse> items,
        @Nullable String nextBefore,
        @Nullable String nextAfter,
        String through) {}
