package com.pingpong.api.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Optional;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

/**
 * Redis 에 저장된 room_token 을 확인한다. 방 입장 필터와 WebSocket 연결이 함께 쓴다.
 *
 * <p>토큰은 {room_id}.{participant_id}.{무작위 값}, 키는 room_token:{room_id}:{participant_id}, 값은 토큰의
 * SHA-256 이다. 참여자마다 키가 하나라서 다시 발급하면 이전 토큰은 무효가 되고, 퇴장하면 토큰을 몰라도 키를 지울 수 있다.
 */
@Service
public class RoomTokenService {

    private final StringRedisTemplate redis;

    RoomTokenService(StringRedisTemplate redis) {
        this.redis = redis;
    }

    public Optional<RoomParticipant> find(String token) {
        var parts = token.split("\\.", 3);
        if (parts.length != 3) {
            return Optional.empty();
        }
        var participant = new RoomParticipant(parts[0], parts[1]);
        return hash(token).equals(redis.opsForValue().get(key(participant)))
                ? Optional.of(participant)
                : Optional.empty();
    }

    private static String key(RoomParticipant participant) {
        return "room_token:" + participant.roomId() + ":" + participant.participantId();
    }

    /** Redis 내용이 새어 나가도 토큰으로 쓸 수 없게 해시만 저장한다. */
    private static String hash(String token) {
        try {
            var sha256 = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(sha256.digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
