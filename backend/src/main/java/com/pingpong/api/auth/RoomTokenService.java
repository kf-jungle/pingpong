package com.pingpong.api.auth;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import io.livekit.server.AccessToken;
import io.livekit.server.CanPublishData;
import io.livekit.server.CanPublishSources;
import io.livekit.server.RoomJoin;
import io.livekit.server.RoomName;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Service;

/**
 * 방에 들어온 참여자의 토큰을 발급하고 확인한다.
 *
 * <p>room_token 은 {room_id}.{participant_id}.{무작위 값}, Redis 키는
 * room_token:{room_id}:{participant_id}, 값은 토큰의 SHA-256 이다. 참여자마다 키가 하나라서 다시 발급하면 이전 토큰은 무효가 되고,
 * 퇴장하면 토큰을 몰라도 키를 지울 수 있다.
 */
@Service
public class RoomTokenService {

    /** 퇴장 처리가 빠져도 토큰이 영원히 남지 않게 한다. */
    private static final Duration ROOM_TOKEN_TTL = Duration.ofHours(24);

    /** 연결할 때만 확인하므로 짧게 둔다. 연결된 동안에는 LiveKit 이 새 토큰을 보내 준다. */
    private static final Duration LIVEKIT_TOKEN_TTL = Duration.ofMinutes(10);

    // 요청 검증 후 다른 탭이 토큰을 바꿨거나 예약이 끝났으면 기존 토큰을 보존한다.
    private static final RedisScript<Long> REPLACE =
            RedisScript.of(
                    """
                    if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end
                    if ARGV[2] ~= '' then
                        local t = redis.call('TIME')
                        if tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000) >= tonumber(ARGV[2]) then
                            return 0
                        end
                    end
                    redis.call('SET', KEYS[1], ARGV[3], 'EX', ARGV[4])
                    return 1
                    """,
                    Long.class);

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
        var participant = new RoomParticipant(roomId, participantId);
        var issued = prepare(participant);
        redis.opsForValue().set(key(participant), hash(issued.roomToken()), ROOM_TOKEN_TTL);
        return issued;
    }

    public @Nullable String currentHash(RoomParticipant participant) {
        return redis.opsForValue().get(key(participant));
    }

    public RoomTokens replace(
            RoomParticipant participant, @Nullable String expectedHash, @Nullable Instant until) {
        var issued = prepare(participant);
        if (!Long.valueOf(1)
                .equals(
                        redis.execute(
                                REPLACE,
                                List.of(key(participant)),
                                expectedHash == null ? "" : expectedHash,
                                until == null ? "" : Long.toString(until.toEpochMilli()),
                                hash(issued.roomToken()),
                                Long.toString(ROOM_TOKEN_TTL.toSeconds())))) {
            throw new ApiException(ErrorCode.ROOM_SESSION_CHANGED);
        }
        return issued;
    }

    private RoomTokens prepare(RoomParticipant participant) {
        var secret = new byte[32];
        random.nextBytes(secret);
        var token =
                participant.roomId()
                        + "."
                        + participant.participantId()
                        + "."
                        + HexFormat.of().formatHex(secret);
        return new RoomTokens(token, signLiveKitToken(participant));
    }

    /**
     * 소리와 화면 중에서는 마이크와 화면 공유만 내보낼 수 있다. 카메라를 만들 때 소스를 추가한다.
     *
     * <p>데이터 전송은 워커가 첫 통역음이 난 때를 물으면 브라우저가 RPC 로 답하기 위해 연다. LiveKit 은 받는 사람이나 주제를 제한하지 못해서 같은 방의 다른
     * 참여자에게도 데이터를 보낼 수 있다. 그래서 받는 쪽이 보낸 이가 워커인지 확인해야 한다.
     */
    private String signLiveKitToken(RoomParticipant participant) {
        var token = new AccessToken(livekitApiKey, livekitApiSecret);
        token.setIdentity(participant.participantId());
        token.setTtl(LIVEKIT_TOKEN_TTL.toMillis());
        token.addGrants(
                new RoomJoin(true),
                new RoomName(participant.roomId()),
                new CanPublishSources(List.of("microphone", "screen_share", "screen_share_audio")),
                new CanPublishData(true));
        return token.toJwt();
    }

    public String issueLiveKitToken(RoomParticipant participant) {
        var jwt = signLiveKitToken(participant);
        // 인증 필터를 지난 뒤에 퇴장했을 수 있다. 그 사이에 나간 사람에게 새 토큰을 주지 않는다.
        if (!Boolean.TRUE.equals(redis.hasKey(key(participant)))) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
        return jwt;
    }

    /** 인증 필터를 통과한 뒤 방 잠금을 기다리는 요청은 변경 직전 같은 토큰인지 다시 비교한다. */
    public static String bearer(HttpServletRequest request) {
        var header = request.getHeader(HttpHeaders.AUTHORIZATION);
        var bearer = "Bearer ";
        if (header == null || !header.regionMatches(true, 0, bearer, 0, bearer.length())) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
        return header.substring(bearer.length());
    }

    /** 유효한 토큰이면 참여자를 돌려준다. 요청한 방과 같은 방인지는 부르는 쪽이 확인한다. */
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

    /** room_token 을 무효로 한다. 퇴장과 내보내기에서는 직접 부르지 말고 CallConnectionService.disconnect 를 부른다. */
    public void revoke(String roomId, String participantId) {
        redis.delete(key(new RoomParticipant(roomId, participantId)));
    }

    public static String key(RoomParticipant participant) {
        return "room_token:" + participant.roomId() + ":" + participant.participantId();
    }

    /** Redis 내용이 새어 나가도 토큰으로 쓸 수 없게 해시만 저장한다. */
    public static String hash(String token) {
        try {
            var sha256 = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(sha256.digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
