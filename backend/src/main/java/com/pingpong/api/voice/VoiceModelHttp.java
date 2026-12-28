package com.pingpong.api.voice;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.io.IOException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.*;
import org.springframework.stereotype.Component;

@Component
class VoiceModelHttp implements AutoCloseable {
    private final HttpClient http =
            HttpClient.newBuilder()
                    .version(HttpClient.Version.HTTP_1_1)
                    .connectTimeout(Duration.ofSeconds(2))
                    .build();
    private final Semaphore slots = new Semaphore(4);

    HttpResponse<byte[]> send(HttpRequest request, int limit) {
        if (!slots.tryAcquire()) throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        try {
            var pending = http.sendAsync(request, info -> new LimitedBody(limit));
            try {
                return pending.get(
                        request.timeout().orElseThrow().toMillis(), TimeUnit.MILLISECONDS);
            } finally {
                if (!pending.isDone()) pending.cancel(true);
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        } catch (ExecutionException | TimeoutException ex) {
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        } finally {
            slots.release();
        }
    }

    // 길이 헤더가 없거나 거짓이어도 상한을 넘는 청크는 메모리에 모으지 않는다.
    private static final class LimitedBody implements HttpResponse.BodySubscriber<byte[]> {
        private final HttpResponse.BodySubscriber<byte[]> body =
                HttpResponse.BodySubscribers.ofByteArray();
        private Flow.Subscription subscription;
        private int remaining;

        LimitedBody(int limit) {
            remaining = limit;
        }

        @Override
        public CompletionStage<byte[]> getBody() {
            return body.getBody();
        }

        @Override
        public void onSubscribe(Flow.Subscription s) {
            subscription = s;
            body.onSubscribe(s);
        }

        @Override
        public void onNext(List<ByteBuffer> chunks) {
            for (var chunk : chunks) {
                if (chunk.remaining() > remaining) {
                    subscription.cancel();
                    body.onError(new IOException("모델 응답 크기 초과"));
                    return;
                }
                remaining -= chunk.remaining();
            }
            body.onNext(chunks);
        }

        @Override
        public void onError(Throwable error) {
            body.onError(error);
        }

        @Override
        public void onComplete() {
            body.onComplete();
        }
    }

    @Override
    public void close() {
        http.close();
    }
}
