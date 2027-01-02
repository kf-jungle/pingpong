package com.pingpong.api.chat;

import java.util.Collection;
import java.util.Map;
import org.springframework.stereotype.Service;

/** 대화 목록에 보여 줄 마지막 글을 준다. 읽을 수 있는지는 부르는 쪽이 먼저 확인한다. */
@Service
public class LastMessages {
    private final MessageRepository messages;

    LastMessages(MessageRepository messages) {
        this.messages = messages;
    }

    /** 글이 없는 대화방은 결과에 없다. */
    public Map<String, MessageResponse> find(Collection<String> channelIds) {
        return messages.last(channelIds);
    }
}
