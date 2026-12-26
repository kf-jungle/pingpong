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
        properties = "VOICE_CLONE_WORKER_TOKEN=local-only-clone-contract-test-token")
class VoiceSampleTests {
    @Autowired VoiceSampleService samples;
    @Autowired JdbcTemplate db;
    @Autowired JsonMapper json;
    @MockitoBean VoiceStorage storage;
    @MockitoBean QwenCloneClient model;
    @LocalServerPort int port;
    private static final CurrentUser guest =
            new CurrentUser(CurrentUser.Type.GUEST, null, "g_test");
    private static final CreateVoiceSampleRequest input =
            new CreateVoiceSampleRequest("voice.wav", "audio/wav", 48000L);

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
        db.update("DELETE FROM participants WHERE room_id='voice_test'");
        db.update("DELETE FROM rooms WHERE room_id='voice_test'");
        db.update("DELETE FROM voice_uploads");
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
        assertThat(call(browser, "", body.replace("48000", "3000000")).statusCode()).isEqualTo(413);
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
        assertThat(call(HttpClient.newHttpClient(), "/" + id, null).statusCode()).isEqualTo(404);
        verify(storage, never()).delete(any());
        assertThat(call(browser, "/" + id, null).statusCode()).isEqualTo(204);
        verify(storage).delete(id);
    }

    @Test
    @DisplayName("소유자와 S3의 크기·형식 검증 후에도 삭제된 자료는 다시 쓸 수 없다")
    void verifyAndRevoke() {
        var id = samples.create(guest, input).voiceSampleId();
        var member = new CurrentUser(CurrentUser.Type.MEMBER, "g_test", null);
        assertThatThrownBy(() -> samples.verifyUpload(member, id)).isInstanceOf(ApiException.class);
        samples.verifyUpload(guest, id);
        verify(storage).verify(id, 48000L, "audio/wav");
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
        db.update("UPDATE participants SET left_at=now() WHERE participant_id='p_v2'");
        samples.cleanUp();
        verify(storage).delete(id);
        assertThatThrownBy(() -> samples.verifyUpload(guest, id)).isInstanceOf(ApiException.class);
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
                .verify(id, 48000L, "audio/wav");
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
        String synthesis =
                Files.readString(root.resolve("synthesize.request.json"))
                        .replace("r_123", "voice_test")
                        .replace("vs_123", id);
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
        assertThat(worker("check", check.replace("p_1", "p_2"), token).statusCode()).isEqualTo(409);
        var result = worker("synthesize", synthesis, token);
        assertThat(result.statusCode()).isEqualTo(200);
        assertThat(result.body()).isEqualTo(audio);
        verify(model).synthesize(reference, "Let's move together.", "en");
        for (String setting :
                new String[] {"voice_clone_on", "voice_sample_consent", "ai_processing_consent"}) {
            db.update("UPDATE participants SET " + setting + "=false WHERE room_id='voice_test'");
            assertThat(worker("synthesize", synthesis, token).statusCode()).isEqualTo(409);
            db.update("UPDATE participants SET " + setting + "=true WHERE room_id='voice_test'");
        }
        db.update("UPDATE participants SET guest_id='other' WHERE room_id='voice_test'");
        assertThat(worker("check", check, token).statusCode()).isEqualTo(409);
        db.update(
                "UPDATE participants SET guest_id=(SELECT owner_id FROM voice_uploads WHERE sample_id=?), left_at=now() WHERE room_id='voice_test'",
                id);
        assertThat(worker("check", check, token).statusCode()).isEqualTo(409);
        assertThat(call(browser, "/" + id, null).statusCode()).isEqualTo(204);
        assertThat(call(browser, path, consent).statusCode()).isEqualTo(422);
    }

    @Test
    @DisplayName("미리 듣기나 번역 합성 도중 삭제하면 늦은 응답을 버린다")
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
        when(storage.reference(eq(second), anyLong())).thenReturn(new byte[] {1});
        doAnswer(
                        inv -> {
                            samples.delete(guest, second);
                            return new byte[] {1};
                        })
                .when(model)
                .synthesize(any(), anyString(), anyString());
        var speaker = new VoiceCloneController.Speaker("voice_test", "p_1", second);
        var req = new VoiceCloneController.Synthesis(speaker, "ko", "이동");
        assertThatThrownBy(() -> samples.synthesize(req)).hasMessage("VOICE_CLONE_UNAVAILABLE");
        assertThatThrownBy(() -> samples.requireReady(speaker))
                .hasMessage("VOICE_CLONE_UNAVAILABLE");
    }
}
