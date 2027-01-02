package com.pingpong.api.server;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** 서버를 만들 때 한 번만 쓴다. 여기를 고쳐도 이미 만든 서버는 바뀌지 않는다. */
enum ServerTemplate {
    @JsonProperty("empty")
    EMPTY(List.of()),
    @JsonProperty("friends")
    FRIENDS(
            List.of(
                    new Group(
                            null,
                            List.of(
                                    new Channel("일반", ChannelType.TEXT),
                                    new Channel("로비", ChannelType.VOICE))))),
    @JsonProperty("community")
    COMMUNITY(
            List.of(
                    new Group("안내", List.of(new Channel("공지", ChannelType.ANNOUNCEMENT))),
                    new Group(
                            "라운지",
                            List.of(
                                    new Channel("일반", ChannelType.TEXT),
                                    new Channel("로비", ChannelType.VOICE))),
                    new Group(
                            "파티",
                            List.of(
                                    new Channel("파티 모집", ChannelType.TEXT),
                                    new Channel("파티 1", ChannelType.VOICE)))));

    /** 카테고리 이름이 null 이면 카테고리 없이 채널만 만든다. */
    record Group(@Nullable String category, List<Channel> channels) {}

    record Channel(String name, ChannelType type) {}

    private final List<Group> groups;

    ServerTemplate(List<Group> groups) {
        this.groups = groups;
    }

    List<Group> groups() {
        return groups;
    }
}
