package com.pingpong.api.chat;

import com.pingpong.api.common.error.ApiException;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class ScheduledDelivery {
    private static final Logger log = LoggerFactory.getLogger(ScheduledDelivery.class);
    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final MessageService messages;

    ScheduledDelivery(JdbcClient db, TransactionTemplate tx, MessageService messages) {
        this.db = db;
        this.tx = tx;
        this.messages = messages;
    }

    record Due(UUID id, int revision, String author) {}

    private final AtomicBoolean running = new AtomicBoolean();

    // 다른 공통 스케줄러(통화 상태 확인 등)를 대량 예약이 지연시키지 않는다.
    @Scheduled(fixedDelayString = "${pingpong.chat.schedule-delay:1s}")
    void dispatch() {
        if (!running.compareAndSet(false, true)) return;
        Thread.startVirtualThread(() -> {
            try {
                tick();
            } catch (RuntimeException failure) {
                log.warn("예약 대기열을 읽지 못했습니다 ({})", failure.getClass().getSimpleName());
            } finally {
                running.set(false);
            }
        });
    }

    void tick() {
        var batch =
                db.sql(
                                """
                                SELECT scheduled_id,revision,author_id FROM scheduled_messages WHERE state='pending' AND send_at<=now()
                                ORDER BY send_at,scheduled_id LIMIT 32
                                """)
                        .query((rs, i) ->
                                new Due(rs.getObject(1, UUID.class), rs.getInt(2), rs.getString(3)))
                        .list();
        for (var due : batch) {
            try {
                deliver(due);
            } catch (RuntimeException failure) {
                // DB 복구 후 같은 예약을 재시도한다. 예외에 원고나 SQL 인수가 들어갈 수 있다.
                log.warn("예약 발송 재시도 예정 ({})", failure.getClass().getSimpleName());
            }
        }
    }

    void deliver(Due due) {
        try {
            tx.executeWithoutResult(status -> {
                ScheduledMessages.lockGroupBeforeReservation(db, due.id(), due.author());
                var locked =
                        db.sql(
                                        """
                                        SELECT *,send_at < now()-interval '5 minutes' AS late FROM scheduled_messages WHERE scheduled_id=? AND revision=? AND state='pending'
                                         AND send_at<=now() FOR UPDATE SKIP LOCKED
                                        """)
                                .params(due.id(), due.revision())
                                .query((rs, i) ->
                                        new Job(
                                                rs.getString("author_id"),
                                                ScheduledMessages.map(rs, i),
                                                rs.getBoolean("late")))
                                .optional();
                if (locked.isEmpty()) return;
                var job = locked.get();
                var item = job.reservation();
                if (job.late()) {
                    fail(due);
                    return;
                }
                // 전송과 완료 표시를 같은 트랜잭션에 둔다. 소켓 전달은 커밋 후에만 실행된다.
                messages.sendScheduled(job.user(), item);
                db.sql(
                                """
                                UPDATE scheduled_messages SET state='sent',finished_at=clock_timestamp(),body=NULL,file_ids='{}'
                                WHERE scheduled_id=?
                                """)
                        .param(due.id())
                        .update();
            });
        } catch (ApiException rejected) {
            // 내부 트랜잭션 롤백 이후 새로 수정되거나 취소된 예약은 건드리지 않는다.
            fail(due);
        }
    }

    private record Job(
            String user, ScheduledMessageController.Reservation reservation, boolean late) {}

    private void fail(Due due) {
        db.sql(
                        """
                        UPDATE scheduled_messages SET state='failed',finished_at=clock_timestamp()
                        WHERE scheduled_id=? AND revision=? AND state='pending'
                        """)
                .params(due.id(), due.revision())
                .update();
    }

    @Scheduled(fixedDelayString = "1h")
    void expire() {
        db.sql("DELETE FROM scheduled_messages WHERE finished_at < now()-interval '7 days'")
                .update();
    }
}
