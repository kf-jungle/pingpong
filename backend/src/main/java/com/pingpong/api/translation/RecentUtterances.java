package com.pingpong.api.translation;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.Lang;
import com.pingpong.api.room.RoomParticipation;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.connection.SetCondition;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.types.Expiration;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/**
 * 통역 확인 요청에 쓸 최근 발화의 글을 Redis 에 30분만 둔다.
 *
 * <p>대화 내용이므로 DB 와 로그에는 남기지 않는다. 화자가 방을 나가면 30분이 되기 전에도 지운다.
 */
@Service
public class RecentUtterances {

    private static final Logger log = LoggerFactory.getLogger(RecentUtterances.class);

    // 필수 동의와 개인정보 안내에 적은 시간이다. 바꾸면 두 문구도 고치고 동의를 다시 받는다.
    static final Duration KEEP = Duration.ofMinutes(30);

    private final StringRedisTemplate redis;
    private final JsonMapper json;
    private final RoomParticipation participation;

    RecentUtterances(StringRedisTemplate redis, JsonMapper json, RoomParticipation participation) {
        this.redis = redis;
        this.json = json;
        this.participation = participation;
    }

    /**
     * 통역을 마친 발화를 보관한다. 이미 나갔거나 동의하지 않은 사람의 말은 남기지 않는다.
     *
     * <p>Redis 가 멈춰도 예외를 내지 않는다. 함께 온 품질 기록까지 막히지 않게 하고, 못 둔 말은 직접 교정으로 안내한다.
     *
     * @param startedAt 말하기 시작한 시각. 번역을 기다리는 사이에 동의했어도 그 전에 한 말은 남기지 않는다
     * @param at 통역이 끝난 시각. 늦게 도착해도 이때부터 30분만 둔다
     */
    public void keep(
            RoomParticipant speaker,
            String utteranceId,
            Lang sourceLang,
            String sourceText,
            Map<Lang, String> translations,
            Map<String, Lang> listeners,
            Instant startedAt,
            Instant at) {
        var now = Instant.now();
        var left = Duration.between(now, at.plus(KEEP));
        // 워커의 시계가 빨라도 30분보다 오래 두지 않는다.
        var ttl = left.compareTo(KEEP) > 0 ? KEEP : left;
        // 말한 시각도 앞선 만큼 당긴다. 그대로 쓰면 동의하기 전에 한 말이 남는다.
        var ahead = Duration.between(now, at);
        var spokenAt = ahead.isPositive() ? startedAt.minus(ahead) : startedAt;
        if (ttl.toMillis() <= 0 || !participation.allowsKeepingSpeech(speaker, spokenAt)) return;
        var utterance =
                new Utterance(
                        utteranceId,
                        speaker.participantId(),
                        sourceLang,
                        sourceText,
                        now.plus(ttl).truncatedTo(ChronoUnit.MILLIS),
                        translations,
                        listeners,
                        Map.of());
        try {
            var index = index(speaker);
            redis.opsForSet().add(index, utteranceId);
            redis.expire(index, KEEP);
            var key = key(speaker.roomId(), utteranceId);
            // 워커가 응답을 받지 못해 다시 보낸 말이면 그사이 만든 확인 결과를 남긴다.
            redis.opsForValue().setIfAbsent(key, json.writeValueAsString(utterance), ttl);
            // 확인하고 저장하는 사이에 나갔으면 퇴장 정리가 이 말을 보지 못했을 수 있다. 번호 목록도 이미 지워졌을 수 있어 직접 지운다.
            if (!participation.allowsKeepingSpeech(speaker, spokenAt)) redis.delete(key);
        } catch (DataAccessException error) {
            log.warn("최근 발화를 보관하지 못했다 type={}", error.getClass().getSimpleName());
        }
    }

    Optional<Utterance> find(String roomId, String utteranceId) {
        return Optional.ofNullable(redis.opsForValue().get(key(roomId, utteranceId)))
                .map(value -> json.readValue(value, Utterance.class));
    }

    /**
     * 같은 말을 다시 확인할 때 AI 를 부르지 않게 결과를 함께 둔다. 남은 시간은 늘리지 않는다.
     *
     * @return 그사이 지워진 말이면 되살리지 않고 {@code false}
     */
    boolean addCheck(String roomId, Utterance utterance, UtteranceCheck check) {
        var checks = new HashMap<>(utterance.checks());
        checks.put(check.lang(), check);
        var value =
                json.writeValueAsBytes(
                        new Utterance(
                                utterance.utteranceId(),
                                utterance.speakerId(),
                                utterance.sourceLang(),
                                utterance.sourceText(),
                                utterance.expiresAt(),
                                utterance.translations(),
                                utterance.listeners(),
                                checks));
        var key = key(roomId, utterance.utteranceId()).getBytes(StandardCharsets.UTF_8);
        return Boolean.TRUE.equals(
                redis.execute(
                        (RedisCallback<Boolean>)
                                connection ->
                                        connection
                                                .stringCommands()
                                                .set(
                                                        key,
                                                        value,
                                                        SetCondition.ifPresent(),
                                                        Expiration.keepTtl())));
    }

    /** 방을 나간 사람의 말을 모두 지운다. 지울 것이 없으면 아무 일도 하지 않는다. */
    public void forget(RoomParticipant speaker) {
        var index = index(speaker);
        var ids = redis.opsForSet().members(index);
        if (ids == null || ids.isEmpty()) return;
        redis.delete(ids.stream().map(id -> key(speaker.roomId(), id)).toList());
        redis.delete(index);
    }

    private static String key(String roomId, String utteranceId) {
        return "room:" + roomId + ":utterance:" + utteranceId;
    }

    /** 화자가 나갈 때 지울 발화 번호를 모아 둔다. 만료된 번호가 섞여 있어도 지울 것이 없을 뿐이다. */
    private static String index(RoomParticipant speaker) {
        return "room:" + speaker.roomId() + ":utterances:" + speaker.participantId();
    }
}
