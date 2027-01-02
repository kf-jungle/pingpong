package com.pingpong.api.websocket;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

/** 팀원별 음량처럼 그 사람의 기기에만 있는 설정을 바꾸게 하고, 화면이 보낸 결과를 기다린다. */
@Service
public class ClientCommands {

    /** 화면에 보내는 실행 요청 */
    record Command(String commandId, String name, Object args) {}

    /**
     * 화면이 보낸 실행 결과.
     *
     * @param values 명령마다 다른 결과 값
     * @param readAloud 끝난 결과를 소리로 들을지. 보내지 않으면 들려준다.
     */
    public record Result(
            @Nullable String commandId,
            boolean ok,
            @Nullable JsonNode values,
            @Nullable String code,
            @Nullable Boolean readAloud) {}

    private record Waiting(RoomParticipant me, CompletableFuture<Result> result) {}

    private final RoomEventPublisher publisher;
    private final Duration resultWait;
    private final Map<String, Waiting> waiting = new ConcurrentHashMap<>();

    ClientCommands(
            RoomEventPublisher publisher,
            @Value("${pingpong.voice-command.result-wait:3s}") Duration resultWait) {
        this.publisher = publisher;
        this.resultWait = resultWait;
    }

    /**
     * 연결된 화면이 없으면 {@code CLIENT_UNAVAILABLE}, 결과가 오지 않으면 {@code RESULT_UNKNOWN} 으로 알린다. 결과가 오지 않아도
     * 화면에서는 바뀌었을 수 있다.
     */
    public Result run(RoomParticipant me, String commandId, String name, Object args) {
        var result = new CompletableFuture<Result>();
        // 화면이 바로 답해도 놓치지 않게 보내기 전에 기다린다.
        waiting.put(commandId, new Waiting(me, result));
        try {
            if (!publisher.publishClientCommand(me, new Command(commandId, name, args))) {
                throw new ApiException(ErrorCode.CLIENT_UNAVAILABLE);
            }
            return result.get(resultWait.toMillis(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException | ExecutionException ex) {
            throw new ApiException(ErrorCode.RESULT_UNKNOWN);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ApiException(ErrorCode.RESULT_UNKNOWN);
        } finally {
            waiting.remove(commandId);
        }
    }

    /** 명령을 받은 사람이 보낸 첫 결과만 쓴다. */
    void complete(RoomParticipant sender, Result result) {
        if (result.commandId() == null) return;
        var command = waiting.get(result.commandId());
        if (command != null && command.me().equals(sender)) command.result().complete(result);
    }
}
