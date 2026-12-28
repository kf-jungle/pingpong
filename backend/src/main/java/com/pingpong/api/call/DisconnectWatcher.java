package com.pingpong.api.call;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.websocket.RoomSessionRegistry;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

/** 연결이 끊긴 참여자를 기다렸다가, 통화와 방 화면이 모두 끊겨 있으면 퇴장시킨다. */
@Service
public class DisconnectWatcher {

    private static final Logger log = LoggerFactory.getLogger(DisconnectWatcher.class);

    /** LiveKit 웹 클라이언트는 끊긴 뒤 평균 44초 동안 다시 연결을 시도한다. 그 사이에 퇴장시키지 않는다. */
    private static final long WAIT_SECONDS = 60;

    private final CallConnectionService calls;
    private final RoomSessionRegistry sessions;
    private final ObjectProvider<ParticipantExit> exits;

    /** 참여자마다 마지막으로 끊긴 때를 구분하는 값. 다시 끊기면 바뀌어서 앞선 확인은 하지 않는다. */
    private final ConcurrentHashMap<RoomParticipant, Object> lastDrops = new ConcurrentHashMap<>();

    // shortcut: 메모리에만 남는다. 기다리는 중에 서버가 꺼지면 그 참여자는 목록에 남으므로, PP-24 에서 실제 연결과 주기적으로 맞춘다.
    private final ScheduledExecutorService checks =
            Executors.newSingleThreadScheduledExecutor(
                    Thread.ofPlatform().daemon().name("disconnect-watcher").factory());

    DisconnectWatcher(
            CallConnectionService calls,
            RoomSessionRegistry sessions,
            ObjectProvider<ParticipantExit> exits) {
        this.calls = calls;
        this.sessions = sessions;
        this.exits = exits;
    }

    /** 통화나 방 화면 연결이 끊길 때마다 부른다. 같은 참여자로 여러 번 부르면 마지막 때부터 다시 기다린다. */
    public void onDisconnected(RoomParticipant participant) {
        var drop = new Object();
        lastDrops.put(participant, drop);
        checks.schedule(
                () -> {
                    if (lastDrops.remove(participant, drop)) {
                        check(participant);
                    }
                },
                WAIT_SECONDS,
                TimeUnit.SECONDS);
    }

    private void check(RoomParticipant participant) {
        var roomId = participant.roomId();
        var participantId = participant.participantId();
        try {
            if (!sessions.sessionsForParticipant(roomId, participantId).isEmpty()
                    || calls.isConnected(roomId, participantId)) {
                return;
            }
            var exit = exits.getIfAvailable();
            if (exit == null) {
                log.warn("퇴장을 저장하는 기능이 아직 없습니다. (방 {}, 참여자 {})", roomId, participantId);
                return;
            }
            if (exit.leave(roomId, participantId)) {
                log.info("연결이 끊긴 참여자를 퇴장시켰습니다. (방 {}, 참여자 {})", roomId, participantId);
            }
        } catch (IOException | RuntimeException e) {
            // 연결 여부를 모르면 퇴장시키지 않고 다시 기다린다.
            log.warn(
                    "끊긴 참여자를 확인하지 못했습니다. (방 {}, 참여자 {}, 원인 {})",
                    roomId,
                    participantId,
                    e.getClass().getSimpleName());
            onDisconnected(participant);
        }
    }

    @PreDestroy
    void stop() {
        checks.shutdownNow();
    }
}
