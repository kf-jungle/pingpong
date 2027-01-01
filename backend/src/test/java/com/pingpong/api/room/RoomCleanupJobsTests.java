package com.pingpong.api.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.call.CallConnectionService;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.translation.RecentUtterances;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        properties = {
            "spring.datasource.hikari.maximum-pool-size=1",
            "pingpong.room.presence-interval=1h",
            "livekit.url=http://127.0.0.1:1"
        })
class RoomCleanupJobsTests {
    @Autowired RoomCleanupJobs jobs;
    @Autowired PartyRoomService rooms;
    @Autowired RoomStateService state;
    @Autowired RoomTokenService tokens;
    @Autowired RecentUtterances utterances;
    @Autowired StringRedisTemplate redis;
    @Autowired TransactionTemplate tx;
    @Autowired JdbcClient db;
    @Autowired JsonMapper json;
    @MockitoSpyBean RoomPresence presence;
    @MockitoBean CallConnectionService calls;
    private RoomParticipant me;
    private String token;

    @BeforeEach
    void start() throws Exception {
        // 스케줄러는 중지하고 동일한 DB에서 새 실행기가 이어받게 한다.
        jobs.stop();
        var owner =
                new CurrentUser(
                        CurrentUser.Type.GUEST, null, "g_" + UUID.randomUUID(), UUID.randomUUID());
        var input =
                json.readValue(
                        Files.readString(Path.of("../contracts/room/create.request.json")),
                        CreateRoomRequest.class);
        var created = rooms.create(input, () -> owner, "/i/");
        token = created.roomToken();
        me = tokens.find(token).orElseThrow();
    }

    private int pending() {
        return db.sql("SELECT count(*) FROM room_cleanup_jobs WHERE room_id=?")
                .param(me.roomId())
                .query(Integer.class)
                .single();
    }

    private void retry() {
        db.sql("UPDATE room_cleanup_jobs SET next_attempt_at = now() WHERE room_id=?")
                .param(me.roomId())
                .update();
        var restarted = new RoomCleanupJobs(db, state, tokens, presence, calls, utterances);
        restarted.scan();
        restarted.stop();
    }

    @Test
    @DisplayName("퇴장을 롤백하면 정리 작업과 연결 해제 요청이 남지 않는다")
    void rollback() {
        tx.executeWithoutResult(status -> {
            rooms.leave(me, token);
            assertThat(pending()).isOne();
            status.setRollbackOnly();
        });
        assertThat(pending()).isZero();
        assertThat(tokens.find(token)).contains(me);
        verifyNoInteractions(calls);
    }

    @Test
    @DisplayName("마지막 방의 커밋 후 캐시와 연결이 남아도 재기동 뒤 실제 부재를 확인해야 정리가 끝난다")
    void recoversAfterCommit() {
        var key = "room:" + me.roomId() + ":state";
        var glossary = "room:" + me.roomId() + ":glossary:v1";
        var stale = redis.opsForValue().get(key);
        utterances.keep(
                me,
                "u_1",
                Lang.KO,
                "테스트 문장",
                Map.of(Lang.EN, "test"),
                Map.of("p_2", Lang.EN),
                Instant.now(),
                Instant.now());
        var utterance = "room:" + me.roomId() + ":utterance:u_1";
        assertThat(redis.hasKey(utterance)).isTrue();
        rooms.leave(me, token);
        assertThat(pending()).isOne();
        verify(calls).disconnect(me.roomId(), me.participantId());

        // 커밋 직후 프로세스가 내려가 즉시 정리를 마치지 못한 상태를 재현한다.
        redis.opsForValue().set(key, stale);
        redis.opsForValue().set(glossary, "{}");
        var seen = "room:" + me.roomId() + ":presence:" + me.participantId();
        redis.opsForZSet().add(seen, "observed_from_ms", 1);
        doThrow(new ApiException(ErrorCode.ROOM_SESSION_UNAVAILABLE))
                .doReturn("old")
                .doReturn(null)
                .when(presence)
                .liveSid(me);
        retry();
        assertThat(pending()).isOne();
        assertThat(redis.hasKey(key)).isFalse();
        assertThat(redis.hasKey(glossary)).isFalse();
        assertThat(redis.hasKey(utterance)).isFalse();
        assertThat(redis.hasKey(seen)).isFalse();
        assertThat(tokens.find(token)).isEmpty();
        jobs.scan();
        verify(presence).liveSid(me);
        retry();
        verify(calls, times(2)).disconnect(me.roomId(), me.participantId());
        assertThat(pending()).isOne();
        retry();
        assertThat(pending()).isZero();
        verify(presence, times(2)).clear(me);
    }

    @Test
    @DisplayName("통화가 이미 종료돼도 접속 키 삭제 실패는 다음 회차로 남긴다")
    void redisFailure() {
        rooms.leave(me, token);
        doThrow(new DataAccessResourceFailureException("redis"))
                .doCallRealMethod()
                .when(presence)
                .clear(me);
        doReturn(null).when(presence).liveSid(me);
        retry();
        assertThat(pending()).isOne();
        retry();
        assertThat(pending()).isZero();
    }
}
