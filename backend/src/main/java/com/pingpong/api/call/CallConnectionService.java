package com.pingpong.api.call;

import com.pingpong.api.auth.RoomTokenService;
import io.livekit.server.RoomServiceClient;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.time.Instant;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import retrofit2.Response;

/** 참여자의 통화 연결을 확인하고 끊는다. */
@Service
public class CallConnectionService {

    private static final Logger log = LoggerFactory.getLogger(CallConnectionService.class);

    /** 1초부터 두 배씩 늘려 여섯 번 다시 시도한다. 기다리는 시간은 모두 1분쯤이다. */
    private static final int MAX_ATTEMPTS = 7;

    private final RoomTokenService roomTokens;
    private final RoomServiceClient livekit;
    // shortcut: 메모리에만 남는다. 다시 시도하는 중에 서버가 꺼지면 연결이 남으므로, 배포가 잦아지면 Redis 에 저장한다.
    private final ScheduledExecutorService removals =
            Executors.newSingleThreadScheduledExecutor(
                    Thread.ofPlatform().daemon().name("livekit-removal").factory());

    CallConnectionService(
            RoomTokenService roomTokens,
            @Value("${livekit.url}") String url,
            @Value("${livekit.api-key}") String apiKey,
            @Value("${livekit.api-secret}") String apiSecret) {
        this.roomTokens = roomTokens;
        this.livekit = RoomServiceClient.createClient(url, apiKey, apiSecret);
    }

    /**
     * 퇴장, 내보내기, 끊긴 사람의 퇴장을 DB 에 커밋한 뒤 부른다. 잠깐 끊긴 사람에게는 부르지 않는다.
     *
     * <p>room_token 은 바로 무효가 되고, 통화 연결은 뒤에서 끊는다. Redis 나 LiveKit 이 멈춰 있어도 예외를 내지 않고 뒤에서 다시 시도한다. 같은
     * 참여자로 여러 번 불러도 된다.
     */
    public void disconnect(String roomId, String participantId) {
        var revoked = false;
        try {
            roomTokens.revoke(roomId, participantId);
            revoked = true;
        } catch (RuntimeException e) {
            // 퇴장은 이미 커밋됐으므로 요청을 실패시키지 않는다. 아래에서 다시 지운다.
            log.warn(
                    "room_token 을 지우지 못했습니다. (방 {}, 참여자 {}, 원인 {})",
                    roomId,
                    participantId,
                    e.getClass().getSimpleName());
        }
        schedule(roomId, participantId, revoked, 1, 0);
    }

    /** 지금 통화에 연결돼 있는지 LiveKit 에 묻는다. 확인하지 못하면 끊긴 것으로 본다. */
    boolean isConnected(String roomId, String participantId) {
        String failure;
        try {
            var response = livekit.getParticipant(roomId, participantId).execute();
            if (response.isSuccessful()) {
                return true;
            }
            if (isNotFound(response)) {
                return false;
            }
            failure = "HTTP " + response.code();
        } catch (IOException | RuntimeException e) {
            failure = e.getClass().getSimpleName();
        }
        log.warn(
                "통화 연결을 확인하지 못해 끊긴 것으로 봅니다. (방 {}, 참여자 {}, 원인 {})", roomId, participantId, failure);
        return false;
    }

    /** 이미 나간 참여자나 닫힌 방이면 not_found 다. 주소가 틀려도 404 가 오므로 본문까지 본다. */
    private static boolean isNotFound(Response<?> response) throws IOException {
        var error = response.errorBody();
        return error != null && error.string().contains("\"not_found\"");
    }

    private void schedule(
            String roomId, String participantId, boolean revoked, int attempt, long delaySeconds) {
        removals.schedule(
                () -> remove(roomId, participantId, revoked, attempt),
                delaySeconds,
                TimeUnit.SECONDS);
    }

    private void remove(String roomId, String participantId, boolean revoked, int attempt) {
        String failure;
        try {
            // 연결을 먼저 끊으면 그 사이에 새 통화 토큰을 받아 다시 들어올 수 있다.
            // 한 번 지웠으면 다시 지우지 않는다. 그 뒤에 Redis 가 멈춰도 연결은 끊어야 한다.
            if (!revoked) {
                roomTokens.revoke(roomId, participantId);
                revoked = true;
            }
            // LiveKit 은 이 시각보다 앞선 초에 갱신된 토큰만 막는다. 끊는 사이에 갱신된 토큰과 서버 시계 차이까지 덮도록 10초 뒤로 보낸다.
            var revokeBefore = Instant.now().plusSeconds(10).getEpochSecond();
            var response = livekit.removeParticipant(roomId, participantId, revokeBefore).execute();
            if (response.isSuccessful()) {
                return;
            }
            if (isNotFound(response)) {
                return;
            }
            failure = "HTTP " + response.code();
        } catch (IOException | RuntimeException e) {
            failure = e.getClass().getSimpleName();
        }
        if (attempt == MAX_ATTEMPTS) {
            log.error("통화 연결을 끊지 못했습니다. (방 {}, 참여자 {}, 원인 {})", roomId, participantId, failure);
            return;
        }
        log.warn(
                "통화 연결 끊기 실패 (방 {}, 참여자 {}, 시도 {}, 원인 {})",
                roomId,
                participantId,
                attempt,
                failure);
        schedule(roomId, participantId, revoked, attempt + 1, 1L << (attempt - 1));
    }

    @PreDestroy
    void stop() {
        removals.shutdownNow();
    }
}
