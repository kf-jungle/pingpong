package com.pingpong.api.chat;

import com.pingpong.api.notification.PersonalSocket;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import jakarta.annotation.PreDestroy;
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

    record Committed(MessageRepository.Stored saved, @Nullable String recipient) {}

    @TransactionalEventListener
    public void committed(Committed event) {
        try {
            queue.execute(() -> deliver(event));
        } catch (java.util.concurrent.RejectedExecutionException e) {
            log.warn("채팅 발송 대기열 포화, 순번 조회로 복구 필요");
        }
    }

    private void deliver(Committed event) {
        try {
            var saved = event.saved();
            var message = saved.message();
            if (message.roomInvite() != null) {
                String sender = message.author().userId();
                var peer = access.directPeer(sender, message.channelId(), ChannelPermission.WRITE);
                // 대기열에서 기다리는 동안 관계가 바뀌어도 다른 사람에게 과거 초대를 보내지 않는다.
                if (peer.isEmpty() || !peer.get().equals(event.recipient())) return;
                if (access.directPeer(peer.get(), message.channelId(), ChannelPermission.READ)
                        .filter(sender::equals)
                        .isEmpty()) return;
                socket.deliver(peer.get(), message, saved.tag());
                socket.deliver(sender, message, saved.tag());
                return;
            }
            var recipients =
                    db.sql(
                                    """
                                    SELECT m.user_id FROM channels c JOIN server_members m USING(server_id)
                                    WHERE c.channel_id=?
                                    """)
                            .param(saved.message().channelId())
                            .query(String.class)
                            .list();
            for (String user : recipients) socket.deliver(user, saved.message(), saved.tag());
        } catch (RuntimeException ex) {
            log.warn("채팅 실시간 발송 실패 ({})", ex.getClass().getSimpleName());
        }
    }

    @PreDestroy
    void close() {
        queue.shutdownNow();
    }
}
