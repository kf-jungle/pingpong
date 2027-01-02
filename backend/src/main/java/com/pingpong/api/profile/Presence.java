package com.pingpong.api.profile;

import com.pingpong.api.notification.PersonalSocket;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * 다른 사람에게 보이는 활동 상태를 정하고 바뀌면 알린다.
 *
 * <p>개인 소켓이 하나라도 연결돼 있으면 회원이 고른 상태, 없으면 오프라인이다. 연결은 이 서버의 메모리에만 있어 재시작하면 모두 오프라인에서 시작하고 다시 연결되는 대로
 * 알린다.
 */
@Component
public class Presence {
    public static final String OFFLINE = "offline";

    /** 고를 수 있는 값. {@code users_status_check} 제약과 함께 바꾼다. */
    static final String CHOICES = "online|away|in_game|offline";

    private static final Logger log = LoggerFactory.getLogger(Presence.class);

    private record Updated(String userId, String status) {}

    private final PersonalSocket socket;
    private final JdbcClient db;
    private final long grace;

    // 연결 중인 회원에게 지금 보이는 값. 여기에 없으면 오프라인이다.
    private final Map<String, String> shown = new ConcurrentHashMap<>();
    private final Set<String> changed = ConcurrentHashMap.newKeySet();
    private final Map<String, Long> leftAt = new HashMap<>();

    // 계산과 전송을 한 스레드에서 차례로 한다. 나누면 이전 상태가 나중에 도착할 수 있다.
    private final ScheduledExecutorService worker =
            Executors.newSingleThreadScheduledExecutor(
                    Thread.ofPlatform().name("presence").daemon(true).factory());

    Presence(
            PersonalSocket socket,
            JdbcClient db,
            @Value("${pingpong.presence.grace:30s}") Duration grace) {
        this.socket = socket;
        this.db = db;
        this.grace = grace.toNanos();
    }

    @PostConstruct
    void start() {
        worker.scheduleWithFixedDelay(this::check, 1, 1, TimeUnit.SECONDS);
    }

    @PreDestroy
    void stop() {
        worker.shutdownNow();
    }

    /** 이 회원이 다른 사람에게 보이는 상태. 차단한 사이인지는 부르는 쪽이 확인한다. */
    public String of(String userId) {
        return shown.getOrDefault(userId, OFFLINE);
    }

    /** 고른 상태를 저장한 뒤 부른다. */
    void choiceSaved(String userId) {
        changed.add(userId);
        worker.execute(this::check);
    }

    private void check() {
        try {
            var connected = socket.connected();
            hideDisconnected(connected);
            var targets = new HashSet<>(changed);
            for (var user : connected) if (!shown.containsKey(user)) targets.add(user);
            for (var user : targets) {
                // 읽는 동안 다시 바꾼 값을 놓치지 않도록 읽기 전에 지운다.
                changed.remove(user);
                try {
                    if (connected.contains(user) || shown.containsKey(user))
                        show(user, choice(user));
                } catch (RuntimeException failure) {
                    changed.add(user);
                    throw failure;
                }
            }
        } catch (RuntimeException failure) {
            // 예외가 나가면 예약 실행이 멈춘다. 반영하지 못한 회원은 다음 차례에 다시 확인한다.
            log.warn("활동 상태 갱신 실패 ({})", failure.getClass().getSimpleName());
        }
    }

    // 새로고침이나 짧은 단절로 상태가 깜빡이지 않도록 잠시 기다린다.
    private void hideDisconnected(Set<String> connected) {
        long now = System.nanoTime();
        leftAt.keySet().removeAll(connected);
        for (var user : List.copyOf(shown.keySet())) {
            if (connected.contains(user)) continue;
            if (now - leftAt.computeIfAbsent(user, id -> now) < grace) continue;
            show(user, null);
            leftAt.remove(user);
        }
    }

    private void show(String user, @Nullable String choice) {
        String next = choice == null ? OFFLINE : choice;
        // 받을 사람을 읽지 못하면 보이는 값도 그대로 두어 다음 차례에 다시 알린다.
        var viewers = of(user).equals(next) ? List.<String>of() : viewers(user);
        if (choice == null) shown.remove(user);
        else shown.put(user, choice);
        for (var viewer : viewers) socket.send(viewer, "presence.updated", new Updated(user, next));
    }

    private String choice(String user) {
        return db.sql("SELECT status FROM users WHERE user_id = ?")
                .param(user)
                .query(String.class)
                .optional()
                .orElse(OFFLINE);
    }

    /** 접속 중인 친구, 같은 서버 멤버, 본인의 기기. 어느 쪽이든 차단했으면 뺀다. */
    private List<String> viewers(String user) {
        var connected = socket.connected();
        if (connected.isEmpty()) return List.of();
        return db.sql(
                        """
                        SELECT u.user_id FROM users u
                        WHERE u.user_id IN (:connected)
                          AND (u.user_id = :user
                            OR EXISTS (SELECT 1 FROM friendships f
                                WHERE (f.user_low_id = :user AND f.user_high_id = u.user_id)
                                   OR (f.user_low_id = u.user_id AND f.user_high_id = :user))
                            OR EXISTS (SELECT 1 FROM server_member_access mine
                                JOIN server_member_access other ON other.server_id = mine.server_id
                                WHERE mine.user_id = :user AND other.user_id = u.user_id))
                          AND NOT EXISTS (SELECT 1 FROM user_blocks b
                                WHERE (b.blocker_id = :user AND b.blocked_id = u.user_id)
                                   OR (b.blocker_id = u.user_id AND b.blocked_id = :user))
                        """)
                .param("connected", connected)
                .param("user", user)
                .query(String.class)
                .list();
    }
}
