package com.pingpong.api.chat;

import io.micrometer.core.instrument.MeterRegistry;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class LinkPreviews {
    private final PreviewSource source;
    private final MessageRepository messages;
    private final TransactionTemplate tx;
    private final ApplicationEventPublisher events;
    private final MeterRegistry metrics;
    // 채팅과 다른 실행기를 사용해 외부 사이트 지연이 원문 발송을 막지 않도록 한다.
    private final ThreadPoolExecutor queue =
            new ThreadPoolExecutor(
                    3,
                    3,
                    30,
                    TimeUnit.SECONDS,
                    new ArrayBlockingQueue<>(48),
                    Thread.ofPlatform().name("link-preview-", 0).daemon(true).factory());

    LinkPreviews(
            PreviewSource source,
            MessageRepository messages,
            TransactionTemplate tx,
            ApplicationEventPublisher events,
            MeterRegistry metrics) {
        this.source = source;
        this.messages = messages;
        this.tx = tx;
        this.events = events;
        this.metrics = metrics;
    }

    @TransactionalEventListener
    public void sent(MessageDelivery.Committed event) {
        var m = event.saved().message();
        if (m.messageType() == null) schedule(m, event.recipient() != null);
    }

    @TransactionalEventListener
    public void edited(MessageDelivery.Change change) {
        var m = change.updated();
        if (m != null && m.linkPreview() == null) schedule(m, change.direct());
    }

    private void schedule(MessageResponse m, boolean direct) {
        PreviewSource.first(m.text())
                .ifPresent(target -> {
                    try {
                        queue.execute(() -> load(m, target, direct));
                    } catch (RejectedExecutionException full) {
                        metrics.counter("chat.preview.dropped").increment();
                    }
                });
    }

    private void load(MessageResponse m, PreviewSource.Target target, boolean direct) {
        long started = System.nanoTime();
        String outcome = "failed";
        try {
            var card = source.fetch(target);
            if (card.isEmpty()) {
                outcome = "unavailable";
                return;
            }
            boolean stored =
                    Boolean.TRUE.equals(
                            tx.execute(status -> {
                                var updated = messages.preview(m, card.get());
                                updated.ifPresent(message ->
                                        events.publishEvent(
                                                new MessageDelivery.Change(
                                                        m.channelId(),
                                                        m.messageId(),
                                                        m.author().userId(),
                                                        direct,
                                                        message)));
                                return updated.isPresent();
                            }));
            outcome = stored ? "stored" : "stale";
        } catch (java.io.InterruptedIOException timeout) {
            outcome = "timeout";
        } catch (IOException | RuntimeException failure) {
            // 예외 메시지에는 요청 주소가 포함될 수 있다. 원문은 이미 커밋됐다.
            outcome = "failed";
        } finally {
            metrics.timer("chat.preview", "result", outcome)
                    .record(System.nanoTime() - started, TimeUnit.NANOSECONDS);
        }
    }

    @PreDestroy
    void close() {
        queue.shutdownNow();
    }
}
