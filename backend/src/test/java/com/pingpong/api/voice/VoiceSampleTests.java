package com.pingpong.api.voice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.net.*;
import java.net.http.*;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "VOICE_CLONE_WORKER_TOKEN=local-only-clone-contract-test-token",
            "VOICE_EMBEDDING_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
        })
class VoiceSampleTests {
    @Autowired VoiceSampleService samples;
    @Autowired VoiceNotifications notifications;

    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean
    com.pingpong.api.websocket.RoomEventPublisher publisher;

    @Autowired JdbcTemplate db;
    @Autowired JsonMapper json;
    @MockitoBean VoiceStorage storage;
    @MockitoBean VoiceEmbeddingClient encoder;
    @MockitoBean VoiceTranscriber transcriber;
    @Autowired com.pingpong.api.auth.RoomTokenService tokens;
    @Autowired org.springframework.data.redis.core.StringRedisTemplate redis;
    @Autowired RoomVoiceSync sync;
    @MockitoBean QwenCloneClient model;
    @MockitoBean VoiceProfileClient profiles;
    @Autowired VoiceProfiles registry;
    @LocalServerPort int port;
    private static final CurrentUser guest =
            new CurrentUser(CurrentUser.Type.GUEST, null, "g_test");
    private static final CreateVoiceSampleRequest input =
            new CreateVoiceSampleRequest("voice.wav", "audio/wav", 208044L, null);

    @BeforeEach
    void setup() {
        when(storage.sign(any(), any()))
                .thenAnswer(c ->
                        new CreateVoiceSampleResponse(
                                c.getArgument(0),
                                "https://example-bucket.s3.ap-northeast-2.amazonaws.com/voice-staging/"
                                        + c.getArgument(0),
                                Instant.now().plusSeconds(300)));
    }

    @AfterEach
    void clean() {
        redis.delete("room:voice_test:state");
        redis.delete("room_token:voice_test:p_1");
        db.update("DELETE FROM participants WHERE room_id='voice_test'");
        db.update("DELETE FROM rooms WHERE room_id='voice_test'");
        db.update("DELETE FROM voice_uploads");
        db.update("DELETE FROM voice_profiles");
    }

    private HttpResponse<String> call(HttpClient client, String path, String body)
            throws Exception {
        var builder =
                HttpRequest.newBuilder(
                        URI.create("http://localhost:" + port + "/api/v1/voice-samples" + path));
        if (body == null) builder.DELETE();
        else
            builder.header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body));
        return client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    @DisplayName("버킷 미설정 시 AWS를 호출하지 않고 등록을 거절한다")
    void disabledStorage() {
        try (var disabled = new VoiceStorage("")) {
            assertThatThrownBy(() -> disabled.sign("vs_unconfigured", input))
                    .isInstanceOf(ApiException.class)
                    .hasMessage("VOICE_CLONE_UNAVAILABLE");
        }
    }

    @Test
    @DisplayName("계약대로 발급하고 같은 게스트 세션만 삭제한다")
    void guestOwnership() throws Exception {
        var browser =
                HttpClient.newBuilder()
                        .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
                        .build();
        String body = Files.readString(Path.of("../contracts/voice/create.request.json"));
        assertThat(call(browser, "", body.replace("208044", "3000000")).statusCode())
                .isEqualTo(413);
        assertThat(call(browser, "", body.replace("audio/wav", "text/plain")).statusCode())
                .isEqualTo(422);
        verifyNoInteractions(storage);
        var result = call(browser, "", body);
        assertThat(result.statusCode()).isEqualTo(201);
        var response = json.readTree(result.body());
        var example =
                json.readTree(Files.readString(Path.of("../contracts/voice/create.response.json")));
        assertThat(response.propertyNames()).isEqualTo(example.propertyNames());
        String id = response.get("voice_sample_id").asString();
        var availability =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://localhost:"
                                                + port
                                                + "/api/v1/voice-samples/"
                                                + id
                                                + "/availability"))
                        .GET()
                        .build();
        assertThat(browser.send(availability, HttpResponse.BodyHandlers.discarding()).statusCode())
                .isEqualTo(204);
        assertThat(
                        HttpClient.newHttpClient()
                                .send(availability, HttpResponse.BodyHandlers.discarding())
                                .statusCode())
                .isEqualTo(422);
        assertThat(call(HttpClient.newHttpClient(), "/" + id, null).statusCode()).isEqualTo(404);
        verify(storage, never()).delete(any());
        assertThat(call(browser, "/" + id, null).statusCode()).isEqualTo(204);
        assertThat(browser.send(availability, HttpResponse.BodyHandlers.discarding()).statusCode())
                .isEqualTo(422);
        verify(storage).delete(id);
    }

    @Test
    @DisplayName("소유자와 S3의 크기·형식 검증 후에도 삭제된 자료는 다시 쓸 수 없다")
    void verifyAndRevoke() {
        var id = samples.create(guest, input).voiceSampleId();
        var member = new CurrentUser(CurrentUser.Type.MEMBER, "g_test", null);
        assertThatThrownBy(() -> samples.verifyUpload(member, id)).isInstanceOf(ApiException.class);
        samples.verifyUpload(guest, id);
        verify(storage).verify(id, 208044L, "audio/wav");
        doThrow(new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE))
                .doNothing()
                .when(storage)
                .delete(id);
        assertThatThrownBy(() -> samples.delete(guest, id)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> samples.verifyUpload(guest, id)).isInstanceOf(ApiException.class);
        db.update(
                "UPDATE voice_uploads SET expires_at=now()-interval '10 minutes' WHERE sample_id=?",
                id);
        samples.cleanUp();
        verify(storage, times(2)).delete(id);
        assertThat(db.queryForObject("SELECT count(*) FROM voice_uploads", Integer.class)).isZero();
    }

    @Test
    @DisplayName("게스트가 나가도 다른 참여자가 남으면 유지하고 마지막 퇴장 후 삭제한다")
    void guestRoomEnd() {
        var id = samples.create(guest, input).voiceSampleId();
        db.update(
                "INSERT INTO rooms (room_id,name,game,capacity,visibility) VALUES ('voice_test','테스트','game',2,'private')");
        db.update(
                """
                INSERT INTO participants (participant_id, room_id, guest_id, number,nickname,is_host,
                  speak_lang,listen_lang,interpretation_on,voice_clone_on,voice_sample_id,
                  transcript_consent,ai_processing_consent,voice_sample_consent,left_at)
                VALUES ('p_v1','voice_test','g_test',1,'A',true,'ko','en',true,false,?,false,true,true,now()),
                       ('p_v2','voice_test','g_other',2,'B',false,'ko','en',true,false,null,false,true,true,null)
                """,
                id);
        samples.cleanUp();
        verify(storage, never()).delete(id);
        db.update(
                "UPDATE participants SET voice_sample_id=NULL,voice_sample_consent=false WHERE participant_id='p_v1'");
        samples.cleanUp();
        verify(storage, never()).delete(id);
        db.update("UPDATE participants SET left_at=now() WHERE participant_id='p_v2'");
        samples.cleanUp();
        verify(storage).delete(id);
        assertThatThrownBy(() -> samples.verifyUpload(guest, id)).isInstanceOf(ApiException.class);
    }

    @Test
    @DisplayName("임시 기한이 지나도 사용 중인 게스트 샘플은 다시 켜고 합성할 수 있고 자동 정리로 동의를 바꾸지 않는다")
    void activeRoomOutlivesUpload() {
        var unused = samples.create(guest, input).voiceSampleId();
        var id = samples.create(guest, input).voiceSampleId();
        join(id);
        var me = new com.pingpong.api.auth.RoomParticipant("voice_test", "p_1");
        var token = tokens.issueTokens(me.roomId(), me.participantId()).roomToken();
        var speaker = new VoiceCloneController.Speaker("voice_test", "p_1", id);
        db.update("UPDATE voice_uploads SET clone_ready=true,purge_at=now()-interval '1 hour'");
        samples.select(me, new RoomVoiceController.Selection(null, false, false), token);
        samples.cleanUp();
        verify(storage).delete(unused);
        verify(storage, never()).delete(id);
        samples.checkAvailable(guest, id);
        assertThat(samples.status(me).state()).isEqualTo("ready");
        samples.select(me, new RoomVoiceController.Selection(id, true, false), token);
        assertThat(samples.requireReady(speaker)).isEqualTo(input.sizeBytes());
        db.update("UPDATE participants SET left_at=now() WHERE participant_id='p_1'");
        samples.cleanUp();
        verify(storage).delete(id);
        assertThat(
                        db.queryForObject(
                                "SELECT voice_sample_consent FROM participants WHERE participant_id='p_1'",
                                Boolean.class))
                .isTrue();
    }

    @Test
    @DisplayName("동의 철회로 연결이 끊어지면 즉시 재사용을 거부하고 방이 비기 전에도 녹음을 삭제한다")
    void consentRevocation() {
        var id = samples.create(guest, input).voiceSampleId();
        join(id);
        when(profiles.enabled()).thenReturn(true);
        when(storage.reference(eq(id), anyLong())).thenReturn(new byte[] {1});
        when(model.previewProfile(any(), eq("안녕하세요. 준비되면 함께 출발해요."))).thenReturn(new byte[] {2});
        samples.preview(guest, id);
        var registered = registry.active(id).orElseThrow();
        db.update(
                "UPDATE participants SET voice_sample_consent=false, voice_sample_id=NULL,voice_clone_on=false WHERE participant_id='p_1'");
        assertThatThrownBy(() -> samples.checkAvailable(guest, id))
                .hasMessage("VOICE_SAMPLE_INVALID");
        assertThatThrownBy(() ->
                        samples.requireReady(
                                new VoiceCloneController.Speaker("voice_test", "p_1", id)))
                .hasMessage("VOICE_CLONE_UNAVAILABLE");
        samples.cleanUp();
        verify(storage).delete(id);
        verify(profiles).delete(registered);
        assertThat(registry.active(id)).isEmpty();
    }

    @Test
    @DisplayName("복제 켜기와 동의 철회가 겹쳐도 교착 없이 철회가 완료되고 복제 요청은 거절된다")
    void concurrentRevocation(@Autowired javax.sql.DataSource source) throws Exception {
        var id = samples.create(guest, input).voiceSampleId();
        join(id);
        db.update("UPDATE voice_uploads SET clone_ready=true");
        var me = new com.pingpong.api.auth.RoomParticipant("voice_test", "p_1");
        var token = tokens.issueTokens(me.roomId(), me.participantId()).roomToken();
        try (var executor = Executors.newVirtualThreadPerTaskExecutor();
                var conn = source.getConnection();
                var query = conn.createStatement()) {
            conn.setAutoCommit(false);
            query.execute(
                    "SELECT participant_id FROM participants WHERE participant_id='p_1' FOR UPDATE");
            var pid = query.executeQuery("SELECT pg_backend_pid()");
            pid.next();
            int blocker = pid.getInt(1);
            var toggling =
                    executor.submit(() ->
                            samples.select(
                                    me, new RoomVoiceController.Selection(id, true, false), token));
            try {
                long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
                while (!db.queryForObject(
                        "SELECT EXISTS(SELECT FROM pg_stat_activity WHERE ?=ANY(pg_blocking_pids(pid)))",
                        Boolean.class,
                        blocker)) {
                    if (System.nanoTime() > until) throw new AssertionError("참여자 잠금 대기 확인 실패");
                    Thread.sleep(10);
                }
                query.execute("SET LOCAL lock_timeout='750ms'");
                query.executeUpdate(
                        "UPDATE participants SET voice_sample_consent=false,voice_clone_on=false,voice_sample_id=NULL WHERE participant_id='p_1'");
                conn.commit();
            } finally {
                conn.rollback();
            }
            assertThatThrownBy(() -> toggling.get(5, TimeUnit.SECONDS))
                    .hasCauseInstanceOf(ApiException.class)
                    .hasRootCauseMessage("VOICE_CLONE_UNAVAILABLE");
            assertThat(samples.status(me).voiceSampleConsent()).isFalse();
        }
    }

    @Test
    @DisplayName("같은 사용자가 동시에 발급해도 유효한 주소는 10개까지만 허용한다")
    void simultaneousRequests() throws Exception {
        for (int i = 0; i < 9; i++) samples.create(guest, input);
        // DB 쓰기가 밀린 상황을 재현해 여러 트랜잭션이 마지막 한 자리를 경합하게 한다.
        db.execute(
                """
                CREATE FUNCTION voice_test_delay() RETURNS trigger AS $$
                BEGIN PERFORM pg_sleep(0.1); RETURN NEW; END;
                $$ LANGUAGE plpgsql
                """);
        db.execute(
                "CREATE TRIGGER voice_delay BEFORE INSERT ON voice_uploads FOR EACH ROW EXECUTE FUNCTION voice_test_delay()");
        var start = new CountDownLatch(1);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var tasks = new ArrayList<Future<Integer>>();
            for (int i = 0; i < 20; i++) {
                tasks.add(
                        executor.submit(() -> {
                            start.await();
                            try {
                                samples.create(guest, input);
                                return 1;
                            } catch (ApiException ex) {
                                assertThat(ex.errorCode()).isEqualTo(ErrorCode.TOO_MANY_REQUESTS);
                                return 0;
                            }
                        }));
            }
            start.countDown();
            int successes = 0;
            for (var task : tasks) successes += task.get(10, TimeUnit.SECONDS);
            assertThat(successes).isEqualTo(1);
        } finally {
            db.execute("DROP TRIGGER voice_delay ON voice_uploads");
            db.execute("DROP FUNCTION voice_test_delay()");
        }
    }

    @Test
    @DisplayName("객체를 확인하는 사이 삭제된 샘플은 입장용 검사를 통과하지 못한다")
    void deletedDuringCheck() {
        var id = samples.create(guest, input).voiceSampleId();
        doAnswer(
                        invocation -> {
                            samples.delete(guest, id);
                            return null;
                        })
                .when(storage)
                .verify(id, 208044L, "audio/wav");
        assertThatThrownBy(() -> samples.verifyUpload(guest, id))
                .isInstanceOf(ApiException.class)
                .hasMessage("VOICE_SAMPLE_INVALID");
    }

    @Test
    @DisplayName("삭제 후에도 아직 유효한 서명 주소가 만료되면 객체를 다시 지운다")
    void repeatAfterExpiry() {
        var id = samples.create(guest, input).voiceSampleId();
        samples.delete(guest, id);
        samples.cleanUp();
        verify(storage).delete(id);
        db.update(
                "UPDATE voice_uploads SET expires_at=now()-interval '2 minutes', purge_at=now() WHERE sample_id=?",
                id);
        samples.cleanUp();
        verify(storage, times(2)).delete(id);
        assertThat(db.queryForObject("SELECT count(*) FROM voice_uploads", Integer.class)).isZero();
    }

    private HttpResponse<byte[]> worker(String action, String body, String token) throws Exception {
        var req =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://localhost:"
                                                + port
                                                + "/internal/voice-clones/"
                                                + action))
                        .header("Authorization", "Bearer " + token)
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build();
        return HttpClient.newHttpClient().send(req, HttpResponse.BodyHandlers.ofByteArray());
    }

    @Test
    @DisplayName("목소리 알림과 방 재조회는 같은 방의 동의한 본인에게만 현재 복제 시도를 보여준다")
    void visibleOnlyToOwner() {
        var id = samples.create(guest, input).voiceSampleId();
        join(id);
        var me = new com.pingpong.api.auth.RoomParticipant("voice_test", "p_1");
        db.update(
                "UPDATE voice_uploads SET clone_ready=true,ready_attempt=3 WHERE sample_id=?", id);
        var status = notifications.current(me);
        assertThat(status).isNotNull();
        assertThat(status.attempt()).isEqualTo(3);
        assertThat(status.voiceSampleId()).isEqualTo(id);
        notifications.notifyOwners(id);
        verify(publisher).publishVoiceCloneStatus("voice_test", "p_1", status);
        assertThat(notifications.current(new com.pingpong.api.auth.RoomParticipant("other", "p_1")))
                .isNull();
        db.update("UPDATE participants SET guest_id='g_other' WHERE participant_id='p_1'");
        assertThat(notifications.current(me)).isNull();
        notifications.notifyOwners(id);
        db.update(
                "UPDATE participants SET guest_id='g_test',voice_sample_consent=false,voice_clone_on=false WHERE participant_id='p_1'");
        assertThat(notifications.current(me)).isNull();
        notifications.notifyOwners(id);
        verifyNoMoreInteractions(publisher);
    }

    private void join(String id) {
        db.update(
                "INSERT INTO rooms (room_id,name,game,capacity,visibility) VALUES ('voice_test','테스트','game',2,'private')");
        db.update(
                """
                INSERT INTO participants (participant_id, room_id, guest_id, number,nickname,is_host,
                  speak_lang,listen_lang,interpretation_on,voice_clone_on,voice_sample_id,
                  transcript_consent,ai_processing_consent,voice_sample_consent)
                SELECT 'p_1','voice_test',owner_id,1,'A',true,'ko','en',true,true,sample_id,false,true,true
                FROM voice_uploads WHERE sample_id=?
                """,
                id);
    }

    @Test
    @DisplayName("복제를 켜는 순간 다른 설정이 바뀌면 최신 방 상태에 바로 다시 반영한다")
    void concurrentRoomUpdate(
            @Autowired org.springframework.jdbc.core.simple.JdbcClient jdbc,
            @Autowired org.springframework.transaction.support.TransactionTemplate transactions)
            throws Exception {
        var id = samples.create(guest, input).voiceSampleId();
        join(id);
        db.update("UPDATE voice_uploads SET clone_ready=true");
        String key = "room:voice_test:state";
        String previous =
                """
                {"room_id":"voice_test","version":1,"participants":[{"participant_id":"p_1","voice_clone_on":false}]}
                """;
        // 첫 조회와 조건부 저장 사이에 다른 설정이 먼저 반영된 상황을 만든다.
        var latest = (tools.jackson.databind.node.ObjectNode) json.readTree(previous);
        latest.put("version", 2).put("glossary_version", 7);
        redis.opsForValue()
                .set(key, json.writeValueAsString(latest), java.time.Duration.ofMinutes(3));
        var racing = spy(redis);
        var stale = spy(redis.opsForValue());
        doReturn(previous).when(stale).get(key);
        doReturn(stale, redis.opsForValue()).when(racing).opsForValue();

        new RoomVoiceSync(jdbc, racing, json, transactions).send("p_1");

        var state = json.readTree(redis.opsForValue().get(key));
        assertThat(state.at("/participants/0/voice_clone_on").asBoolean()).isTrue();
        assertThat(state.at("/participants/0/voice_sample_id").asString()).isEqualTo(id);
        assertThat(state.path("glossary_version").asInt()).isEqualTo(7);
        assertThat(state.path("version").asInt()).isEqualTo(3);
        assertThat(redis.getExpire(key)).isPositive();
        assertThat(
                        db.queryForObject(
                                "SELECT count(*) FROM voice_room_updates WHERE participant_id='p_1'",
                                Integer.class))
                .isZero();
    }

    @Test
    @DisplayName("업로드만으로는 준비되지 않고 동의한 소유자의 미리 듣기 성공 후에만 해당 화자에게 합성한다")
    void cloneContract() throws Exception {
        var browser =
                HttpClient.newBuilder()
                        .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
                        .build();
        var root = Path.of("../contracts/voice");
        String id =
                json.readTree(
                                call(
                                                browser,
                                                "",
                                                Files.readString(
                                                        root.resolve("create.request.json")))
                                        .body())
                        .get("voice_sample_id")
                        .asString();
        join(id);
        String path = "/" + id + "/preview";
        String consent = Files.readString(root.resolve("preview.request.json"));
        String check =
                Files.readString(root.resolve("check.request.json"))
                        .replace("r_123", "voice_test")
                        .replace("vs_123", id);
        String referenceJson =
                Files.readString(root.resolve("reference.response.json")).replace("vs_123", id);
        when(storage.referenceUrl(id))
                .thenReturn(json.readTree(referenceJson).get("ref_audio").asString());
        String token = "local-only-clone-contract-test-token";
        assertThat(worker("check", check, "wrong").statusCode()).isIn(401, 403);
        assertThat(worker("check", check, token).statusCode()).isEqualTo(409);
        assertThat(call(browser, path, consent.replace("true", "false")).statusCode())
                .isEqualTo(422);
        assertThat(call(HttpClient.newHttpClient(), path, consent).statusCode()).isEqualTo(422);
        verifyNoInteractions(model);
        byte[] reference = {1, 2};
        byte[] audio = {3, 4};
        when(storage.reference(eq(id), anyLong())).thenReturn(reference);
        when(model.synthesize(eq(reference), anyString(), anyString())).thenReturn(audio);
        var preview = call(browser, path, consent);
        assertThat(preview.statusCode()).isEqualTo(200);
        assertThat(preview.headers().firstValue("Cache-Control")).contains("no-store");
        assertThat(worker("check", check, token).statusCode()).isEqualTo(204);
        assertThat(worker("check", check.replace("p_1", "p_2"), token).statusCode()).isEqualTo(403);
        var result = worker("reference", check, token);
        assertThat(result.statusCode()).isEqualTo(200);
        assertThat(json.readTree(result.body())).isEqualTo(json.readTree(referenceJson));
        assertThat(result.headers().firstValue("Cache-Control")).contains("no-store");
        verify(model, times(1)).synthesize(any(), anyString(), anyString());
        verify(storage, times(1)).reference(anyString(), anyLong());
        for (String setting : new String[] {"voice_clone_on", "ai_processing_consent"}) {
            db.update("UPDATE participants SET " + setting + "=false WHERE room_id='voice_test'");
            assertThat(worker("reference", check, token).statusCode())
                    .isEqualTo(setting.equals("ai_processing_consent") ? 403 : 409);
            db.update("UPDATE participants SET " + setting + "=true WHERE room_id='voice_test'");
        }
        db.update("UPDATE participants SET guest_id='other' WHERE room_id='voice_test'");
        assertThat(worker("check", check, token).statusCode()).isEqualTo(409);
        db.update(
                "UPDATE participants SET guest_id=(SELECT owner_id FROM voice_uploads WHERE sample_id=?), left_at=now() WHERE room_id='voice_test'",
                id);
        assertThat(worker("check", check, token).statusCode()).isEqualTo(403);
        assertThat(call(browser, "/" + id, null).statusCode()).isEqualTo(204);
        assertThat(call(browser, path, consent).statusCode()).isEqualTo(422);
    }

    @Test
    @DisplayName("등록 모드로 바꾸면 기존 주소 방식 샘플은 등록과 미리 듣기를 마쳐야 사용 가능하다")
    void legacySampleNeedsProfile() {
        var id = samples.create(guest, input).voiceSampleId();
        join(id);
        var me = new com.pingpong.api.auth.RoomParticipant("voice_test", "p_1");
        var token = tokens.issueTokens(me.roomId(), me.participantId()).roomToken();
        var speaker = new VoiceCloneController.Speaker("voice_test", "p_1", id);
        db.update("UPDATE voice_uploads SET clone_ready=true WHERE sample_id=?", id);
        assertThat(samples.status(me).voiceCloneOn()).isTrue();
        when(profiles.enabled()).thenReturn(true);
        assertThat(samples.status(me).voiceCloneOn()).isFalse();
        assertThat(samples.status(me).state()).isNotEqualTo("ready");
        assertThatThrownBy(() -> samples.requireReady(speaker))
                .hasMessage("VOICE_CLONE_UNAVAILABLE");
        assertThatThrownBy(() ->
                        samples.select(
                                me, new RoomVoiceController.Selection(id, true, false), token))
                .hasMessage("VOICE_CLONE_UNAVAILABLE");
        when(storage.reference(eq(id), anyLong())).thenReturn(new byte[] {1});
        when(model.previewProfile(any(), eq("안녕하세요. 준비되면 함께 출발해요.")))
                .thenThrow(new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE))
                .thenReturn(new byte[] {2});
        assertThatThrownBy(() -> samples.preview(guest, id)).hasMessage("VOICE_CLONE_UNAVAILABLE");
        assertThat(samples.status(me).state()).isEqualTo("failed");
        samples.preview(guest, id);
        assertThat(samples.status(me).voiceCloneOn()).isTrue();
        assertThat(samples.reference(speaker)).containsOnlyKeys("voice");
        verify(storage, never()).referenceUrl(anyString());
    }

    @Test
    @DisplayName("WAV를 한 번 등록하고 미리 듣기와 통화에서 등록명을 재사용하며 삭제 실패는 별개로 재시도한다")
    void reuseAndRemove() throws Exception {
        var id = samples.create(guest, input).voiceSampleId();
        join(id);
        when(profiles.enabled()).thenReturn(true);
        when(storage.reference(eq(id), anyLong())).thenReturn(new byte[] {1});
        when(model.previewProfile(any(), eq("안녕하세요. 준비되면 함께 출발해요."))).thenReturn(new byte[] {2});
        samples.preview(guest, id);
        var registration = registry.active(id).orElseThrow();
        db.update("UPDATE voice_uploads SET preview_after=NULL WHERE sample_id=?", id);
        samples.preview(guest, id);
        verify(profiles).register(registration, new byte[] {1});
        verify(model, times(2)).previewProfile(registration, "안녕하세요. 준비되면 함께 출발해요.");
        verify(storage).reference(eq(id), anyLong());
        String check =
                Files.readString(Path.of("../contracts/voice/check.request.json"))
                        .replace("r_123", "voice_test")
                        .replace("vs_123", id);
        var expected =
                Files.readString(Path.of("../contracts/voice/profile.response.json"))
                        .replace(
                                "pp_1234567890abcdef1234567890abcdef",
                                VoiceProfileClient.name(registration));
        for (int n = 0; n < 2; n++) {
            var result = worker("reference", check, "local-only-clone-contract-test-token");
            assertThat(result.statusCode()).isEqualTo(200);
            assertThat(json.readTree(result.body())).isEqualTo(json.readTree(expected));
        }
        verify(storage, never()).referenceUrl(anyString());
        doThrow(new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE))
                .doNothing()
                .when(profiles)
                .delete(registration);
        samples.delete(guest, id);
        verify(storage).delete(id);
        verify(profiles).delete(registration);
        assertThat(registry.active(id)).isEmpty();
        assertThat(worker("reference", check, "local-only-clone-contract-test-token").statusCode())
                .isEqualTo(409);
        db.update("UPDATE voice_profiles SET delete_after=now()");
        registry.cleanUp();
        verify(profiles, times(2)).delete(registration);
        assertThat(db.queryForObject("SELECT count(*) FROM voice_profiles", Integer.class))
                .isZero();
    }

    @Test
    @DisplayName("등록 직후 첫 합성이 실패하면 등록명을 활성화하지 않고 모델에서 제거한다")
    void failedFirstSynthesis() {
        var id = samples.create(guest, input).voiceSampleId();
        when(profiles.enabled()).thenReturn(true);
        when(storage.reference(eq(id), anyLong())).thenReturn(new byte[] {1});
        when(model.previewProfile(any(), eq("안녕하세요. 준비되면 함께 출발해요.")))
                .thenAnswer(call -> {
                    assertThat(registry.active(id)).isEmpty();
                    throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
                });
        assertThatThrownBy(() -> samples.preview(guest, id)).hasMessage("VOICE_CLONE_UNAVAILABLE");
        var registration = org.mockito.ArgumentCaptor.forClass(java.util.UUID.class);
        var order = inOrder(profiles, model);
        order.verify(profiles).register(registration.capture(), any());
        order.verify(model).previewProfile(registration.getValue(), "안녕하세요. 준비되면 함께 출발해요.");
        order.verify(profiles).delete(registration.getValue());
        assertThat(registry.active(id)).isEmpty();
        verify(model, never()).synthesize(any(), anyString(), anyString());
    }

    @Test
    @DisplayName("등록 중 삭제된 화자는 뒤늦은 성공으로 활성화되지 않고 모델에서도 제거한다")
    void deletedWhileRegistering() {
        var id = samples.create(guest, input).voiceSampleId();
        when(profiles.enabled()).thenReturn(true);
        when(storage.reference(eq(id), anyLong())).thenReturn(new byte[] {1});
        doAnswer(
                        call -> {
                            samples.delete(guest, id);
                            return null;
                        })
                .when(profiles)
                .register(any(), any());
        assertThatThrownBy(() -> samples.preview(guest, id)).hasMessage("VOICE_SAMPLE_INVALID");
        verify(profiles).delete(any());
        verifyNoInteractions(model);
        assertThat(db.queryForObject("SELECT count(*) FROM voice_profiles", Integer.class))
                .isZero();
    }

    @Test
    @DisplayName("등록 응답이 끊긴 경우에도 만료된 삭제 예약으로 모델의 늦은 등록을 정리한다")
    void unknownRegistration() {
        var id = samples.create(guest, input).voiceSampleId();
        when(profiles.enabled()).thenReturn(true);
        when(storage.reference(eq(id), anyLong())).thenReturn(new byte[] {1});
        doThrow(new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE))
                .when(profiles)
                .register(any(), any());
        assertThatThrownBy(() -> samples.preview(guest, id)).hasMessage("VOICE_CLONE_UNAVAILABLE");
        assertThat(registry.active(id)).isEmpty();
        verifyNoInteractions(model);
        db.update("UPDATE voice_profiles SET delete_after=now()");
        registry.cleanUp();
        verify(profiles).delete(any());
    }

    @Test
    @DisplayName("미리 듣기나 읽기 주소 발급 도중 삭제하면 늦은 응답을 버린다")
    void revokeDuringModel() {
        var id = samples.create(guest, input).voiceSampleId();
        when(storage.reference(eq(id), anyLong())).thenReturn(new byte[] {1});
        when(model.synthesize(any(), anyString(), anyString()))
                .thenAnswer(inv -> {
                    samples.delete(guest, id);
                    return new byte[] {1};
                });
        assertThatThrownBy(() -> samples.preview(guest, id)).hasMessage("VOICE_SAMPLE_INVALID");
        var second = samples.create(guest, input).voiceSampleId();
        join(second);
        db.update("UPDATE voice_uploads SET clone_ready=true WHERE sample_id=?", second);
        when(storage.referenceUrl(second))
                .thenAnswer(inv -> {
                    samples.delete(guest, second);
                    return "https://example.invalid/deleted";
                });
        var speaker = new VoiceCloneController.Speaker("voice_test", "p_1", second);
        assertThatThrownBy(() -> samples.reference(speaker)).hasMessage("VOICE_CLONE_UNAVAILABLE");
        assertThatThrownBy(() -> samples.requireReady(speaker))
                .hasMessage("VOICE_CLONE_UNAVAILABLE");
    }

    @Test
    @DisplayName("세 문장을 순서대로 나누며 잘못된 길이와 동의 누락, 여섯 번째 요청은 거절한다")
    void recognize() throws Exception {
        var browser =
                HttpClient.newBuilder()
                        .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
                        .build();
        var root = Path.of("../contracts/voice");
        var id =
                json.readTree(
                                call(
                                                browser,
                                                "",
                                                Files.readString(
                                                        root.resolve("create.request.json")))
                                        .body())
                        .get("voice_sample_id")
                        .asString();
        var path = "/" + id + "/recognize";
        var body = Files.readString(root.resolve("recognize.request.json"));
        assertThat(call(browser, path, body.replace("true", "false")).statusCode()).isEqualTo(422);
        assertThat(call(browser, path, body.replace("32000", "31000")).statusCode()).isEqualTo(422);
        assertThat(call(HttpClient.newHttpClient(), path, body).statusCode()).isEqualTo(422);
        verifyNoInteractions(transcriber);
        byte[] wav = new byte[208044];
        wav[44] = 1;
        wav[72044] = 2;
        wav[144044] = 3;
        when(storage.reference(id, 208044L)).thenReturn(wav);
        when(transcriber.recognize(any()))
                .thenAnswer(c -> {
                    byte[] clip = c.getArgument(0);
                    assertThat(clip).hasSize(64044);
                    return "문장" + clip[44];
                });
        var response = call(browser, path, body);
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.headers().firstValue("Cache-Control")).contains("no-store");
        assertThat(json.readTree(response.body()).path("texts"))
                .isEqualTo(json.valueToTree(java.util.List.of("문장1", "문장2", "문장3")));
        for (int n = 0; n < 4; n++)
            assertThat(call(browser, path, body).statusCode()).isEqualTo(200);
        assertThat(call(browser, path, body).statusCode()).isEqualTo(429);
        verify(transcriber, times(15)).recognize(any());
    }

    private HttpResponse<String> settings(String token, String body) throws Exception {
        var builder =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://localhost:"
                                                + port
                                                + "/api/v1/rooms/voice_test/participants/me/voice-sample"))
                        .header("Authorization", "Bearer " + token)
                        .header("Content-Type", "application/json");
        if (body != null) builder.PUT(HttpRequest.BodyPublishers.ofString(body));
        return HttpClient.newHttpClient()
                .send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    @DisplayName("방 토큰과 동의, 소유권을 확인하고 켜기·끄기·삭제를 Redis에 반영한다")
    void selection() throws Exception {
        var id = samples.create(guest, input).voiceSampleId();
        join(id);
        db.update(
                "UPDATE participants SET voice_clone_on=false,voice_sample_id=NULL WHERE room_id='voice_test'");
        var token = tokens.issueTokens("voice_test", "p_1").roomToken();
        String key = "room:voice_test:state";
        redis.opsForValue().set(key, "잘못된 JSON", java.time.Duration.ofMinutes(3));
        var root = Path.of("../contracts/voice");
        String body = Files.readString(root.resolve("bind.request.json")).replace("vs_123", id);
        assertThat(settings("wrong", body).statusCode()).isEqualTo(401);
        assertThat(json.readTree(settings(token, null).body()).path("state").asString())
                .isEqualTo("none");
        assertThat(settings(token, body).statusCode()).isEqualTo(409);
        var other =
                samples.create(new CurrentUser(CurrentUser.Type.GUEST, null, "g_other"), input)
                        .voiceSampleId();
        db.update("UPDATE voice_uploads SET clone_ready=true");
        assertThat(settings(token, body.replace(id, other)).statusCode()).isEqualTo(409);
        db.update("UPDATE participants SET voice_sample_consent=false WHERE room_id='voice_test'");
        assertThat(settings(token, body).statusCode()).isEqualTo(409);
        db.update("UPDATE participants SET voice_sample_consent=true WHERE room_id='voice_test'");
        var result = settings(token, body);
        assertThat(result.statusCode()).isEqualTo(200);
        assertThat(json.readTree(result.body()))
                .isEqualTo(
                        json.readTree(
                                Files.readString(root.resolve("bind.response.json"))
                                        .replace("vs_123", id)));
        assertThat(
                        db.queryForObject(
                                "SELECT retry_at>now() FROM voice_room_updates WHERE participant_id='p_1'",
                                Boolean.class))
                .isTrue();
        redis.opsForValue()
                .set(
                        key,
                        """
                        {"room_id":"voice_test","version":4,"participants":[{"participant_id":"p_1","voice_clone_on":false},{"participant_id":"p_2","voice_clone_on":false}]}
                        """,
                        java.time.Duration.ofMinutes(3));
        db.update("UPDATE voice_room_updates SET retry_at=now()");
        sync.retry();
        var state = json.readTree(redis.opsForValue().get(key));
        assertThat(state.path("version").asInt()).isEqualTo(5);
        assertThat(state.at("/participants/0/voice_sample_id").asString()).isEqualTo(id);
        assertThat(state.at("/participants/1/voice_clone_on").asBoolean()).isFalse();
        assertThat(redis.getExpire(key)).isPositive();
        assertThat(settings(token, body.replace("true", "false")).statusCode()).isEqualTo(200);
        assertThat(
                        json.readTree(redis.opsForValue().get(key))
                                .at("/participants/0/voice_clone_on")
                                .asBoolean())
                .isFalse();
        assertThat(settings(token, body).statusCode()).isEqualTo(200);
        doThrow(new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE)).when(storage).delete(id);
        assertThatThrownBy(() -> samples.delete(guest, id)).hasMessage("VOICE_CLONE_UNAVAILABLE");
        var after = json.readTree(redis.opsForValue().get(key));
        assertThat(after.at("/participants/0/voice_sample_id").isNull()).isTrue();
        assertThat(after.path("version").asInt()).isEqualTo(9);
        assertThat(
                        json.readTree(settings(token, null).body())
                                .path("voice_sample_consent")
                                .asBoolean())
                .isFalse();
        assertThat(settings(token, body).statusCode()).isEqualTo(409);
    }

    @Test
    @DisplayName("이전 탭의 지연된 복제 켜기와 끄기는 새 탭의 설정과 동의 이력을 바꾸지 않는다")
    void rejectsReplacedTokenAfterAuthentication() {
        var id = samples.create(guest, input).voiceSampleId();
        var next = samples.create(guest, input).voiceSampleId();
        join(id);
        db.update("UPDATE voice_uploads SET clone_ready=true");
        var old = tokens.issueTokens("voice_test", "p_1").roomToken();
        // 이전 요청은 이미 인증 필터를 통과한 상태다.
        var me = tokens.find(old).orElseThrow();
        tokens.replace(me, tokens.currentHash(me), null);
        var before = samples.status(me);
        assertThat(before.voiceCloneOn()).isTrue();
        assertThatThrownBy(() ->
                        samples.select(
                                me, new RoomVoiceController.Selection(null, false, false), old))
                .hasMessage("ROOM_TOKEN_INVALID");
        assertThat(samples.status(me)).isEqualTo(before);
        db.update(
                "UPDATE participants SET voice_sample_consent=false,voice_sample_id=NULL,voice_clone_on=false WHERE room_id='voice_test'");
        var off = samples.status(me);
        var history =
                "SELECT count(*) FROM consent_history WHERE actor_id='p_1' AND room_id='voice_test'";
        var count = db.queryForObject(history, Integer.class);
        assertThatThrownBy(() ->
                        samples.select(
                                me, new RoomVoiceController.Selection(next, true, true), old))
                .hasMessage("ROOM_TOKEN_INVALID");
        assertThat(samples.status(me)).isEqualTo(off);
        assertThat(db.queryForObject(history, Integer.class)).isEqualTo(count);
    }

    @Test
    @DisplayName("목소리 동의만 바꾸고 이전 샘플의 삭제 알림이 현재 설정을 덮어쓰지 않는다")
    @org.springframework.transaction.annotation.Transactional
    void replaceSample() {
        // PP-13이 없는 단독 테스트에서도 현재 연결의 동의 이력을 확인한다.
        db.execute(
                """
                CREATE TEMP TABLE consent_history (event_id uuid,actor_id text,room_id text,action text,
                 ai_processing boolean, voice_sample boolean, transcript boolean,expires_at timestamptz)
                ON COMMIT DROP
                """);
        String old = samples.create(guest, input).voiceSampleId();
        String next = samples.create(guest, input).voiceSampleId();
        join(old);
        db.update("UPDATE voice_uploads SET clone_ready=true");
        db.update(
                "UPDATE participants SET voice_sample_consent=false,voice_sample_id=NULL,voice_clone_on=false,transcript_consent=true WHERE participant_id='p_1'");
        var me = new com.pingpong.api.auth.RoomParticipant("voice_test", "p_1");
        var token = tokens.issueTokens(me.roomId(), me.participantId()).roomToken();
        var status = samples.select(me, new RoomVoiceController.Selection(next, true, true), token);
        assertThat(status.voiceSampleConsent()).isTrue();
        assertThat(status.transcriptConsent()).isTrue();
        // 첫 응답을 잃은 클라이언트가 같은 PUT을 반복해도 동의 이력은 한 번만 남긴다.
        assertThat(samples.select(me, new RoomVoiceController.Selection(next, true, true), token))
                .isEqualTo(status);
        samples.delete(guest, old);
        assertThat(samples.status(me)).isEqualTo(status);
        assertThat(
                        db.queryForObject(
                                "SELECT count(*) FROM voice_room_updates WHERE participant_id='p_1' AND deleted_sample_id=?",
                                Integer.class,
                                old))
                .isOne();
        samples.delete(guest, next);
        assertThat(samples.status(me).voiceSampleConsent()).isFalse();
        assertThat(
                        db.queryForList(
                                "SELECT voice_sample FROM consent_history WHERE transcript AND ai_processing AND actor_id='p_1'",
                                Boolean.class))
                .containsExactlyInAnyOrder(true, false);
    }

    @Test
    @DisplayName("미리 듣기를 다시 시도해 성공하면 그 뒤의 재생 오류로 준비 상태가 바뀌지 않는다")
    void retryPreview() {
        var id = samples.create(guest, input).voiceSampleId();
        join(id);
        var me = new com.pingpong.api.auth.RoomParticipant("voice_test", "p_1");
        when(storage.reference(eq(id), anyLong())).thenReturn(new byte[] {1});
        when(model.synthesize(any(), anyString(), anyString()))
                .thenThrow(new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE))
                .thenReturn(new byte[] {1})
                .thenThrow(new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE));
        assertThatThrownBy(() -> samples.preview(guest, id)).hasMessage("VOICE_CLONE_UNAVAILABLE");
        assertThat(samples.status(me).state()).isEqualTo("failed");
        samples.preview(guest, id);
        assertThat(samples.status(me).state()).isEqualTo("ready");
        assertThatThrownBy(() -> samples.preview(guest, id)).hasMessage("TOO_MANY_REQUESTS");
        db.update("UPDATE voice_uploads SET preview_after=NULL");
        assertThatThrownBy(() -> samples.preview(guest, id)).hasMessage("VOICE_CLONE_UNAVAILABLE");
        assertThat(samples.status(me).state()).isEqualTo("ready");
        assertThat(
                        db.queryForObject(
                                "SELECT ready_attempt FROM voice_uploads WHERE sample_id=?",
                                Integer.class,
                                id))
                .isEqualTo(2);
    }

    @Test
    @DisplayName("숫자와 문자열을 동의로 간주하거나 소수인 녹음 길이를 절삭하지 않는다")
    void rejectCoercedInput() throws Exception {
        try (var client = HttpClient.newHttpClient()) {
            for (var invalid : java.util.List.of("-1", "1", "\"true\"")) {
                String body = "{\"consent\":" + invalid + "}";
                assertThat(call(client, "/vs_me/preview", body).statusCode()).isEqualTo(422);
                assertThat(
                                call(
                                                client,
                                                "/vs_me/recognize",
                                                "{\"clip_samples\":[8000,8000,8000],\"consent\":"
                                                        + invalid
                                                        + "}")
                                        .statusCode())
                        .isEqualTo(422);
                for (String selection :
                        java.util.List.of(
                                "{\"voice_clone_on\":" + invalid + "}",
                                "{\"voice_clone_on\":true,\"grant_voice_consent\":"
                                        + invalid
                                        + "}")) {
                    assertThatThrownBy(() ->
                                    json.readValue(selection, RoomVoiceController.Selection.class))
                            .isInstanceOf(tools.jackson.core.JacksonException.class);
                }
            }
            assertThat(
                            call(
                                            client,
                                            "/vs_me/recognize",
                                            "{\"consent\":true,\"clip_samples\":[8000.8,8000,8000]}")
                                    .statusCode())
                    .isEqualTo(422);
            assertThat(
                            call(
                                            client,
                                            "",
                                            "{\"file_name\":\"voice.wav\",\"content_type\":\"audio/wav\",\"size_bytes\":10.9}")
                                    .statusCode())
                    .isEqualTo(422);
            verifyNoInteractions(storage, transcriber, model);
        }
    }

    @Test
    @DisplayName("등록 모드 전환 후 방 상세의 복제 준비 상태가 설정 조회와 일치한다")
    void agreesOnReadinessAfterProfileSwitch() {
        var id = samples.create(guest, input).voiceSampleId();
        join(id);
        var me = new com.pingpong.api.auth.RoomParticipant("voice_test", "p_1");
        var token = tokens.issueTokens(me.roomId(), me.participantId()).roomToken();
        db.update("UPDATE voice_uploads SET clone_ready=true WHERE sample_id=?", id);
        when(profiles.enabled()).thenReturn(true);
        assertThatThrownBy(() ->
                        samples.select(
                                me, new RoomVoiceController.Selection(id, true, false), token))
                .hasMessage("VOICE_CLONE_UNAVAILABLE");
        var status = notifications.current(me);
        assertThat(status.state()).isEqualTo(com.pingpong.api.call.VoiceCloneState.COLLECTING);
        assertThat(samples.status(me).state()).isEqualTo("collecting");
        notifications.notifyOwners(id);
        verify(publisher).publishVoiceCloneStatus("voice_test", "p_1", status);
    }

    @Autowired RoomEnrollment automatic;

    @Nested
    @DisplayName("통화에서 한 번만 등록하는 임시 목소리")
    class Automatic {
        private final com.pingpong.api.auth.RoomParticipant me =
                new com.pingpong.api.auth.RoomParticipant("voice_test", "p_1");
        private String token;

        @BeforeEach
        void enter() {
            db.update(
                    "INSERT INTO rooms (room_id,name,game,capacity,visibility) VALUES ('voice_test','테스트','game',3,'private')");
            db.update(
                    """
                    INSERT INTO participants (participant_id, room_id, guest_id, number,nickname,is_host,
                         speak_lang,listen_lang,interpretation_on,voice_clone_on,
                         transcript_consent,ai_processing_consent,voice_sample_consent)
                    VALUES ('p_1','voice_test','g_test',1,'A',true,'ko','en',true,false,false,true,false),
                           ('p_auto_listener','voice_test','g_listener',2,'B',false,'en','ko',true,false,false,true,false)
                    """);
            token = tokens.issueTokens(me.roomId(), me.participantId()).roomToken();
        }

        @AfterEach
        void removeMember() {
            db.update("DELETE FROM participants WHERE participant_id='p_1'");
            db.update("DELETE FROM users WHERE user_id='auto_member'");
        }

        HttpResponse<String> send(String method, String suffix, String body) throws Exception {
            var request =
                    HttpRequest.newBuilder(
                                    URI.create(
                                            "http://localhost:"
                                                    + port
                                                    + "/api/v1/rooms/voice_test/participants/me/voice-sample/automatic"
                                                    + suffix))
                            .header("Authorization", "Bearer " + token)
                            .header("Content-Type", "application/json")
                            .method(method, HttpRequest.BodyPublishers.ofString(body))
                            .build();
            return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
        }

        byte[] automaticSignal() {
            byte[] signal = new byte[(int) VoiceAudio.AUTOMATIC_BYTES];
            var buffer = java.nio.ByteBuffer.wrap(signal).order(java.nio.ByteOrder.LITTLE_ENDIAN);
            for (int i = 44; i < signal.length; i += 2) {
                buffer.putShort(i, (short) (6000 * Math.sin((i - 44) * Math.PI * 220 / 16000)));
            }
            return signal;
        }

        String collect() {
            String id = automatic.begin(me, token, null).voiceSampleId();
            when(storage.reference(id, VoiceAudio.AUTOMATIC_BYTES)).thenReturn(automaticSignal());
            return id;
        }

        VoiceCloneController.Speaker speaker(String id) {
            return new VoiceCloneController.Speaker("voice_test", "p_1", id);
        }

        @Test
        @DisplayName("통역 동의만 있거나 복제 동의가 문자열이면 발급하지 않는다")
        void optIn() throws Exception {
            for (String body :
                    java.util.List.of(
                            "{}",
                            "{\"grant_voice_consent\":false}",
                            "{\"grant_voice_consent\":\"true\"}"))
                assertThat(send("POST", "", body).statusCode()).isEqualTo(422);
            db.update(
                    "UPDATE participants SET ai_processing_consent=false WHERE participant_id='p_1'");
            assertThat(send("POST", "", "{\"grant_voice_consent\":true}").statusCode())
                    .isEqualTo(409);
            verifyNoInteractions(storage, model);
            assertThat(samples.status(me).voiceSampleConsent()).isFalse();
        }

        @Test
        @DisplayName("게스트는 대기 중 기본음, 준비 후 복제음을 사용하고 해제한 즉시 권한이 사라진다")
        void lifecycle() throws Exception {
            var root = Path.of("../contracts/voice");
            var begin = send("POST", "", Files.readString(root.resolve("automatic.request.json")));
            assertThat(begin.statusCode()).isEqualTo(201);
            String id = json.readTree(begin.body()).get("voice_sample_id").asString();
            var status = samples.status(me);
            assertThat(status.automatic()).isTrue();
            assertThat(status.state()).isEqualTo("collecting");
            assertThat(status.voiceCloneOn()).isFalse();
            assertThatThrownBy(() -> samples.requireReady(speaker(id)))
                    .isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> automatic.begin(me, token, null))
                    .isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> samples.verifyUpload(guest, id))
                    .isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> samples.preview(guest, id)).isInstanceOf(ApiException.class);
            when(storage.reference(id, VoiceAudio.AUTOMATIC_BYTES)).thenReturn(automaticSignal());
            when(profiles.enabled()).thenReturn(true);
            when(model.previewProfile(any(), eq("안녕하세요."))).thenReturn(new byte[] {1});
            var ready = send("POST", "/" + id + "/complete", "");
            assertThat(ready.statusCode()).isEqualTo(200);
            String expected =
                    Files.readString(root.resolve("automatic.response.json")).replace("vs_123", id);
            assertThat(json.readTree(ready.body())).isEqualTo(json.readTree(expected));
            assertThat(samples.requireReady(speaker(id))).isEqualTo(VoiceAudio.AUTOMATIC_BYTES);
            var registration = registry.active(id).orElseThrow();
            assertThatThrownBy(() -> automatic.complete(me, id, token))
                    .isInstanceOf(ApiException.class);
            assertThatThrownBy(() ->
                            samples.select(
                                    me, new RoomVoiceController.Selection(id, true, true), token))
                    .isInstanceOf(ApiException.class);
            verify(profiles, times(1)).register(eq(registration), any());
            verify(model).previewProfile(registration, "안녕하세요.");
            verifyNoInteractions(transcriber);
            assertThat(send("DELETE", "/" + id, "").statusCode()).isEqualTo(200);
            assertThat(samples.status(me).voiceSampleConsent()).isFalse();
            assertThatThrownBy(() -> samples.reference(speaker(id)))
                    .isInstanceOf(ApiException.class);
            samples.requireActive(speaker(id));
            samples.cleanUp();
            verify(profiles).delete(registration);
            verify(storage).delete(id);
        }

        @Test
        @DisplayName("등록 화자 기능이 꺼져 있어도 자동 등록 확인은 짧은 합성 한 번만 요청한다")
        void shortProbeWithoutProfile() {
            var id = collect();
            when(model.synthesize(any(), eq("안녕하세요."), eq("ko"))).thenReturn(new byte[] {1});
            var status = automatic.complete(me, id, token);
            assertThat(status.voiceCloneOn()).isTrue();
            assertThat(status.state()).isEqualTo("ready");
            verify(model).synthesize(eq(automaticSignal()), eq("안녕하세요."), eq("ko"));
            verifyNoMoreInteractions(model);
            verifyNoInteractions(transcriber);
        }

        @Test
        @DisplayName("철회 후 다른 시도를 시작하면 이전 등록 완료와 취소 요청 모두 새 시도를 바꾸지 못한다")
        void cancelDuringRegistration() {
            when(profiles.enabled()).thenReturn(true);
            var id = collect();
            var next = new java.util.concurrent.atomic.AtomicReference<String>();
            when(model.previewProfile(any(), eq("안녕하세요.")))
                    .thenAnswer(call -> {
                        automatic.cancel(me, id, token);
                        next.set(automatic.begin(me, token, null).voiceSampleId());
                        return new byte[] {1};
                    });
            assertThatThrownBy(() -> automatic.complete(me, id, token))
                    .isInstanceOf(ApiException.class);
            assertThat(next.get()).isNotNull();
            var current = automatic.cancel(me, id, token);
            assertThat(current.voiceSampleId()).isEqualTo(next.get());
            assertThat(current.voiceCloneOn()).isFalse();
            assertThat(current.state()).isEqualTo("collecting");
            verify(profiles).delete(any());
            assertThat(registry.active(id)).isEmpty();
        }

        @Test
        @DisplayName("다른 탭의 늦은 끄기 요청은 새로 수집하는 목소리를 취소하지 않는다")
        void staleDisableDoesNotCancelReplacement() throws Exception {
            String first = collect();
            automatic.cancel(me, first, token);
            String next = automatic.begin(me, token, null).voiceSampleId();
            String disable = Files.readString(Path.of("../contracts/voice/disable.request.json"));

            var stale = settings(token, disable.replace("vs_123", first));
            assertThat(stale.statusCode()).isEqualTo(200);
            var current = json.readTree(stale.body());
            assertThat(current.required("voice_sample_id").asString()).isEqualTo(next);
            assertThat(current.required("voice_sample_consent").asBoolean()).isTrue();
            assertThat(current.required("state").asString()).isEqualTo("collecting");

            assertThat(settings(token, disable.replace("vs_123", next)).statusCode())
                    .isEqualTo(200);
            assertThat(samples.status(me).voiceSampleId()).isNull();
        }

        private CurrentUser asMember() {
            db.update(
                    "INSERT INTO users(user_id,nickname,tag,ai_processing_consent) VALUES('auto_member','Auto','5522',true)");
            db.update(
                    "UPDATE participants SET guest_id=NULL,user_id='auto_member' WHERE participant_id='p_1'");
            when(encoder.extract(any())).thenReturn(vector());
            when(model.previewVector(any(), any())).thenReturn(new byte[] {1, 2, 3});
            return new CurrentUser(CurrentUser.Type.MEMBER, "auto_member", null);
        }

        @Test
        void guestEntryConsentIsOptionalAndSingleUse() {
            db.update(
                    "UPDATE participants SET voice_sample_consent=false WHERE participant_id='p_1'");
            assertThatThrownBy(() -> automatic.begin(me, token, null, true))
                    .hasMessage("CONSENT_REQUIRED");
            db.update(
                    "UPDATE participants SET auto_voice_pending=true,voice_sample_consent=true WHERE participant_id='p_1'");
            assertThat(samples.status(me).autoVoicePending()).isTrue();
            automatic.begin(me, token, null, true);
            assertThat(samples.status(me).autoVoicePending()).isFalse();
            samples.select(me, new RoomVoiceController.Selection(null, false, false), token);
            assertThatThrownBy(() -> automatic.begin(me, token, null, true))
                    .hasMessage("CONSENT_REQUIRED");
        }

        @Test
        @DisplayName("마이크를 켜기 전에 계정 목소리를 삭제하면 현재 방에서 직접 등록할 수 있다")
        void deleteAccountVoiceClearsPendingEntry() {
            var user = asMember();
            String id = reserveMember(user);
            samples.preview(user, id);
            samples.setAutoVoice(user.userId(), true);
            db.update("UPDATE participants SET auto_voice_pending=true WHERE participant_id='p_1'");
            assertThat(samples.status(me).autoVoicePending()).isTrue();

            samples.delete(user, id);

            assertThat(samples.autoVoice(user.userId())).isFalse();
            assertThat(samples.status(me).autoVoicePending()).isFalse();
            assertThatThrownBy(() -> automatic.begin(me, token, user.userId(), true))
                    .hasMessage("CONSENT_REQUIRED");
            assertThat(automatic.begin(me, token, user.userId()).voiceSampleId()).isNotBlank();
        }

        @Test
        void memberEntryUsesAccountVoiceAndHonorsWithdrawal() {
            var user = asMember();
            samples.setAutoVoice(user.userId(), true);
            assertThat(samples.autoVoice(user.userId())).isTrue();
            db.update("UPDATE participants SET auto_voice_pending=true WHERE participant_id='p_1'");
            samples.setAutoVoice(user.userId(), false);
            assertThatThrownBy(() -> automatic.begin(me, token, user.userId(), true))
                    .hasMessage("CONSENT_REQUIRED");
            samples.setAutoVoice(user.userId(), true);
            assertThat(samples.status(me).autoVoicePending()).isFalse();
            db.update("UPDATE participants SET auto_voice_pending=true WHERE participant_id='p_1'");
            String id = automatic.begin(me, token, user.userId(), true).voiceSampleId();
            when(storage.reference(id, VoiceAudio.AUTOMATIC_BYTES)).thenReturn(automaticSignal());
            automatic.complete(me, id, token);
            db.update(
                    "UPDATE participants SET voice_sample_id=NULL,voice_clone_on=false,auto_voice_pending=true WHERE participant_id='p_1'");
            var enable = new RoomVoiceController.Selection(id, true, true);
            assertThat(samples.select(me, enable, token, true).voiceCloneOn()).isTrue();
            assertThatThrownBy(() -> samples.select(me, enable, token, true))
                    .hasMessage("CONSENT_REQUIRED");
            samples.delete(user, id);
            assertThat(samples.autoVoice(user.userId())).isFalse();
        }

        private byte[] vector() {
            return java.nio.ByteBuffer.allocate(8192)
                    .order(java.nio.ByteOrder.LITTLE_ENDIAN)
                    .putFloat(0.25f)
                    .array();
        }

        private String reserveMember(CurrentUser user) {
            String id =
                    samples.create(
                                    user,
                                    new CreateVoiceSampleRequest(
                                            "voice.wav", "audio/wav", 208044L, user.userId()))
                            .voiceSampleId();
            when(storage.reference(id, 208044L)).thenReturn(automaticSignal());
            return id;
        }

        @Test
        @DisplayName("회원은 저장 동의가 필요하며 다른 계정이나 게스트의 동의로 발급할 수 없다")
        void accountConsent() {
            var user = asMember();
            assertThatThrownBy(() -> samples.create(user, input)).isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> automatic.begin(me, token, null))
                    .isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> automatic.begin(me, token, "other"))
                    .isInstanceOf(ApiException.class);
            assertThatThrownBy(() ->
                            samples.create(
                                    guest,
                                    new CreateVoiceSampleRequest(
                                            "voice.wav", "audio/wav", 208044L, user.userId())))
                    .isInstanceOf(ApiException.class);
            verify(storage, never()).sign(any(), any());
        }

        @Test
        @DisplayName("원본 삭제 후 계정에 암호화한 특징만 남고 새 세션과 다른 방에서 다시 쓴다")
        void accountReuse() {
            var user = asMember();
            when(profiles.enabled()).thenReturn(true);
            String id = reserveMember(user);
            assertThatThrownBy(() -> samples.verifyUpload(user, id))
                    .isInstanceOf(ApiException.class);
            samples.preview(user, id);
            var order = inOrder(encoder, storage, model);
            order.verify(encoder).extract(any());
            order.verify(storage).delete(id);
            order.verify(model).previewVector(eq(vector()), any());
            var saved =
                    db.queryForObject(
                            "SELECT encrypted_vector FROM account_voices WHERE sample_id=?",
                            byte[].class,
                            id);
            assertThat(saved).hasSize(8220);
            assertThat(java.util.Arrays.copyOfRange(saved, 12, 8204)).isNotEqualTo(vector());
            db.update(
                    "UPDATE voice_uploads SET expires_at=now()-interval '2 hours',purge_at=now()-interval '1 hour',raw_cleanup_after=now(),preview_after=NULL WHERE sample_id=?",
                    id);
            samples.cleanUp();
            verify(storage, times(2)).delete(id);
            var again =
                    new CurrentUser(
                            CurrentUser.Type.MEMBER,
                            user.userId(),
                            null,
                            java.util.UUID.randomUUID());
            assertThat(samples.accountSample(again.userId())).isEqualTo(id);
            samples.verifyUpload(again, id);
            samples.preview(again, id);
            verify(storage, times(1)).reference(any(), anyLong());
            verify(storage, never()).verify(any(), anyLong(), any());
            verify(encoder, times(1)).extract(any());
            verify(profiles, never()).register(any(), any());
            assertThat(samples.accountSample("other")).isNull();
            var other = new CurrentUser(CurrentUser.Type.MEMBER, "other", null);
            assertThatThrownBy(() -> samples.preview(other, id)).isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> samples.delete(other, id)).isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> reserveMember(user)).isInstanceOf(ApiException.class);
            samples.select(me, new RoomVoiceController.Selection(id, true, true), token);
            assertThat(samples.reference(speaker(id)))
                    .containsOnlyKeys("x_vector_f32le")
                    .containsEntry(
                            "x_vector_f32le",
                            java.util.Base64.getEncoder().encodeToString(vector()));
            samples.delete(again, id);
            assertThat(samples.accountSample(user.userId())).isNull();
            assertThatThrownBy(() -> samples.reference(speaker(id)))
                    .isInstanceOf(ApiException.class);
            assertThat(db.queryForObject("SELECT count(*) FROM account_voices", Integer.class))
                    .isZero();
        }

        @Test
        @DisplayName("회원 자동 등록은 끄기와 퇴장 후에도 유지되며 동의 철회 즉시 지운다")
        void memberLeave() {
            var user = asMember();
            String id = automatic.begin(me, token, user.userId()).voiceSampleId();
            when(storage.reference(id, VoiceAudio.AUTOMATIC_BYTES)).thenReturn(automaticSignal());
            assertThat(automatic.complete(me, id, token).automatic()).isFalse();
            // 완료 응답을 잃어 임시 등록 취소가 뒤늦게 온 경우 계정 목소리 상태를 반환한다.
            var committed = automatic.cancel(me, id, token);
            assertThat(committed.voiceSampleId()).isEqualTo(id);
            assertThat(committed.automatic()).isFalse();
            assertThat(committed.voiceCloneOn()).isTrue();
            verify(storage).delete(id);
            samples.select(me, new RoomVoiceController.Selection(id, false, false), token);
            assertThatThrownBy(() -> samples.requireReady(speaker(id)))
                    .isInstanceOf(ApiException.class);
            db.update("UPDATE participants SET left_at=now() WHERE participant_id='p_1'");
            samples.cleanUp();
            assertThat(samples.accountSample(user.userId())).isEqualTo(id);
            db.update("UPDATE participants SET left_at=NULL WHERE participant_id='p_1'");
            samples.select(me, new RoomVoiceController.Selection(id, true, true), token);
            db.update(
                    "UPDATE participants SET voice_sample_consent=false,voice_clone_on=false,voice_sample_id=NULL WHERE participant_id='p_1'");
            assertThat(db.queryForObject("SELECT count(*) FROM account_voices", Integer.class))
                    .isZero();
            assertThatThrownBy(() -> samples.requireReady(speaker(id)))
                    .isInstanceOf(ApiException.class);
        }

        @Test
        @DisplayName("계정 AI 동의를 철회하면 방 밖에서도 즉시 삭제하고 미완료 요청과 재등록을 차단한다")
        void revokeAccountConsent() {
            var user = asMember();
            String id = reserveMember(user);
            String pending = reserveMember(user);
            samples.preview(user, id);
            db.update("UPDATE users SET ai_processing_consent=false WHERE user_id='auto_member'");
            assertThat(samples.accountSample(user.userId())).isNull();
            assertThatThrownBy(() -> reserveMember(user)).isInstanceOf(ApiException.class);
            db.update("UPDATE users SET ai_processing_consent=true WHERE user_id='auto_member'");
            assertThatThrownBy(() -> samples.preview(user, pending))
                    .isInstanceOf(ApiException.class);
            assertThat(samples.accountSample(user.userId())).isNull();
        }

        @Test
        @DisplayName("합성 시간 초과 시 원본이 남지 않고 등록을 다시 할 수 있다")
        void synthesisTimeout() {
            var user = asMember();
            String id = reserveMember(user);
            when(model.previewVector(any(), any()))
                    .thenThrow(new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE));
            assertThatThrownBy(() -> samples.preview(user, id)).isInstanceOf(ApiException.class);
            verify(storage).delete(id);
            assertThat(samples.accountSample(user.userId())).isNull();
            assertThat(reserveMember(user)).isNotEqualTo(id);
        }

        @Test
        @DisplayName("계정 삭제 시 저장한 특징도 함께 지운다")
        void closeAccount() {
            var user = asMember();
            var id = reserveMember(user);
            samples.preview(user, id);
            db.update("DELETE FROM participants WHERE participant_id='p_1'");
            db.update("DELETE FROM users WHERE user_id='auto_member'");
            assertThat(db.queryForObject("SELECT count(*) FROM account_voices", Integer.class))
                    .isZero();
            assertThatThrownBy(() -> samples.verifyUpload(user, id))
                    .isInstanceOf(ApiException.class);
        }

        @Test
        @DisplayName("원본 삭제 실패 시 계정 등록을 중단하고 정리 작업이 재시도한다")
        void deletionFailure() {
            var user = asMember();
            String id = reserveMember(user);
            doThrow(new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE))
                    .doNothing()
                    .when(storage)
                    .delete(id);
            assertThatThrownBy(() -> samples.preview(user, id)).isInstanceOf(ApiException.class);
            verify(model, never()).previewVector(any(), any());
            assertThat(samples.accountSample(user.userId())).isNull();
            samples.cleanUp();
            verify(storage, times(2)).delete(id);
        }

        @Test
        @DisplayName("추출 실패 시에도 원본을 지우며 다른 등록을 덮어쓰지 않는다")
        void extractionFailure() {
            var user = asMember();
            String first = reserveMember(user);
            String second = reserveMember(user);
            String third = reserveMember(user);
            samples.preview(user, first);
            assertThatThrownBy(() -> samples.preview(user, second))
                    .isInstanceOf(ApiException.class);
            verify(storage).delete(second);
            when(encoder.extract(any()))
                    .thenThrow(new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE));
            assertThatThrownBy(() -> samples.preview(user, third)).isInstanceOf(ApiException.class);
            verify(storage).delete(third);
            assertThat(samples.accountSample(user.userId())).isEqualTo(first);
        }

        @Test
        @DisplayName("동시에 등록하는 두 화자의 녹음과 철회는 각자에게만 적용한다")
        void isolatedSpeakers() throws Exception {
            var other = new com.pingpong.api.auth.RoomParticipant("voice_test", "p_auto_listener");
            var otherToken = tokens.issueTokens(other.roomId(), other.participantId()).roomToken();
            try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
                var first = executor.submit(() -> automatic.begin(me, token, null).voiceSampleId());
                var second =
                        executor.submit(
                                () -> automatic.begin(other, otherToken, null).voiceSampleId());
                var a = first.get(5, java.util.concurrent.TimeUnit.SECONDS);
                var b = second.get(5, java.util.concurrent.TimeUnit.SECONDS);
                assertThat(a).isNotEqualTo(b);
                when(storage.reference(a, VoiceAudio.AUTOMATIC_BYTES))
                        .thenReturn(automaticSignal());
                when(storage.reference(b, VoiceAudio.AUTOMATIC_BYTES))
                        .thenReturn(automaticSignal());
                assertThatThrownBy(() -> automatic.complete(me, b, token))
                        .isInstanceOf(ApiException.class);
                assertThat(automatic.cancel(me, b, token).voiceSampleId()).isEqualTo(a);
                verifyNoInteractions(model);
                var completeA = executor.submit(() -> automatic.complete(me, a, token));
                var completeB = executor.submit(() -> automatic.complete(other, b, otherToken));
                assertThat(completeA.get(5, java.util.concurrent.TimeUnit.SECONDS).voiceSampleId())
                        .isEqualTo(a);
                assertThat(completeB.get(5, java.util.concurrent.TimeUnit.SECONDS).voiceSampleId())
                        .isEqualTo(b);
                assertThatThrownBy(() -> samples.requireReady(speaker(b)))
                        .isInstanceOf(ApiException.class);
                automatic.cancel(me, a, token);
                samples.cleanUp();
                assertThat(samples.status(other).voiceCloneOn()).isTrue();
                verify(storage).delete(a);
                verify(storage, never()).delete(b);
                automatic.cancel(other, b, otherToken);
            } finally {
                redis.delete("room_token:voice_test:p_auto_listener");
            }
        }

        @Test
        @DisplayName("같은 참여자가 동시에 발급해도 하나만 유효하고 등록 중의 기존 끄기 요청도 철회한다")
        void simultaneousStarts() throws Exception {
            var start = new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<String> begin =
                    () -> {
                        start.await(3, java.util.concurrent.TimeUnit.SECONDS);
                        try {
                            return automatic.begin(me, token, null).voiceSampleId();
                        } catch (ApiException unavailable) {
                            return null;
                        }
                    };
            try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
                var first = executor.submit(begin);
                var second = executor.submit(begin);
                start.countDown();
                var ids =
                        java.util.stream.Stream.of(
                                        first.get(5, java.util.concurrent.TimeUnit.SECONDS),
                                        second.get(5, java.util.concurrent.TimeUnit.SECONDS))
                                .filter(java.util.Objects::nonNull)
                                .toList();
                assertThat(ids).containsExactly(samples.status(me).voiceSampleId());
                assertThat(
                                db.queryForObject(
                                        "SELECT count(*) FROM voice_uploads WHERE automatic_participant_id='p_1'",
                                        Integer.class))
                        .isOne();
                var disabled =
                        samples.select(
                                me, new RoomVoiceController.Selection(null, false, false), token);
                assertThat(disabled.voiceSampleId()).isNull();
                assertThat(disabled.voiceSampleConsent()).isFalse();
                assertThatThrownBy(() -> automatic.complete(me, ids.getFirst(), token))
                        .isInstanceOf(ApiException.class);
                verifyNoInteractions(model);
            }
        }

        @Test
        @DisplayName("방에서만 받은 임시 동의를 저장한 개인 샘플에 재사용하지 않는다")
        void explicitGrantForManual() {
            var manual = samples.create(guest, input).voiceSampleId();
            db.update("UPDATE voice_uploads SET clone_ready=true WHERE sample_id=?", manual);
            var id = collect();
            automatic.complete(me, id, token);
            assertThatThrownBy(() ->
                            samples.select(
                                    me,
                                    new RoomVoiceController.Selection(manual, true, false),
                                    token))
                    .isInstanceOf(ApiException.class);
            assertThat(samples.status(me).voiceSampleId()).isEqualTo(id);
            var selected =
                    samples.select(
                            me, new RoomVoiceController.Selection(manual, true, true), token);
            assertThat(selected.voiceSampleId()).isEqualTo(manual);
            assertThat(selected.automatic()).isFalse();
            assertThat(selected.voiceCloneOn()).isTrue();
            samples.cleanUp();
            verify(storage).delete(id);
            verify(storage, never()).delete(manual);
        }

        @Test
        @DisplayName("다른 참여자에 연결하거나 계정 전환 뒤 샘플을 다시 켤 수 없다")
        void differentPrincipal() {
            var id = collect();
            automatic.complete(me, id, token);
            assertThatThrownBy(() ->
                            db.update(
                                    "UPDATE participants SET voice_sample_id=? WHERE participant_id='p_auto_listener'",
                                    id))
                    .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
            db.update("UPDATE participants SET guest_id='g_changed' WHERE participant_id='p_1'");
            assertThat(samples.status(me).voiceSampleConsent()).isFalse();
            assertThat(samples.status(me).voiceSampleId()).isNull();
            db.update("UPDATE participants SET guest_id='g_test' WHERE participant_id='p_1'");
            assertThatThrownBy(() -> samples.requireReady(speaker(id)))
                    .isInstanceOf(ApiException.class);
            samples.cleanUp();
            verify(storage).delete(id);
        }

        @Test
        @DisplayName("준비 실패 뒤 브라우저가 닫혀도 별도 취소 요청 없이 서버가 샘플을 정리한다")
        void failedWithoutCancellation() {
            var id = collect();
            when(profiles.enabled()).thenReturn(true);
            when(model.previewProfile(any(), eq("안녕하세요.")))
                    .thenThrow(
                            new ApiException(
                                    com.pingpong.api.common.error.ErrorCode
                                            .VOICE_CLONE_UNAVAILABLE));
            assertThatThrownBy(() -> automatic.complete(me, id, token))
                    .isInstanceOf(ApiException.class);
            assertThat(samples.status(me).voiceCloneOn()).isFalse();
            assertThatThrownBy(() -> automatic.complete(me, id, token))
                    .isInstanceOf(ApiException.class);
            samples.requireActive(speaker(id));
            samples.cleanUp();
            assertThat(samples.status(me).voiceSampleId()).isNull();
            verify(model).previewProfile(any(), eq("안녕하세요."));
            verify(profiles).delete(any());
            verify(storage).delete(id);
        }

        @Test
        @DisplayName("직류나 포화된 소리는 3초가 가득 차도 화자 등록에 사용할 수 없다")
        void invalidAudio() {
            for (byte level : new byte[] {14, 127}) {
                byte[] signal = automaticSignal();
                java.util.Arrays.fill(signal, 44, signal.length, level);
                assertThatThrownBy(() -> VoiceAudio.validateAutomatic(signal))
                        .isInstanceOf(ApiException.class);
            }
        }

        @Test
        @DisplayName("자동 등록은 정확히 3초 분량에서 2초 이상 소리가 있어야 한다")
        void automaticDuration() {
            byte[] signal = automaticSignal();
            assertThat(signal).hasSize(96044);
            for (int length : new int[] {96042, 96046, 102444, 192044}) {
                assertThatThrownBy(() ->
                                VoiceAudio.validateAutomatic(
                                        java.util.Arrays.copyOf(signal, length)))
                        .isInstanceOf(ApiException.class);
            }
            int twoSeconds = 44 + 32000 * 2;
            java.util.Arrays.fill(signal, twoSeconds, signal.length, (byte) 0);
            VoiceAudio.validateAutomatic(signal);
            java.util.Arrays.fill(signal, twoSeconds - 640, twoSeconds, (byte) 0);
            assertThatThrownBy(() -> VoiceAudio.validateAutomatic(signal))
                    .isInstanceOf(ApiException.class);
        }

        @Test
        @DisplayName("무음·시간 만료·교체된 토큰은 준비 완료가 될 수 없고 원음은 계속 허용한다")
        void expiry() {
            var id = collect();
            when(storage.reference(id, VoiceAudio.AUTOMATIC_BYTES))
                    .thenReturn(new byte[(int) VoiceAudio.AUTOMATIC_BYTES]);
            assertThatThrownBy(() -> automatic.complete(me, id, token))
                    .isInstanceOf(ApiException.class);
            verifyNoInteractions(model);
            db.update(
                    "UPDATE voice_uploads SET expires_at=now()-interval '1 minute' WHERE sample_id=?",
                    id);
            assertThatThrownBy(() -> automatic.complete(me, id, token))
                    .isInstanceOf(ApiException.class);
            samples.cleanUp();
            assertThat(samples.status(me).voiceSampleId()).isNull();
            assertThat(samples.status(me).voiceSampleConsent()).isFalse();
            var current = collect();
            tokens.issueTokens(me.roomId(), me.participantId());
            assertThatThrownBy(() -> automatic.complete(me, current, token))
                    .isInstanceOf(ApiException.class);
            assertThat(samples.status(me).voiceCloneOn()).isFalse();
            samples.requireActive(speaker(current));
        }
    }
}
