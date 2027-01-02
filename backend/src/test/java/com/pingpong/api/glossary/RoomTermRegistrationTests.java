package com.pingpong.api.glossary;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;
import static org.mockito.AdditionalAnswers.delegatesTo;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.websocket.RoomSessionRegistry;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class RoomTermRegistrationTests {

    private static final String ROOM = "r_23";
    private static final String STATE = "room:r_23:state";

    @Autowired JdbcTemplate db;
    @Autowired StringRedisTemplate redis;
    @Autowired JsonMapper json;
    @Autowired RoomTokenService tokens;
    @Autowired RoomGlossarySnapshots snapshots;
    @Autowired DefaultTerms defaultTerms;
    @Autowired RoomSessionRegistry sessions;
    @Autowired AiQuota quota;
    @Autowired RoomTermService service;
    @MockitoBean TermTranslator translator;
    @LocalServerPort int port;

    private String token;

    @BeforeEach
    void openRoom() throws Exception {
        db.update(
                "INSERT INTO rooms (room_id, name, game, capacity, visibility) VALUES (?, '테스트 방', 'pubg', 4, 'private')",
                ROOM);
        db.update(
                """
                INSERT INTO participants (participant_id, room_id, guest_id, number, nickname, is_host,
                    speak_lang, listen_lang, interpretation_on, voice_clone_on, transcript_consent,
                    ai_processing_consent, voice_sample_consent)
                VALUES ('p_23', ?, 'g_23', 1, '플레이어', true, 'ko', 'ko', true, false, false, true, true)
                """,
                ROOM);
        snapshots.createForNewRoom(ROOM, "pubg", null);
        var state =
                (ObjectNode)
                        json.readTree(Files.readString(Path.of("../contracts/redis/state.json")));
        redis.opsForValue().set(STATE, json.writeValueAsString(state.put("room_id", ROOM)));
        token = tokens.issueTokens(ROOM, "p_23").roomToken();
    }

    @AfterEach
    void closeRoom() {
        tokens.revoke(ROOM, "p_23");
        snapshots.deleteAll(ROOM);
        redis.delete(STATE);
        redis.delete(redis.keys("ai_usage:*"));
        db.update("DELETE FROM room_terms WHERE room_id = ?", ROOM);
        db.update("DELETE FROM participants WHERE room_id = ?", ROOM);
        db.update("DELETE FROM rooms WHERE room_id = ?", ROOM);
    }

    private HttpResponse<String> send(String method, String body) throws Exception {
        return send(method, "", body);
    }

    private HttpResponse<String> send(String method, String path, String body) throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://localhost:"
                                                + port
                                                + "/api/v1/rooms/"
                                                + ROOM
                                                + "/glossary"
                                                + path))
                        .header("Authorization", "Bearer " + token)
                        .header("Content-Type", "application/json")
                        .method(method, HttpRequest.BodyPublishers.ofString(body))
                        .build();
        // 기본값(HTTP/2)은 첫 요청에 Upgrade 헤더를 붙인다. 이 헤더 뒤의 본문을 버리는 보안 프로그램이 있어 HTTP/1.1 로 고정한다.
        try (var client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString());
        }
    }

    private JsonNode state() {
        return json.readTree(redis.opsForValue().get(STATE));
    }

    private JsonNode termInVersion(int version, String sourceText) {
        for (var term :
                json.readTree(redis.opsForValue().get("room:r_23:glossary:v" + version))
                        .required("terms")) {
            if (term.required("source_text").stringValue().equals(sourceText)) {
                return term;
            }
        }
        return null;
    }

    private void joinAsGuest(String participantId) {
        db.update(
                """
                INSERT INTO participants (participant_id, room_id, guest_id, number, nickname, is_host,
                    speak_lang, listen_lang, interpretation_on, voice_clone_on, transcript_consent,
                    ai_processing_consent, voice_sample_consent)
                VALUES (?, ?, ?, 2, '친구', false, 'en', 'en', true, false, false, true, true)
                """,
                participantId,
                ROOM,
                "g_" + participantId);
    }

    private String registerTerm(String sourceText, String translation) throws Exception {
        var response =
                send(
                        "POST",
                        "{\"source_text\": \"%s\", \"source_lang\": \"ko\", \"translations\": {\"en\": \"%s\"}}"
                                .formatted(sourceText, translation));
        assertThat(response.statusCode()).isEqualTo(201);
        return json.readTree(response.body()).required("term_id").stringValue();
    }

    private int savedTerms() {
        return db.queryForObject(
                "SELECT count(*) FROM room_terms WHERE room_id = ?", Integer.class, ROOM);
    }

    @Test
    @DisplayName("기본 용어를 고치면 새 번호의 용어집에만 반영하고 워커에 알린다")
    void correctsDefaultTermFromNextVersion() throws Exception {
        var events = new LinkedBlockingQueue<String>();
        var listener = new RedisMessageListenerContainer();
        listener.setConnectionFactory(redis.getRequiredConnectionFactory());
        listener.addMessageListener(
                (message, pattern) -> events.add(new String(message.getBody())),
                new ChannelTopic("room:r_23"));
        listener.afterPropertiesSet();
        listener.start();
        try {
            var response =
                    send(
                            "POST",
                            """
                            {"source_text": " 확킬 ", "source_lang": "ko", "meaning": "마무리",
                             "translations": {"ja": "仕留め"}, "old_translations": {"en": "confirm the kill"}}
                            """);

            assertThat(response.statusCode()).isEqualTo(201);
            var term = json.readTree(response.body());
            assertThat(term.required("source_text").stringValue()).isEqualTo("확킬");
            assertThat(term.required("translations")).isEqualTo(json.readTree("{\"ja\": \"仕留め\"}"));
            assertThat(term.required("created_by").stringValue()).isEqualTo("p_23");

            assertThat(state().required("glossary_version").intValue()).isEqualTo(2);
            assertThat(state().required("version").intValue()).isEqualTo(3);
            var corrected = termInVersion(2, "확킬");
            // 워커는 모르는 필드가 하나라도 있으면 용어집 전체를 읽지 못한다.
            assertThat(corrected.propertyNames())
                    .containsExactlyInAnyOrder(
                            "term_id", "layer", "source_text", "source_lang", "translations");
            assertThat(corrected.required("layer").stringValue()).isEqualTo("ROOM");
            assertThat(corrected.required("translations"))
                    .as("방에서 고치지 않은 언어는 기본 번역을 쓴다")
                    .isEqualTo(
                            json.readTree(
                                    "{\"en\": \"confirm the kill\", \"ja\": \"仕留め\", \"zh\": \"补掉\"}"));
            assertThat(termInVersion(2, "자기장")).as("다른 기본 용어도 그대로 있다").isNotNull();
            assertThat(termInVersion(1, "확킬").required("layer").stringValue())
                    .as("진행 중인 발화가 쓰는 앞 번호는 바꾸지 않는다")
                    .isEqualTo("MECHANIC");

            var event = events.poll(5, TimeUnit.SECONDS);
            assertThat(event).isNotNull();
            assertThat(json.readTree(event))
                    .isEqualTo(
                            json.readTree(
                                    """
                                    {"type": "glossary.updated", "version": 3, "data": {"glossary_version": 2}}
                                    """));
        } finally {
            listener.destroy();
        }
    }

    @Test
    @DisplayName("저장에 성공한 용어만 방 화면에 알린다")
    void notifiesRoomOnlyAfterSaving() throws Exception {
        var screen = mock(WebSocketSession.class);
        when(screen.getId()).thenReturn("s_23");
        when(screen.isOpen()).thenReturn(true);
        when(screen.getAttributes())
                .thenReturn(Map.of("roomTokenHash", RoomTokenService.hash(token)));
        sessions.register(new RoomParticipant(ROOM, "p_23"), screen);
        try {
            var saved =
                    send(
                            "POST",
                            """
                            {"source_text": "눕혔다", "source_lang": "ko", "translations": {"en": "knocked"}}
                            """);
            var rejected =
                    send(
                            "POST",
                            """
                            {"source_text": "눕혔다", "source_lang": "ko", "translations": {"en": "killed"},
                             "old_translations": {"en": "downed"}}
                            """);

            assertThat(rejected.statusCode()).isEqualTo(409);
            var sent = ArgumentCaptor.forClass(TextMessage.class);
            verify(screen, times(1)).sendMessage(sent.capture());
            var event = json.readTree(sent.getValue().getPayload());
            assertThat(event.required("type").stringValue()).isEqualTo("glossary.updated");
            assertThat(event.required("data").required("action").stringValue()).isEqualTo("upsert");
            assertThat(event.required("data").required("term"))
                    .isEqualTo(json.readTree(saved.body()));
        } finally {
            sessions.unregister(screen);
        }
    }

    @Test
    @DisplayName("청자가 들은 언어를 보내면 그 언어의 표현을 만들고, 원래 언어와 같으면 거절한다")
    void previewsInRequestedLanguage() throws Exception {
        when(translator.translate("개피", Lang.KO, "체력이 거의 없음", Lang.ZH, "pubg")).thenReturn("残血");
        var body =
                """
                {"source_text": "개피", "source_lang": "ko", "target_lang": "%s", "meaning": "체력이 거의 없음"}
                """;

        var preview = json.readTree(send("POST", "/preview", body.formatted("zh")).body());

        assertThat(preview.required("translations")).isEqualTo(json.readTree("{\"zh\": \"残血\"}"));
        assertThat(send("POST", "/preview", body.formatted("ko")).statusCode()).isEqualTo(422);
    }

    @Test
    @DisplayName("같은 용어를 다시 보내면 보낸 언어만 덮어쓰고 뜻과 등록자를 남긴다")
    void overwritesOnlySentLanguages() throws Exception {
        send(
                "POST",
                """
                {"source_text": "눕혔다", "source_lang": "ko", "meaning": "기절시킴",
                 "translations": {"en": "killed", "zh": "击倒"}}
                """);
        var response =
                send(
                        "POST",
                        """
                        {"source_text": "눕혔다", "source_lang": "ko", "translations": {"en": "knocked"}}
                        """);

        assertThat(response.statusCode()).isEqualTo(200);
        var term = json.readTree(response.body());
        assertThat(term.required("meaning").stringValue()).isEqualTo("기절시킴");
        assertThat(term.required("translations"))
                .isEqualTo(json.readTree("{\"en\": \"knocked\", \"zh\": \"击倒\"}"));
        assertThat(state().required("glossary_version").intValue()).isEqualTo(3);
        assertThat(json.readTree(send("GET", "").body()).required("items")).hasSize(1);
    }

    @Test
    @DisplayName("뜻을 빈 글자로 보내면 지우고, 처음부터 비어 있으면 뜻이 없는 용어로 저장한다")
    void clearsMeaningWhenBlank() throws Exception {
        for (var meaning : new String[] {"", "기절시킴", " "}) {
            var response =
                    send(
                            "POST",
                            """
                            {"source_text": "눕혔다", "source_lang": "ko", "meaning": "%s",
                             "translations": {"en": "knocked"}}
                            """
                                    .formatted(meaning));
            var saved = json.readTree(response.body()).required("meaning");
            if (meaning.isBlank()) {
                assertThat(saved.isNull()).isTrue();
            } else {
                assertThat(saved.stringValue()).isEqualTo(meaning);
            }
        }
    }

    @Test
    @DisplayName("대소문자나 띄어쓰기만 다르면 같은 용어로 보고 번역을 하나만 남긴다")
    void treatsSameWordAsWorkerDoes() throws Exception {
        send(
                "POST",
                """
                {"source_text": "Push now", "source_lang": "en", "translations": {"ko": "진입"}}
                """);
        var stale =
                send(
                        "POST",
                        """
                        {"source_text": "pushnow", "source_lang": "en", "translations": {"ko": "대기"},
                         "old_translations": {}}
                        """);
        assertThat(stale.statusCode()).as("이미 등록된 용어임을 알린다").isEqualTo(409);

        var response =
                send(
                        "POST",
                        """
                        {"source_text": "PUSH  NOW", "source_lang": "en", "translations": {"ko": "대기"}}
                        """);

        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(savedTerms()).isEqualTo(1);
        var term = json.readTree(response.body());
        assertThat(term.required("source_text").stringValue()).isEqualTo("Push now");
        assertThat(termInVersion(3, "Push now").at("/translations/ko").stringValue())
                .isEqualTo("대기");
        assertThat(termInVersion(3, "PUSH  NOW")).isNull();
    }

    @Test
    @DisplayName("기본 용어를 띄어쓰기만 다르게 고쳐도 기본 용어 대신 쓴다")
    void replacesDefaultTermWithDifferentSpacing() throws Exception {
        send(
                "POST",
                """
                {"source_text": "확 킬", "source_lang": "ko", "translations": {"ja": "仕留め"}}
                """);

        assertThat(termInVersion(2, "확킬")).isNull();
        assertThat(termInVersion(2, "확 킬").required("translations"))
                .isEqualTo(
                        json.readTree(
                                "{\"en\": \"confirm the kill\", \"ja\": \"仕留め\", \"zh\": \"补掉\"}"));
    }

    @Test
    @DisplayName("화면에서 본 번역이 그사이 바뀌었으면 거절하고 용어집 번호를 유지한다")
    void rejectsStaleCorrection() throws Exception {
        var response =
                send(
                        "POST",
                        """
                        {"source_text": "확킬", "source_lang": "ko", "translations": {"en": "finish"},
                         "old_translations": {"en": "sure kill"}}
                        """);

        assertThat(response.statusCode()).isEqualTo(409);
        assertThat(json.readTree(response.body()).required("code").stringValue())
                .isEqualTo("TERM_CONFLICT");
        assertThat(savedTerms()).isZero();
        assertThat(state().required("glossary_version").intValue()).isEqualTo(1);
    }

    @Test
    @DisplayName("목록에서 본 번역으로 다시 고칠 수 있고, 그사이 방에 들어온 번역은 덮어쓰지 않는다")
    void comparesOnlyTranslationsTheScreenCouldSee() throws Exception {
        send(
                "POST",
                """
                {"source_text": "확킬", "source_lang": "ko", "translations": {"ja": "仕留め"}}
                """);
        var seen = json.readTree(send("GET", "").body()).at("/items/0/translations").toString();
        assertThat(seen).as("기본 번역 en은 목록에 없다").isEqualTo("{\"ja\":\"仕留め\"}");

        var sameLanguage =
                send(
                        "POST",
                        """
                        {"source_text": "확킬", "source_lang": "ko", "translations": {"ja": "とどめ"},
                         "old_translations": %s}
                        """
                                .formatted(seen));
        assertThat(sameLanguage.statusCode()).isEqualTo(200);

        var english =
                """
                {"source_text": "확킬", "source_lang": "ko", "translations": {"en": "%s"},
                 "old_translations": {"ja": "とどめ"}}
                """;
        assertThat(send("POST", english.formatted("finish")).statusCode())
                .as("보지 못한 기본 번역을 처음 고친다")
                .isEqualTo(200);
        assertThat(send("POST", english.formatted("thirst")).statusCode())
                .as("그사이 방에서 en을 넣었다")
                .isEqualTo(409);

        assertThat(termInVersion(4, "확킬").required("translations"))
                .isEqualTo(json.readTree("{\"en\": \"finish\", \"ja\": \"とどめ\", \"zh\": \"补掉\"}"));
        assertThat(state().required("glossary_version").intValue()).isEqualTo(4);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"source_text\": \" \", \"source_lang\": \"ko\", \"translations\": {\"en\": \"a\"}}",
                "{\"source_text\": \"가\", \"source_lang\": \"ko\", \"translations\": {}}",
                "{\"source_text\": \"가\", \"source_lang\": \"ko\", \"translations\": {\"en\": \" \"}}",
                "{\"source_text\": \"가\", \"source_lang\": \"ko\", \"translations\": {\"en\": null}}",
                "{\"source_text\": \"가\", \"source_lang\": \"ko\", \"translations\": {\"ko\": \"나\"}}"
            })
    @DisplayName("원래 표현이나 번역이 비었거나 원래 언어의 번역을 보내면 거절한다")
    void rejectsInvalidInput(String body) throws Exception {
        assertThat(send("POST", body).statusCode()).isEqualTo(422);
        assertThat(savedTerms()).isZero();
    }

    @ParameterizedTest
    @CsvSource({
        "100, 200, 100, 201",
        "101, 200, 100, 422",
        "100, 201, 100, 422",
        "100, 200, 101, 422"
    })
    @DisplayName("통역이 느려지지 않게 원래 표현과 번역은 100자, 뜻은 200자까지만 받는다")
    void limitsTermLength(int sourceText, int meaning, int translation, int status)
            throws Exception {
        var body =
                """
                {"source_text": "%s", "source_lang": "ko", "meaning": "%s", "translations": {"en": "%s"}}
                """
                        .formatted(
                                "가".repeat(sourceText),
                                "나".repeat(meaning),
                                "a".repeat(translation));

        assertThat(send("POST", body).statusCode()).isEqualTo(status);
        assertThat(savedTerms()).isEqualTo(status == 201 ? 1 : 0);
    }

    @ParameterizedTest
    @ValueSource(strings = {"POST", "DELETE"})
    @DisplayName("인증 후 방 잠금을 기다리던 이전 탭은 복귀한 탭의 용어집을 변경하거나 발행하지 못한다")
    void rejectsReplacedTokenWhileWaitingForRoom(
            String method, @Autowired javax.sql.DataSource source) throws Exception {
        boolean deleting = method.equals("DELETE");
        var path = deleting ? "/" + registerTerm("눕혔다", "knocked") : "";
        var body =
                deleting
                        ? ""
                        : """
                        {"source_text": "눕혔다", "source_lang": "ko", "translations": {"en": "knocked"}}
                        """;
        var before = state();
        int nextVersion = before.required("glossary_version").intValue() + 1;
        var me = tokens.find(token).orElseThrow();
        try (var pool = Executors.newVirtualThreadPerTaskExecutor();
                var conn = source.getConnection();
                var query =
                        conn.prepareStatement(
                                "SELECT pg_backend_pid() FROM rooms WHERE room_id = ? FOR UPDATE")) {
            conn.setAutoCommit(false);
            query.setString(1, ROOM);
            var lock = query.executeQuery();
            assertThat(lock.next()).isTrue();
            int blocker = lock.getInt(1);
            var request = pool.submit(() -> send(method, path, body));
            // HTTP 인증을 통과해 방 잠금까지 도달한 뒤에만 새 탭으로 교체한다.
            await().atMost(10, TimeUnit.SECONDS)
                    .until(() ->
                            db.queryForObject(
                                    "SELECT EXISTS(SELECT FROM pg_stat_activity WHERE ?=ANY(pg_blocking_pids(pid)))",
                                    Boolean.class,
                                    blocker));
            var renewed = tokens.replace(me, tokens.currentHash(me), null);
            conn.commit();

            var response = request.get(10, TimeUnit.SECONDS);
            assertThat(response.statusCode()).isEqualTo(401);
            assertThat(json.readTree(response.body()).required("code").stringValue())
                    .isEqualTo("ROOM_TOKEN_INVALID");
            assertThat(savedTerms()).isEqualTo(deleting ? 1 : 0);
            assertThat(state()).isEqualTo(before);
            assertThat(redis.hasKey("room:r_23:glossary:v" + nextVersion)).isFalse();
            token = renewed.roomToken();
            assertThat(send(method, path, body).statusCode()).isEqualTo(deleting ? 204 : 201);
            assertThat(savedTerms()).isEqualTo(deleting ? 0 : 1);
            assertThat(state().required("glossary_version").intValue()).isEqualTo(nextVersion);
        }
    }

    @Test
    @DisplayName("토큰이 남아 있어도 이미 나간 참여자는 용어를 보거나 바꾸지 못한다")
    void rejectsParticipantWhoLeft() throws Exception {
        db.update(
                "UPDATE participants SET left_at = CURRENT_TIMESTAMP WHERE participant_id = 'p_23'");

        var response =
                send(
                        "POST",
                        """
                        {"source_text": "눕혔다", "source_lang": "ko", "translations": {"en": "knocked"}}
                        """);

        assertThat(response.statusCode()).isEqualTo(401);
        assertThat(send("GET", "").statusCode()).isEqualTo(401);
        assertThat(savedTerms()).isZero();
        assertThat(state().required("glossary_version").intValue()).isEqualTo(1);
    }

    @Test
    @DisplayName("워커가 읽는 용어집을 바꾸지 못하면 DB 저장도 취소하고 실패로 알린다")
    void cancelsWhenGlossaryCannotBePublished() throws Exception {
        redis.delete(STATE);

        var response =
                send(
                        "POST",
                        """
                        {"source_text": "눕혔다", "source_lang": "ko", "translations": {"en": "knocked"}}
                        """);

        assertThat(response.statusCode()).isEqualTo(500);
        assertThat(savedTerms()).isZero();
    }

    @Test
    @DisplayName("교정을 지우면 새 번호의 용어집에서 기본 용어로 돌아가고 화면에 알린다")
    void returnsToDefaultTermAfterDelete() throws Exception {
        var termId = registerTerm("확킬", "secure the kill");
        var screen = mock(WebSocketSession.class);
        when(screen.getId()).thenReturn("s_23");
        when(screen.isOpen()).thenReturn(true);
        when(screen.getAttributes())
                .thenReturn(Map.of("roomTokenHash", RoomTokenService.hash(token)));
        sessions.register(new RoomParticipant(ROOM, "p_23"), screen);
        try {
            assertThat(send("DELETE", "/" + termId, "").statusCode()).isEqualTo(204);

            var sent = ArgumentCaptor.forClass(TextMessage.class);
            verify(screen).sendMessage(sent.capture());
            var event = json.readTree(sent.getValue().getPayload());
            assertThat(event.required("type").stringValue()).isEqualTo("glossary.updated");
            assertThat(event.at("/data/action").stringValue()).isEqualTo("delete");
            assertThat(event.at("/data/term/term_id").stringValue()).isEqualTo(termId);
            var example =
                    json.readTree(
                            Files.readString(
                                    Path.of("../contracts/websocket/glossary.updated.json")));
            assertThat(event.at("/data/term").propertyNames())
                    .containsExactlyInAnyOrderElementsOf(example.at("/data/term").propertyNames());
        } finally {
            sessions.unregister(screen);
        }

        assertThat(savedTerms()).isZero();
        assertThat(state().required("glossary_version").intValue()).isEqualTo(3);
        var restored = termInVersion(3, "확킬");
        assertThat(restored.required("layer").stringValue()).isNotEqualTo("ROOM");
        assertThat(restored.at("/translations/en").stringValue()).isEqualTo("confirm the kill");
        // 삭제 전에 시작한 발화는 이전 번호를 계속 읽는다.
        assertThat(termInVersion(2, "확킬").at("/translations/en").stringValue())
                .isEqualTo("secure the kill");
        assertThat(send("DELETE", "/" + termId, "").statusCode()).isEqualTo(404);
        assertThat(state().required("glossary_version").intValue()).isEqualTo(3);
    }

    @Test
    @DisplayName("방장은 남이 등록한 용어도 지우지만 다른 참여자는 지우지 못한다")
    void allowsOnlyRegistrantOrHostToDelete() throws Exception {
        var hostTerm = registerTerm("눕혔다", "knocked");
        joinAsGuest("p_24");
        var hostToken = token;
        try {
            token = tokens.issueTokens(ROOM, "p_24").roomToken();
            assertThat(send("DELETE", "/" + hostTerm, "").statusCode()).isEqualTo(403);
            assertThat(savedTerms()).isEqualTo(1);
            assertThat(state().required("glossary_version").intValue()).isEqualTo(2);

            var first = registerTerm("버스", "carry");
            var second = registerTerm("존버", "camping");
            assertThat(send("DELETE", "/" + first, "").statusCode()).isEqualTo(204);

            token = hostToken;
            assertThat(send("DELETE", "/" + second, "").statusCode()).isEqualTo(204);
            assertThat(savedTerms()).isEqualTo(1);
        } finally {
            tokens.revoke(ROOM, "p_24");
        }
    }

    @Test
    @DisplayName("워커가 읽는 용어집을 바꾸지 못하면 용어도 지우지 않는다")
    void keepsTermWhenDeleteCannotBePublished() throws Exception {
        var termId = registerTerm("눕혔다", "knocked");
        redis.delete(STATE);

        assertThat(send("DELETE", "/" + termId, "").statusCode()).isEqualTo(500);
        assertThat(savedTerms()).isEqualTo(1);
    }

    @Test
    @DisplayName("미리보기는 새 번역과 지금 값을 보여 줄 뿐 저장하지 않고, 그 값으로 바로 저장할 수 있다")
    void previewsWithoutSaving() throws Exception {
        registerTerm("확킬", "secure the kill");
        when(translator.translate("확킬", Lang.KO, "기절한 적을 마무리", Lang.EN, "pubg"))
                .thenReturn("finish the knock");

        var response =
                send(
                        "POST",
                        "/preview",
                        """
                        {"source_text": " 확킬 ", "source_lang": "ko", "meaning": "기절한 적을 마무리"}
                        """);

        assertThat(response.statusCode()).isEqualTo(200);
        var preview = json.readTree(response.body());
        assertThat(preview.at("/translations/en").stringValue()).isEqualTo("finish the knock");
        assertThat(preview.at("/old_translations/en").stringValue()).isEqualTo("secure the kill");
        assertThat(preview.required("old_meaning").isNull()).isTrue();
        assertThat(state().required("glossary_version").intValue()).isEqualTo(2);
        assertThat(termInVersion(2, "확킬").at("/translations/en").stringValue())
                .isEqualTo("secure the kill");

        var saved =
                send(
                        "POST",
                        json.writeValueAsString(
                                json.createObjectNode()
                                        .put("source_text", "확킬")
                                        .put("source_lang", "ko")
                                        .put("meaning", "기절한 적을 마무리")
                                        .<ObjectNode>set(
                                                "translations", preview.required("translations"))
                                        .set(
                                                "old_translations",
                                                preview.required("old_translations"))));
        assertThat(saved.statusCode()).isEqualTo(200);
        assertThat(termInVersion(3, "확킬").at("/translations/en").stringValue())
                .isEqualTo("finish the knock");
    }

    @Test
    @DisplayName("번역을 만들지 못하면 AI_FAILED 로 알리고 용어집은 그대로 둔다")
    void reportsPreviewFailure() throws Exception {
        when(translator.translate(any(), any(), any(), any(), any()))
                .thenThrow(new ApiException(ErrorCode.AI_FAILED));

        var response =
                send(
                        "POST",
                        "/preview",
                        """
                        {"source_text": "눕혔다", "source_lang": "ko", "meaning": "기절시켰다"}
                        """);

        assertThat(response.statusCode()).isEqualTo(502);
        assertThat(json.readTree(response.body()).required("code").stringValue())
                .isEqualTo("AI_FAILED");
        assertThat(state().required("glossary_version").intValue()).isEqualTo(1);
    }

    @Test
    @DisplayName("게스트가 하루 횟수를 다 쓰면 번역하지 않고 AI_LIMIT_REACHED 로 알린다")
    void limitsPreviewPerDay() throws Exception {
        for (int i = 0; i < 100; i++) quota.use("g_23");

        var response =
                send(
                        "POST",
                        "/preview",
                        """
                        {"source_text": "눕혔다", "source_lang": "ko", "meaning": "기절시켰다"}
                        """);

        assertThat(response.statusCode()).isEqualTo(429);
        assertThat(json.readTree(response.body()).required("code").stringValue())
                .isEqualTo("AI_LIMIT_REACHED");
        verifyNoInteractions(translator);
    }

    @ParameterizedTest(name = "용어 {0}자, 뜻 {1}자")
    @CsvSource({"101, 5", "5, 201", "0, 5", "5, 0"})
    @DisplayName("비었거나 너무 긴 입력은 모델에 보내지 않는다")
    void rejectsPreviewInputBeforeModel(int term, int meaning) throws Exception {
        var body =
                "{\"source_text\": \"%s\", \"source_lang\": \"ko\", \"meaning\": \"%s\"}"
                        .formatted("가".repeat(term), "나".repeat(meaning));

        assertThat(send("POST", "/preview", body).statusCode()).isEqualTo(422);
        verifyNoInteractions(translator);
    }

    @Test
    @DisplayName("두 사람이 동시에 다른 용어를 등록해도 마지막 용어집에 둘 다 있다")
    void keepsBothConcurrentTerms() {
        var responses =
                List.of("눕혔다", "버스").parallelStream()
                        .map(text ->
                                CompletableFuture.supplyAsync(() -> {
                                    try {
                                        return send(
                                                        "POST",
                                                        "{\"source_text\": \"%s\", \"source_lang\": \"ko\", \"translations\": {\"en\": \"x\"}}"
                                                                .formatted(text))
                                                .statusCode();
                                    } catch (Exception ex) {
                                        throw new IllegalStateException(ex);
                                    }
                                }))
                        .toList();

        assertThat(responses).extracting(CompletableFuture::join).containsOnly(201);
        assertThat(state().required("glossary_version").intValue()).isEqualTo(3);
        assertThat(termInVersion(3, "눕혔다")).isNotNull();
        assertThat(termInVersion(3, "버스")).isNotNull();
    }

    @Test
    @DisplayName("저장하는 사이 방 상태가 바뀌면 그 변경을 지키면서 다시 시도한다")
    void retriesWithoutLosingOtherChanges() {
        var busyRedis = mock(StringRedisTemplate.class, delegatesTo(redis));
        doAnswer(
                        call -> {
                            if (state().required("version").intValue() == 2) {
                                var changed = (ObjectNode) state();
                                changed.put("version", 3).putArray("participants");
                                redis.opsForValue().set(STATE, json.writeValueAsString(changed));
                            }
                            return redis.execute(
                                    call.<RedisScript<Long>>getArgument(0),
                                    call.<List<String>>getArgument(1),
                                    Arrays.copyOfRange(
                                            call.getArguments(), 2, call.getArguments().length));
                        })
                .when(busyRedis)
                .execute(any(RedisScript.class), anyList(), any(Object[].class));

        new RoomGlossarySnapshots(busyRedis, json, defaultTerms)
                .publishNext(ROOM, new RoomTerms.Room("pubg", "erangel"), List.of());

        assertThat(state().required("participants").size()).isZero();
        assertThat(state().required("version").intValue()).isEqualTo(4);
        assertThat(state().required("glossary_version").intValue()).isEqualTo(2);
    }

    @Test
    @DisplayName("Redis 연결이 계속 실패하면 세 번까지만 시도하고 예외를 낸다")
    void givesUpAfterThreeAttempts() {
        var brokenRedis = mock(StringRedisTemplate.class);
        when(brokenRedis.opsForValue()).thenThrow(new RedisConnectionFailureException("연결 실패"));

        assertThatThrownBy(() ->
                        new RoomGlossarySnapshots(brokenRedis, json, defaultTerms)
                                .publishNext(
                                        ROOM, new RoomTerms.Room("pubg", "erangel"), List.of()))
                .isInstanceOf(RedisConnectionFailureException.class);
        verify(brokenRedis, times(3)).opsForValue();
    }

    private HttpResponse<String> registerAlias(String participantId) throws Exception {
        return send(
                "POST",
                Files.readString(Path.of("../contracts/glossary/alias.register.request.json"))
                        .replace("p_2", participantId));
    }

    @Test
    @DisplayName("별명은 그 사람의 닉네임으로 통역하고, 회원 ID 는 저장만 하고 보내지 않는다")
    void interpretsAliasAsNickname() throws Exception {
        db.update("INSERT INTO users (user_id, nickname, tag) VALUES ('u_alias', '친구', '2301')");
        try {
            joinAsGuest("p_friend");
            db.update(
                    "UPDATE participants SET user_id = 'u_alias', guest_id = NULL WHERE participant_id = 'p_friend'");

            var response = registerAlias("p_friend");

            assertThat(response.statusCode()).isEqualTo(201);
            assertThat(response.body()).doesNotContain("u_alias");
            var term = json.readTree(response.body());
            assertThat(term.required("alias_of").stringValue()).isEqualTo("친구");
            assertThat(term.required("all_games").booleanValue()).isTrue();
            assertThat(term.required("translations"))
                    .isEqualTo(json.readTree("{\"en\":\"친구\",\"ja\":\"친구\",\"zh\":\"친구\"}"));
            var sent = termInVersion(2, "찬영");
            assertThat(sent.propertyNames())
                    .containsExactlyInAnyOrder(
                            "term_id", "layer", "source_text", "source_lang", "translations");
            assertThat(sent.at("/translations/ja").stringValue()).isEqualTo("친구");
            assertThat(
                            db.queryForObject(
                                    "SELECT alias_user_id FROM room_terms WHERE room_id = ?",
                                    String.class,
                                    ROOM))
                    .isEqualTo("u_alias");
        } finally {
            db.update("DELETE FROM room_terms WHERE room_id = ?", ROOM);
            db.update("DELETE FROM participants WHERE participant_id = 'p_friend'");
            db.update("DELETE FROM users WHERE user_id = 'u_alias'");
        }
    }

    @Test
    @DisplayName("다른 게임에서 등록한 같은 말이 있어도 별명은 모든 게임에서 쓴다")
    void usesAliasInEveryGame() throws Exception {
        joinAsGuest("p_friend");
        db.update(
                """
                INSERT INTO room_terms (room_id, created_by, game, source_text, source_lang, translations)
                VALUES (?, 'p_friend', 'valorant', '찬영', 'ko', '{"en": "praise"}')
                """,
                ROOM);
        assertThat(registerAlias("p_friend").statusCode()).isEqualTo(201);
        assertThat(service.findAliases(ROOM)).containsEntry("p_friend", List.of("찬영"));

        db.update("UPDATE rooms SET game = 'valorant' WHERE room_id = ?", ROOM);

        assertThat(service.findAliases(ROOM)).containsEntry("p_friend", List.of("찬영"));
        assertThat(service.visibleEntries(ROOM, null))
                .singleElement()
                .satisfies(it -> assertThat(it.aliasOf()).isNotNull());

        // 별명을 용어로 바꾸면 가려져 있던 이 게임의 용어가 방금 저장한 것을 가리지 않는다.
        var changed =
                send(
                        "POST",
                        """
                        {"source_text": "찬영", "source_lang": "ko", "translations": {"en": "compliment"}}
                        """);
        assertThat(changed.statusCode()).isEqualTo(200);
        assertThat(service.visibleEntries(ROOM, null))
                .singleElement()
                .satisfies(it -> assertThat(it.translations()).containsEntry("en", "compliment"));
    }

    @Test
    @DisplayName("말로 고치는 사이 별명의 주인이 닉네임을 바꿔 들어와도 거절하지 않는다")
    void ignoresOwnerRenameWhileAsking() throws Exception {
        db.update("INSERT INTO users (user_id, nickname, tag) VALUES ('u_alias', '친구', '2301')");
        try {
            db.update(
                    """
                    INSERT INTO room_terms (room_id, created_by, game, source_text, source_lang, translations,
                        alias_nickname, alias_user_id)
                    SELECT ?, participant_id, NULL, '찬영', 'ko', '{"en": "옛 닉네임"}', '옛 닉네임', 'u_alias'
                    FROM participants WHERE room_id = ? LIMIT 1
                    """,
                    ROOM,
                    ROOM);
            joinAsGuest("p_friend");
            var me = new RoomParticipant(ROOM, "p_friend");
            var seen = service.findCurrent(ROOM, "찬영", Lang.KO);
            assertThat(seen.meaning()).isEqualTo("옛 닉네임");
            db.update(
                    "UPDATE participants SET user_id = 'u_alias', guest_id = NULL WHERE participant_id = 'p_friend'");

            var saved =
                    service.registerSpoken(
                            me,
                            new RegisterTermRequest(
                                    "찬영",
                                    Lang.KO,
                                    "칭찬",
                                    Map.of(Lang.EN, "praise"),
                                    null,
                                    null,
                                    seen.game(),
                                    null),
                            seen.stored());

            assertThat(saved.term().meaning()).isEqualTo("칭찬");
        } finally {
            db.update("DELETE FROM room_terms WHERE room_id = ?", ROOM);
            db.update("DELETE FROM participants WHERE participant_id = 'p_friend'");
            db.update("DELETE FROM users WHERE user_id = 'u_alias'");
        }
    }

    @Test
    @DisplayName("별명을 용어로 바꾸면 다른 언어에 남은 닉네임도 지운다")
    void dropsNicknamesWhenAliasBecomesTerm() throws Exception {
        joinAsGuest("p_friend");
        assertThat(registerAlias("p_friend").statusCode()).isEqualTo(201);

        var changed =
                send(
                        "POST",
                        """
                        {"source_text": "찬영", "source_lang": "ko", "translations": {"en": "praise"},
                         "old_translations": {"en": "친구", "ja": "친구", "zh": "친구"}}
                        """);

        assertThat(changed.statusCode()).isEqualTo(200);
        var term = json.readTree(changed.body());
        assertThat(term.required("alias_of").isNull()).isTrue();
        assertThat(term.required("translations")).isEqualTo(json.readTree("{\"en\":\"praise\"}"));
    }

    @Test
    @DisplayName("방에 없는 사람의 별명이나 번역을 함께 보낸 별명은 저장하지 않는다")
    void rejectsAliasOfSomeoneElse() throws Exception {
        assertThat(registerAlias("p_gone").statusCode()).isEqualTo(404);
        var both =
                send(
                        "POST",
                        """
                        {"source_text": "찬영", "source_lang": "ko", "translations": {"en": "Alex"},
                         "alias_participant_id": "p_23"}
                        """);
        assertThat(both.statusCode()).isEqualTo(422);
        assertThat(savedTerms()).isZero();
    }
}
