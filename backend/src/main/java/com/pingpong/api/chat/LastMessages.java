package com.pingpong.api.chat;

import java.util.Collection;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

/** 대화 목록에 보여 줄 마지막 글을 준다. 읽을 수 있는지는 부르는 쪽이 먼저 확인한다. */
@Service
public class LastMessages {
    private final MessageRepository messages;

    private final MessageActivityRepository activity;

    LastMessages(MessageRepository messages, MessageActivityRepository activity) {
        this.activity = activity;
        this.messages = messages;
    }

    /** 글이 없는 대화방은 결과에 없다. */
    public Map<String, MessageResponse> find(String viewer, Collection<String> channelIds) {
        return activity.decorate(viewer, messages.last(channelIds)).stream()
                .collect(Collectors.toMap(MessageResponse::channelId, Function.identity()));
    }
}
