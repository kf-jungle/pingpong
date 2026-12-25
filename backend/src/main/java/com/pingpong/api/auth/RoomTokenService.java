package com.pingpong.api.auth;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import io.livekit.server.AccessToken;
import io.livekit.server.CanPublish;
import io.livekit.server.CanPublishData;
import io.livekit.server.CanPublishSources;
import io.livekit.server.CanSubscribe;
import io.livekit.server.RoomJoin;
import io.livekit.server.RoomName;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

/**
 * 방에 들어온 참여자의 토큰을 발급하고 확인한다.
 *
 * <p>room_token 은 {room_id}.{participant_id}.{무작위 값}, Redis 키는
 * room_token:{room_id}:{participant_id}, 값은 토큰의 SHA-256 이며 듣기 전용이면 listen: 을 앞에 붙인다. 참여자마다 키가 하나라서
 * 다시 발급하면 이전 토큰은 무효가 되고, 퇴장하면 토큰을 몰라도 키를 지울 수 있다.
 */
@Service
public class RoomTokenService {

    /** 퇴장 처리가 빠져도 토큰이 영원히 남지 않게 한다. */
    private static final Duration ROOM_TOKEN_TTL = Duration.ofHours(24);

    /** 연결할 때만 확인하므로 짧게 둔다. 연결된 동안에는 LiveKit 이 새 토큰을 보내 준다. */
    private static final Duration LIVEKIT_TOKEN_TTL = Duration.ofMinutes(10);

    private static final String LISTEN_PREFIX = "listen:";
    private final SecureRandom random = new SecureRandom();
    private final StringRedisTemplate redis;
    private final String livekitApiKey;
    private final String livekitApiSecret;

    RoomTokenService(
            StringRedisTemplate redis,
            @Value("${livekit.api-key}") String livekitApiKey,
            @Value("${livekit.api-secret}") String livekitApiSecret) {
        this.redis = redis;
        this.livekitApiKey = livekitApiKey;
        this.livekitApiSecret = livekitApiSecret;
    }

    /** 참여자를 저장한 뒤 입장 응답을 만들 때 부른다. */
    public RoomTokens issueTokens(String roomId, String participantId) {
        return issueTokens(roomId, participantId, false);
    }

    public RoomTokens issueTokens(String roomId, String participantId, boolean listenOnly) {
        var participant = new RoomParticipant(roomId, participantId, listenOnly);
        var secret = new byte[32];
        random.nextBytes(secret);
        var token = roomId + "." + participantId + "." + HexFormat.of().formatHex(secret);
        String stored = (listenOnly ? LISTEN_PREFIX : "") + hash(token);
        redis.opsForValue().set(key(participant), stored, ROOM_TOKEN_TTL);
        return new RoomTokens(token, issueLiveKitToken(participant));
    }

    /** 마이크 소리만 내보낼 수 있다. 화면 공유와 카메라를 만들 때 소스를 추가한다. */
    public String issueLiveKitToken(RoomParticipant participant) {
        var token = new AccessToken(livekitApiKey, livekitApiSecret);
        token.setIdentity(participant.participantId());
        token.setTtl(LIVEKIT_TOKEN_TTL.toMillis());
        token.addGrants(
                new RoomJoin(true),
                new RoomName(participant.roomId()),
                new CanSubscribe(true),
                new CanPublish(!participant.listenOnly()),
                new CanPublishData(false));
        if (!participant.listenOnly()) {
            token.addGrants(new CanPublishSources(List.of("microphone")));
        }
        var jwt = token.toJwt();
        // 인증 필터를 지난 뒤에 퇴장했을 수 있다. 그 사이에 나간 사람에게 새 토큰을 주지 않는다.
        String stored = redis.opsForValue().get(key(participant));
        if (stored == null || stored.startsWith(LISTEN_PREFIX) != participant.listenOnly()) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
        return jwt;
    }

    /** 유효한 토큰이면 참여자를 돌려준다. 요청한 방과 같은 방인지는 부르는 쪽이 확인한다. */
    public Optional<RoomParticipant> find(String token) {
        var parts = token.split("\\.", 3);
        if (parts.length != 3) {
            return Optional.empty();
        }
        var participant = new RoomParticipant(parts[0], parts[1]);
        String stored = redis.opsForValue().get(key(participant));
        String digest = hash(token);
        if ((LISTEN_PREFIX + digest).equals(stored)) {
            return Optional.of(new RoomParticipant(parts[0], parts[1], true));
        }
        return digest.equals(stored) ? Optional.of(participant) : Optional.empty();
    }

    /** 스스로 나가거나 내보내진 참여자의 room_token 을 무효로 한다. 잠깐 끊긴 참여자에게는 부르지 않는다. */
    public void revoke(String roomId, String participantId) {
        redis.delete(key(new RoomParticipant(roomId, participantId)));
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
