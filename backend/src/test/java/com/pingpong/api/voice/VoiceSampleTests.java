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
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class VoiceSampleTests {
    @Autowired VoiceSampleService samples;
    @Autowired JdbcTemplate db;
    @Autowired JsonMapper json;
    @MockitoBean VoiceStorage storage;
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
}
