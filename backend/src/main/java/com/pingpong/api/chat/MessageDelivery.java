package com.pingpong.api.chat;

import com.pingpong.api.notification.PersonalSocket;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import jakarta.annotation.PreDestroy;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
class MessageDelivery {
    private static final Logger log = LoggerFactory.getLogger(MessageDelivery.class);
    private final PersonalSocket socket;
    private final JdbcClient db;
    // 느린 수신자가 전송 HTTP 응답과 DB 연결을 붙잡지 않게 발송을 분리한다.
    private final ThreadPoolExecutor queue =
            new ThreadPoolExecutor(
                    2,
                    2,
                    30,
                    TimeUnit.SECONDS,
                    new ArrayBlockingQueue<>(512),
                    Thread.ofPlatform().name("chat-delivery-", 0).daemon(true).factory());

    private final ChannelAccess access;

    MessageDelivery(PersonalSocket socket, JdbcClient db, ChannelAccess access) {
        this.access = access;
        this.socket = socket;
        this.db = db;
    }

    record Activity(
            String channel,
            String type,
            String actor,
            Map<String, Object> data,
            Map<String, Object> personal) {}

    @TransactionalEventListener
    public void changed(Activity event) {
        enqueue(() -> {
            var users =
                    db.sql(
                                    """
                                    SELECT m.user_id FROM channels c JOIN server_members m USING(server_id) WHERE c.channel_id=:channel
                                    UNION ALL SELECT d.user_id FROM dm_members d WHERE d.channel_id=:channel
                                    """)
                            .param("channel", event.channel())
                            .query(String.class)
                            .list();
            for (String user : users) {
                var data = new HashMap<>(event.data());
                if (user.equals(event.actor())) data.putAll(event.personal());
                socket.activity(user, event.channel(), event.type(), data);
            }
        });
    }

    record Committed(
            MessageRepository.Stored saved,
            @Nullable String recipient,
            java.util.Set<String> roles) {
        Committed(MessageRepository.Stored saved, @Nullable String recipient) {
            this(saved, recipient, java.util.Set.of());
        }
    }

    private record Recipient(String userId, boolean inGroup) {}

    record Change(
            String channel,
            String id,
            String actor,
            boolean direct,
            @Nullable MessageResponse updated) {}

    @TransactionalEventListener
    public void changed(Change change) {
        enqueue(() -> {
            var recipients =
                    change.direct()
                            ? access.directPeer(
                                            change.actor(),
                                            change.channel(),
                                            ChannelPermission.READ)
                                    .map(peer -> List.of(change.actor(), peer))
                                    .orElseGet(List::of)
                            : recipients(change.channel()).stream().map(Recipient::userId).toList();
            for (String user : recipients)
                socket.deliverChange(user, change.channel(), change.id(), change.updated());
        });
    }

    private List<Recipient> recipients(String channel) {
        return db.sql(
                        """
                        SELECT m.user_id, false AS in_group
                        FROM channels c JOIN server_member_access m USING(server_id)
                        WHERE c.channel_id=:channel
                        UNION ALL
                        SELECT d.user_id, true
                        FROM channels c JOIN dm_members d USING(channel_id)
                        WHERE c.channel_id=:channel AND c.type='group'
                        """)
                .param("channel", channel)
                .query(Recipient.class)
                .list();
    }

    @TransactionalEventListener
    public void committed(Committed event) {
        enqueue(() -> deliver(event));
    }

    private void enqueue(Runnable action) {
        try {
            queue.execute(() -> {
                try {
                    action.run();
                } catch (RuntimeException e) {
                    log.warn("채팅 발송 실패 ({})", e.getClass().getSimpleName());
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException e) {
            log.warn("채팅 발송 대기열 포화, 재조회 필요");
        }
    }

    private void deliver(Committed event) {
        var saved = event.saved();
        var message = saved.message();
        if (event.recipient() != null) {
            String sender = message.author().userId();
            // 대기 중 관계가 바뀌면 저장 시점과 다른 상대에게 보내지 않는다.
            if (access.deliveryPeer(sender, message.channelId())
                    .filter(event.recipient()::equals)
                    .isEmpty()) return;
            socket.deliverDirect(event.recipient(), message, sender);
            socket.deliverDirect(sender, message, event.recipient());
            return;
        }
        for (var to : recipients(message.channelId())) {
            if (to.inGroup()) socket.deliverGroup(to.userId(), message);
            else
                socket.deliver(
                        to.userId(),
                        event.roles().contains(to.userId())
                                ? message.forViewer(message.reactions(), true)
                                : message,
                        saved.tag());
        }
    }

    @PreDestroy
    void close() {
        queue.shutdownNow();
    }
}
