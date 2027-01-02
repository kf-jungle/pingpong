package com.pingpong.api.room;

import org.jspecify.annotations.Nullable;

public record VoiceChannel(
        String serverId,
        String channelId,
        @Nullable String recruitmentTitle,
        @Nullable String recruitmentGame) {}
