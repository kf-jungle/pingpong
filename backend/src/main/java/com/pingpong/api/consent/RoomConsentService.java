package com.pingpong.api.consent;

import com.pingpong.api.auth.RoomParticipant;
import java.time.Duration;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@Service
public class RoomConsentService {
    private final StringRedisTemplate redis;
    private final ObjectMapper mapper;
    private final ConsentHistory history;

    RoomConsentService(StringRedisTemplate redis, ObjectMapper mapper, ConsentHistory history) {
        this.history = history;
        this.redis = redis;
        this.mapper = mapper;
    }

    @Transactional
    public Consents update(RoomParticipant participant, Consents request) {
        request.validateFor(participant.listenOnly());
        history.recordRoomChange(participant, request);
        String key = "room_consents:" + participant.roomId() + ":" + participant.participantId();
        // 참여자 테이블 연동 전까지 방 단위 임시 상태만 보관한다.
        redis.opsForValue().set(key, mapper.writeValueAsString(request), Duration.ofHours(24));
        return request;
    }
}
