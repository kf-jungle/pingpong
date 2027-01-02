package com.pingpong.api.chat;

import com.pingpong.api.server.MemberJoined;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** 새 멤버가 들어오면 서버에서 고른 채널에 환영 글을 남긴다. 고르지 않았으면 아무것도 하지 않는다. */
@Component
class WelcomeMessages {
    private final JdbcClient db;
    private final MessageRepository messages;
    private final ApplicationEventPublisher events;

    WelcomeMessages(JdbcClient db, MessageRepository messages, ApplicationEventPublisher events) {
        this.db = db;
        this.messages = messages;
        this.events = events;
    }

    private record Welcome(String channelId, String text) {}

    // 가입을 저장하는 트랜잭션 안에서 부른다. 가입이 취소되면 환영 글도 남지 않는다.
    @EventListener
    void post(MemberJoined joined) {
        db.sql(
                        """
                        SELECT welcome_channel_id AS channel_id, coalesce(welcome_text, '') AS text
                        FROM servers
                        WHERE server_id = :server AND welcome_channel_id IS NOT NULL
                        """)
                .param("server", joined.serverId())
                .query(Welcome.class)
                .optional()
                .ifPresent(welcome -> {
                    messages.lockHead(welcome.channelId());
                    // 나갔다가 다시 들어온 멤버도 새로 환영한다.
                    var saved =
                            messages.insertJoined(
                                    welcome.channelId(),
                                    joined.userId(),
                                    UUID.randomUUID().toString(),
                                    welcome.text());
                    events.publishEvent(new MessageDelivery.Committed(saved, null));
                });
    }
}
