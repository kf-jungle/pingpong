package com.pingpong.api.call;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.room.RoomParticipation;
import com.pingpong.api.websocket.RoomEventPublisher;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/** 단일 API 서버에서 방 재조회와 실시간 알림이 같은 청자의 마지막 상태를 사용한다. */
@Service
public class InterpretationStatuses {
    private record Update(String eventId, Instant at, InterpretationStatus status) {}

    private static class Listener {
        volatile Update current;
        final Set<String> idsAtCurrentTime = new HashSet<>();
    }

    private final Map<RoomParticipant, Listener> latest = new ConcurrentHashMap<>();
    private final RoomParticipation participation;
    private final RoomEventPublisher publisher;

    InterpretationStatuses(RoomParticipation participation, RoomEventPublisher publisher) {
        this.participation = participation;
        this.publisher = publisher;
    }

    public InterpretationStatus current(RoomParticipant listener) {
        var slot = latest.get(listener);
        var update = slot == null ? null : slot.current;
        return update == null ? InterpretationStatus.ok() : update.status();
    }

    void receive(InterpretationStatusEvent event) {
        var data = event.data();
        var stage = data.stage() == null ? null : InterpretationStage.valueOf(data.stage().name());
        var status = new InterpretationStatus(data.state(), stage);
        for (var id : data.participantIds().stream().distinct().toList()) {
            if (id == null || !participation.isActive(event.roomId(), id)) continue;
            publish(
                    new RoomParticipant(event.roomId(), id),
                    new Update(event.eventId(), event.at(), status));
        }
    }

    // 같은 청자의 늦은 장애 재전송이 이미 보낸 복구를 덮지 않도록 저장과 발송 순서를 맞춘다.
    private void publish(RoomParticipant listener, Update next) {
        var slot = latest.computeIfAbsent(listener, key -> new Listener());
        synchronized (slot) {
            var previous = slot.current;
            if (previous != null
                    && (previous.eventId().equals(next.eventId())
                            || previous.at().isAfter(next.at()))) return;
            // 같은 시각의 서로 다른 전환은 도착 순서대로 반영하고 재전송만 거른다.
            if (previous == null || next.at().isAfter(previous.at())) slot.idsAtCurrentTime.clear();
            if (!slot.idsAtCurrentTime.add(next.eventId())) return;
            slot.current = next;
            publisher.publishInterpretationStatus(
                    listener.roomId(), List.of(listener.participantId()), next.status());
        }
    }

    @Scheduled(fixedDelayString = "1h")
    void removeDeparted() {
        latest.keySet().removeIf(p -> !participation.isActive(p.roomId(), p.participantId()));
    }
}
