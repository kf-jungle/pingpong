package com.pingpong.api.report;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.ApiApplication;
import com.pingpong.api.TestcontainersConfiguration;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@SpringBootTest(properties = "spring.application.name=report-test")
@Import(TestcontainersConfiguration.class)
class ReportTests {
    private static final Path FIXTURES = Path.of("../contracts/report");
    private static final String API = "/api/v1/reports";

    @Autowired JdbcClient db;
    @Autowired SessionRepository<? extends Session> sessions;
    @Autowired ReportRepository reports;
    @Autowired ReportCleanup cleanup;
    @Autowired TransactionTemplate transaction;
    @Autowired ObjectMapper json;
    @Autowired WebApplicationContext app;
    private MockMvc mvc;
    private String user;
    private String server;
    private String voice;
    private String message;

    private static MockMvc client(WebApplicationContext context) {
        return MockMvcBuilders.webAppContextSetup(context)
                .addFilters(context.getBean(FilterChainProxy.class))
                .build();
    }

    @BeforeEach
    void setup() throws Exception {
        mvc = client(app);
        user = Files.readString(FIXTURES.resolve("user.request.json"));
        server = Files.readString(FIXTURES.resolve("server.request.json"));
        voice = Files.readString(FIXTURES.resolve("voice.request.json"));
        message = Files.readString(FIXTURES.resolve("message.request.json"));
        db.sql(
                        """
                        INSERT INTO users(user_id,nickname,tag)
                        SELECT 'u_'||i, '신고테스트'||i, '1234' FROM generate_series(1,102) i
                        """)
                .update();
    }

    @AfterEach
    void clearFixtures() {
        db.sql("DELETE FROM reports").update();
        var rooms =
                db.sql("SELECT room_id FROM rooms WHERE room_id='room_1' OR voice_channel_id='c_1'")
                        .query(String.class)
                        .list();
        for (String room : rooms) {
            db.sql("DELETE FROM consent_history WHERE room_id=?").param(room).update();
            db.sql("DELETE FROM room_terms WHERE room_id=?").param(room).update();
            db.sql("DELETE FROM participants WHERE room_id=?").param(room).update();
            db.sql("DELETE FROM rooms WHERE room_id=?").param(room).update();
        }
        db.sql("DELETE FROM channels WHERE channel_id IN ('c_1','dm_1')").update();
        dropServer();
        db.sql("DELETE FROM users WHERE user_id IN (SELECT 'u_'||i FROM generate_series(1,102) i)")
                .update();
    }

    private void dropServer() {
        transaction.executeWithoutResult(tx -> {
            db.sql("DELETE FROM server_members WHERE server_id = 's_1'").update();
            db.sql("DELETE FROM servers WHERE server_id = 's_1'").update();
        });
    }

    private void addServer() {
        transaction.executeWithoutResult(tx -> {
            db.sql("INSERT INTO servers(server_id,name,owner_user_id) VALUES ('s_1','테스트','u_2')")
                    .update();
            db.sql(
                            "INSERT INTO server_members(server_id,user_id) VALUES ('s_1','u_1'),('s_1','u_2')")
                    .update();
        });
    }

    private void addMessage() {
        addServer();
        db.sql(
                        "INSERT INTO channels(channel_id,server_id,type,name) VALUES ('c_1','s_1','text','테스트')")
                .update();
        insertMessage("c_1");
    }

    private void insertMessage(String channel) {
        db.sql(
                        """
                        INSERT INTO messages(message_id,channel_id,channel_seq,author_id,client_message_id,body,lang)
                        VALUES ('m_1',?,1,'u_2','test_1','테스트용 문장','ko')
                        """)
                .param(channel)
                .update();
    }

    private void addRoom() {
        db.sql(
                        """
                        INSERT INTO rooms(room_id,name,game,capacity,visibility)
                        VALUES ('room_1','테스트','test',4,'private')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO participants(participant_id,room_id,user_id,number,nickname,is_host,
                            speak_lang,listen_lang,interpretation_on,voice_clone_on,
                            transcript_consent,ai_processing_consent,voice_sample_consent)
                        SELECT 'p_'||i,'room_1','u_'||i,i,'테스트'||i,i=1,
                            'ko','ko',false,false,false,false,false FROM generate_series(1,2) i
                        """)
                .update();
    }

    private static MockHttpSession login(int member) {
        var session = new MockHttpSession();
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        "u_" + member, null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
        return session;
    }

    private ResultActions send(String body) throws Exception {
        return send(mvc, 1, body);
    }

    private ResultActions send(MockMvc client, int member, String body) throws Exception {
        return client.perform(
                post(API).session(login(member)).contentType("application/json").content(body));
    }

    private int count() {
        return db.sql("SELECT count(*) FROM reports").query(Integer.class).single();
    }

    private void rejected(String body, int http, String code) throws Exception {
        int before = count();
        send(body).andExpect(status().is(http)).andExpect(jsonPath("$.code").value(code));
        assertThat(count()).isEqualTo(before);
    }

    private String expectedBy(String body, int member) {
        var fields = (ObjectNode) json.readTree(body);
        fields.put("expected_user_id", "u_" + member);
        return fields.toString();
    }

    private String target(int member) {
        return user.replace("u_2", "u_" + member);
    }

    private void seed(int total) throws Exception {
        for (int i = 2; i < 2 + total; i++) send(target(i)).andExpect(status().isCreated());
    }

    @Test
    @DisplayName("N01·N05·D02·D03 회원 신고는 설명 없이도 성공하고 양측 탈퇴 후에는 신고자만 비운다")
    void userReport() throws Exception {
        var response = send(user).andExpect(status().isCreated()).andReturn().getResponse();
        var result = json.readTree(response.getContentAsByteArray());
        String id = result.get("report_id").asString();
        String created = result.get("created_at").asString();
        assertThat(id).startsWith("rpt_");
        assertThat(created).endsWith("Z");
        String expected =
                Files.readString(FIXTURES.resolve("create.response.json"))
                        .replace("rpt_00000000000000000000000000000001", id)
                        .replace("2027-01-01T12:00:00Z", created);
        assertThat(result).isEqualTo(json.readTree(expected));
        var row = db.sql("SELECT * FROM reports WHERE report_id=?").param(id).query().singleRow();
        assertThat(row)
                .containsEntry("reporter_id", "u_1")
                .containsEntry("target_user_id", "u_2")
                .containsEntry("context_type", "PROFILE")
                .containsEntry("description", null);
        var expiry =
                db.sql("SELECT expires_at FROM reports")
                        .query((rs, i) -> rs.getTimestamp(1).toInstant())
                        .single();
        assertThat(expiry).isEqualTo(Instant.parse(created).plus(Duration.ofDays(90)));
        db.sql("DELETE FROM users WHERE user_id IN ('u_1','u_2')").update();
        assertThat(db.sql("SELECT reporter_id,target_user_id FROM reports").query().singleRow())
                .containsEntry("reporter_id", null)
                .containsEntry("target_user_id", "u_2");
    }

    @Test
    @DisplayName("다른 탭에서 로그인 계정이 바뀌면 양쪽 모두 읽을 수 있는 글도 신고되지 않는다")
    void switchedReporter() throws Exception {
        addMessage();
        db.sql("INSERT INTO server_members(server_id,user_id) VALUES ('s_1','u_3')").update();
        send(mvc, 3, message)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        assertThat(count()).isZero();
        send(mvc, 3, expectedBy(message, 3)).andExpect(status().isCreated());
        assertThat(db.sql("SELECT reporter_id FROM reports").query(String.class).single())
                .isEqualTo("u_3");
    }

    @Test
    @DisplayName("신고자 불일치를 본인 신고나 게스트 여부보다 먼저 거절한다")
    void reporterBeforeTarget() throws Exception {
        rejected(expectedBy(target(1), 3), 403, "FORBIDDEN");
        addRoom();
        db.sql("UPDATE participants SET user_id=NULL,guest_id='g_2' WHERE participant_id='p_2'")
                .update();
        var participant = Files.readString(FIXTURES.resolve("voice-participant.request.json"));
        rejected(expectedBy(participant, 3), 403, "FORBIDDEN");
        assertThat(count()).isZero();
    }

    @Test
    @DisplayName("신고를 시작한 회원 번호는 비어 있지 않은 문자열로 반드시 보낸다")
    void invalidExpectedUser() throws Exception {
        String body =
                """
                {"target_type":"USER","target_id":"u_2","reason_code":"THREAT"}
                """;
        rejected(body, 422, "INVALID_REQUEST");
        for (var value :
                List.of("null", "\"\"", "\"   \"", "\"\\u00a0\"", "1", "true", "[]", "{}")) {
            rejected(
                    body.replace("{", "{\"expected_user_id\":" + value + ","),
                    422,
                    "INVALID_REQUEST");
        }
    }

    @Test
    @DisplayName("N03·F07·F15·D04 소속 서버만 신고하고 중복을 거절하며 서버 삭제 후에도 신고가 남는다")
    void serverReport() throws Exception {
        rejected(server, 404, "NOT_FOUND");
        addServer();
        send(mvc, 3, expectedBy(server, 3)).andExpect(status().isNotFound());
        assertThat(count()).isZero();
        send(server).andExpect(status().isCreated());
        rejected(server, 409, "REPORT_DUPLICATE");
        dropServer();
        assertThat(db.sql("SELECT target_server_id FROM reports").query(String.class).single())
                .isEqualTo("s_1");
    }

    @Test
    @DisplayName("N04·D05 동석 중 발생한 발언은 음성 없이 회원 신고로만 남고 방 정리 후 새 신고는 거절한다")
    void voiceReport() throws Exception {
        addRoom();
        rejected(voice.replace("u_2", "u_3"), 404, "NOT_FOUND");
        rejected(voice.replace("PARTY_VOICE", "SERVER_VOICE"), 404, "NOT_FOUND");
        send(voice).andExpect(status().isCreated());
        db.sql("DELETE FROM participants WHERE room_id='room_1'").update();
        db.sql("DELETE FROM rooms WHERE room_id='room_1'").update();
        rejected(voice, 404, "NOT_FOUND");
        assertThat(db.sql("SELECT * FROM reports").query().singleRow())
                .containsEntry("target_type", "USER")
                .containsEntry("context_type", "PARTY_VOICE")
                .containsEntry("context_room_id", "room_1")
                .containsEntry("message_snapshot", null);
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    @DisplayName("음성 신고는 참여자와 회원 번호 중 어느 것을 먼저 써도 같은 계정으로 중복 처리한다")
    void voiceParticipant(boolean serverRoom) throws Exception {
        String participant = Files.readString(FIXTURES.resolve("voice-participant.request.json"));
        if (serverRoom) {
            addServerRoom();
            participant = participant.replace("PARTY_VOICE", "SERVER_VOICE");
            send(voice.replace("PARTY_VOICE", "SERVER_VOICE")).andExpect(status().isCreated());
            rejected(participant, 409, "REPORT_DUPLICATE");
        } else {
            addRoom();
            send(participant).andExpect(status().isCreated());
            rejected(voice, 409, "REPORT_DUPLICATE");
        }
        assertThat(db.sql("SELECT * FROM reports").query().singleRow())
                .containsEntry("target_user_id", "u_2")
                .containsEntry("context_room_id", "room_1")
                .containsEntry("context_type", serverRoom ? "SERVER_VOICE" : "PARTY_VOICE");
    }

    @Test
    @DisplayName("음성 신고는 자기 자신·ID 중복과 누락·잘못된 경로를 구분하고 게스트와 다른 방의 참여자는 숨긴다")
    void invalidParticipant() throws Exception {
        addRoom();
        String participant = Files.readString(FIXTURES.resolve("voice-participant.request.json"));
        rejected(participant.replace("p_2", "p_1"), 422, "INVALID_REQUEST");
        rejected(participant.replace("{", "{\"target_id\":\"u_2\","), 422, "INVALID_REQUEST");
        rejected(
                participant.replace("\"target_participant_id\": \"p_2\",", ""),
                422,
                "INVALID_REQUEST");
        rejected(participant.replace("PARTY_VOICE", "PROFILE"), 422, "INVALID_REQUEST");
        rejected(participant.replace("PARTY_VOICE", "SERVER_VOICE"), 404, "NOT_FOUND");
        db.sql(
                        "INSERT INTO rooms(room_id,name,game,capacity,visibility) VALUES ('r_else','테스트','test',4,'private')")
                .update();
        try {
            db.sql("UPDATE participants SET room_id='r_else' WHERE participant_id='p_2'").update();
            rejected(participant, 404, "NOT_FOUND");
        } finally {
            db.sql("UPDATE participants SET room_id='room_1' WHERE participant_id='p_2'").update();
            db.sql("DELETE FROM rooms WHERE room_id='r_else'").update();
        }
        db.sql("UPDATE participants SET user_id=NULL,guest_id='g_2' WHERE participant_id='p_2'")
                .update();
        rejected(participant, 404, "NOT_FOUND");
        assertThat(count()).isZero();
    }

    @Test
    @DisplayName("참여 시간이 겹치지 않으면 같은 방 번호로도 발언을 신고할 수 없다")
    void disjointPresence() throws Exception {
        addRoom();
        db.sql("UPDATE participants SET left_at=joined_at WHERE participant_id='p_2'").update();
        rejected(voice, 404, "NOT_FOUND");
        rejected(
                Files.readString(FIXTURES.resolve("voice-participant.request.json")),
                404,
                "NOT_FOUND");
    }

    @Test
    @DisplayName("채팅에서 두 회원의 읽기 권한을 확인하고 소속이 없으면 신고를 거절한다")
    void chatContext() throws Exception {
        addMessage();
        var body = Files.readString(FIXTURES.resolve("author.request.json"));
        rejected(body.replace("u_2", "u_3"), 404, "NOT_FOUND");
        send(body).andExpect(status().isCreated());
        assertThat(db.sql("SELECT context_server_id FROM reports").query(String.class).single())
                .isEqualTo("s_1");
    }

    @ParameterizedTest
    @ValueSource(strings = {"direct", "group"})
    @DisplayName("차단 뒤에도 DM 참여자의 읽기 권한은 남고 제삼자는 그 경로로 신고할 수 없다")
    void dmContext(String type) throws Exception {
        db.sql("INSERT INTO channels(channel_id,type) VALUES ('dm_1',?)").param(type).update();
        db.sql("INSERT INTO dm_members(channel_id,user_id) VALUES ('dm_1','u_1'),('dm_1','u_2')")
                .update();
        if (type.equals("direct")) {
            db.sql("INSERT INTO dm_pairs VALUES ('dm_1','u_1','u_2')").update();
        } else {
            db.sql("INSERT INTO dm_members(channel_id,user_id) VALUES ('dm_1','u_4')").update();
        }
        db.sql("INSERT INTO user_blocks(blocker_id,blocked_id) VALUES ('u_2','u_1')").update();
        insertMessage("dm_1");
        send(mvc, 3, expectedBy(message, 3))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        assertThat(count()).isZero();
        String body =
                """
                {"expected_user_id":"u_1","target_type":"USER","target_id":"u_2","reason_code":"HARASSMENT",
                 "context_type":"DM","context_channel_id":"dm_1"}
                """;
        send(mvc, 3, expectedBy(body, 3)).andExpect(status().isNotFound());
        assertThat(count()).isZero();
        send(body).andExpect(status().isCreated());
        assertThat(db.sql("SELECT context_channel_id FROM reports").query(String.class).single())
                .isEqualTo("dm_1");
        send(message).andExpect(status().isCreated());
        assertThat(
                        db.sql("SELECT * FROM reports WHERE target_message_id='m_1'")
                                .query()
                                .singleRow())
                .containsEntry("context_type", "DM")
                .containsEntry("context_channel_id", "dm_1")
                .containsEntry("context_server_id", null)
                .containsEntry("message_author_id", "u_2")
                .containsEntry("message_snapshot", "테스트용 문장");
    }

    private void addVoiceChannel() {
        addServer();
        db.sql(
                        "INSERT INTO channels(channel_id,server_id,type,name) VALUES ('c_1','s_1','voice','테스트')")
                .update();
    }

    private void addServerRoom() {
        addVoiceChannel();
        addRoom();
        db.sql("UPDATE rooms SET capacity=NULL,voice_channel_id='c_1' WHERE room_id='room_1'")
                .update();
    }

    @Test
    @DisplayName("서버 음성방의 채널과 서버 번호는 방에서 찾고 탈퇴한 신고자는 거절한다")
    void serverVoice() throws Exception {
        addServerRoom();
        String body = voice.replace("PARTY_VOICE", "SERVER_VOICE");
        send(body).andExpect(status().isCreated());
        assertThat(db.sql("SELECT * FROM reports").query().singleRow())
                .containsEntry("context_channel_id", "c_1")
                .containsEntry("context_server_id", "s_1");
        db.sql("DELETE FROM server_members WHERE server_id='s_1' AND user_id='u_1'").update();
        rejected(body, 404, "NOT_FOUND");
        String participant = Files.readString(FIXTURES.resolve("voice-participant.request.json"));
        rejected(participant.replace("PARTY_VOICE", "SERVER_VOICE"), 404, "NOT_FOUND");
    }

    private <S extends Session> ResultActions joinVoice(SessionRepository<S> store, int member)
            throws Exception {
        // 입장 요청은 Redis에 저장된 회원 세션의 생존 여부도 확인한다.
        var stored = store.createSession();
        var session = new MockHttpSession(null, stored.getId());
        String key = HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY;
        Object context = login(member).getAttribute(key);
        session.setAttribute(key, context);
        stored.setAttribute(key, context);
        store.save(stored);
        try {
            String body = Files.readString(Path.of("../contracts/server/voice-join.request.json"));
            return mvc.perform(
                            post("/api/v1/channels/c_1/join")
                                    .session(session)
                                    .contentType("application/json")
                                    .content(body))
                    .andExpect(status().isCreated());
        } finally {
            store.deleteById(stored.getId());
        }
    }

    @Test
    @DisplayName("서버 음성방 입장과 발언 신고를 동시에 반복해도 둘 다 한 번씩 저장된다")
    void joinAndReport() throws Exception {
        addVoiceChannel();
        var first = joinVoice(sessions, 1).andReturn().getResponse();
        String room = json.readTree(first.getContentAsByteArray()).required("room_id").asString();
        joinVoice(sessions, 2).andExpect(jsonPath("$.room_id").value(room));
        String report = voice.replace("PARTY_VOICE", "SERVER_VOICE").replace("room_1", room);
        // 매회 다른 회원이 입장하고 사유도 바꿔 기존 신고의 중복 제한과 분리한다.
        int next = 3;
        for (String reason : List.of("ABUSIVE_LANGUAGE", "THREAT", "HATE_SPEECH", "HARASSMENT")) {
            int member = next++;
            db.sql("INSERT INTO server_members(server_id,user_id) VALUES ('s_1',?)")
                    .param("u_" + member)
                    .update();
            var statuses =
                    race(
                            2,
                            i -> {
                                if (i == 0) return send(report.replace("ABUSIVE_LANGUAGE", reason));
                                return joinVoice(sessions, member)
                                        .andExpect(jsonPath("$.room_id").value(room));
                            });
            assertThat(statuses).containsExactly(201, 201);
            assertThat(
                            db.sql(
                                            """
                                            SELECT count(*) FROM participants WHERE room_id=?
                                                AND user_id=? AND left_at IS NULL
                                            """)
                                    .params(room, "u_" + member)
                                    .query(Integer.class)
                                    .single())
                    .isOne();
            assertThat(
                            db.sql(
                                            """
                                            SELECT count(*) FROM reports WHERE reporter_id='u_1' AND target_user_id='u_2'
                                                AND context_type='SERVER_VOICE' AND context_room_id=?
                                                AND context_channel_id='c_1' AND reason_code=?
                                            """)
                                    .params(room, reason)
                                    .query(Integer.class)
                                    .single())
                    .isOne();
        }
        assertThat(count()).isEqualTo(4);
    }

    private void awaitBlocked(Future<?> task) {
        // 임의의 지연에 기대지 않고 PostgreSQL에서 실제 잠금 대기를 확인한다.
        long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (!db.sql(
                        """
                        SELECT EXISTS (SELECT 1 FROM pg_locks
                          WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid)))
                        """)
                .query(Boolean.class)
                .single()) {
            assertThat(task.isDone()).as("잠금 경합 확인 전에 작업이 끝남").isFalse();
            assertThat(System.nanoTime()).as("행 잠금 대기").isLessThan(end);
            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(10));
        }
    }

    @Test
    @DisplayName("서버 음성 신고가 채널을 기다릴 때 입장 쪽에서 방 행을 즉시 잠글 수 있다")
    void voiceLockOrder() throws Exception {
        addServerRoom();
        try (var pool = Executors.newSingleThreadExecutor()) {
            Future<Integer> result =
                    transaction.execute(tx -> {
                        db.sql("SELECT 1 FROM channels WHERE channel_id='c_1' FOR UPDATE")
                                .query(Integer.class)
                                .single();
                        Future<Integer> task =
                                pool.submit(() ->
                                        send(voice.replace("PARTY_VOICE", "SERVER_VOICE"))
                                                .andReturn()
                                                .getResponse()
                                                .getStatus());
                        awaitBlocked(task);
                        db.sql("SELECT 1 FROM rooms WHERE room_id='room_1' FOR UPDATE NOWAIT")
                                .query(Integer.class)
                                .single();
                        return task;
                    });
            assertThat(result.get(20, TimeUnit.SECONDS)).isEqualTo(201);
            assertThat(count()).isOne();
        }
    }

    @Test
    @DisplayName("기타 사유에 유니코드 NEXT LINE 하나만 있으면 저장 전에 422를 반환한다")
    void nextLineOnly() throws Exception {
        String body =
                """
                {"expected_user_id":"u_1","target_type":"USER","target_id":"u_2","reason_code":"OTHER","description":"%s"}
                """;
        rejected(body.formatted((char) 0x85), 422, "INVALID_REQUEST");
    }

    @Test
    @DisplayName("F01·F02 비로그인·게스트 요청은 인증 오류이며 신고가 쌓이지 않는다")
    void loginRequired() throws Exception {
        var guest = new MockHttpSession();
        guest.setAttribute("guest_id", "g_1");
        for (var session : List.of(new MockHttpSession(), guest)) {
            mvc.perform(post(API).session(session).contentType("application/json").content(user))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("LOGIN_REQUIRED"));
        }
        assertThat(count()).isZero();
    }

    @Test
    @DisplayName("F03·F05 게스트 ID와 없는 회원 ID로 계정을 신고할 수 없다")
    void missingUsers() throws Exception {
        rejected(user.replace("u_2", "g_1"), 404, "NOT_FOUND");
        rejected(target(500), 404, "NOT_FOUND");
    }

    @ParameterizedTest(name = "잘못된 신고 입력 {index}")
    @DisplayName("F04·F09·F10·F11 본인·대상·사유·발생 위치·위조 필드를 거절한다")
    @ValueSource(
            strings = {
                "{\"expected_user_id\":\"u_1\",\"target_type\":\"USER\",\"target_id\":\"u_1\",\"reason_code\":\"THREAT\"}",
                "{\"expected_user_id\":\"u_1\",\"target_type\":\"VOICE\",\"target_id\":\"u_2\",\"reason_code\":\"THREAT\"}",
                "{\"expected_user_id\":\"u_1\",\"target_type\":\"USER\",\"target_id\":\"u_2\",\"reason_code\":\"SPAM\"}",
                "{\"expected_user_id\":\"u_1\",\"target_type\":\"USER\",\"target_id\":\"u_2\",\"reason_code\":\"OTHER\"}",
                "{\"expected_user_id\":\"u_1\",\"target_type\":\"USER\",\"target_id\":\"u_2\",\"reason_code\":\"OTHER\",\"description\":\"  \"}",
                "{\"expected_user_id\":\"u_1\",\"target_type\":\"USER\",\"target_id\":\"u_2\",\"reason_code\":\"THREAT\",\"reporter_id\":\"u_3\"}",
                "{\"expected_user_id\":\"u_1\",\"target_type\":\"USER\",\"target_id\":\"u_2\",\"reason_code\":0}",
                "{\"expected_user_id\":\"u_1\",\"target_type\":\"USER\",\"target_id\":\"u_2\",\"reason_code\":\"THREAT\",\"context_type\":\"PARTY_VOICE\"}"
            })
    void invalid(String body) throws Exception {
        rejected(body, 422, "INVALID_REQUEST");
    }

    @Test
    @DisplayName("N06·F12 보조 평면 문자도 한 글자로 세며 500자는 접수하고 501자는 거절한다")
    void descriptionLength() throws Exception {
        String body =
                """
                {"expected_user_id":"u_1","target_type":"USER","target_id":"u_2","reason_code":"OTHER","description":"%s"}
                """;
        rejected(body.formatted("🐧".repeat(501)), 422, "INVALID_REQUEST");
        send(body.formatted("🐧".repeat(500))).andExpect(status().isCreated());
        assertThat(count()).isOne();
    }

    // 메시지 삭제 API는 별도 작업이다. 실제 테이블에 적용하는 삭제 동작을 재현한다.
    private int deleteMessage() {
        return db.sql(
                        "UPDATE messages SET deleted_at=clock_timestamp(),body=NULL WHERE message_id='m_1'")
                .update();
    }

    @Test
    @DisplayName("F06·F08 삭제·권한 없는 메시지는 숨기며 신고를 저장하지 않는다")
    void messageAccess() throws Exception {
        addMessage();
        send(mvc, 3, expectedBy(message, 3))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        assertThat(count()).isZero();
        assertThat(deleteMessage()).isOne();
        rejected(message, 404, "NOT_FOUND");
        assertThat(count()).isZero();
    }

    @Test
    @DisplayName("N02·D01 서버는 신고된 글 한 건만 복사하며 원본과 채널을 삭제해도 신고 당시 정보가 남는다")
    void messageSnapshot() throws Exception {
        addMessage();
        for (String field :
                List.of(
                        "message_author_id",
                        "message_snapshot",
                        "context_server_id",
                        "context_channel_id",
                        "context_type")) {
            rejected(
                    message.replace("{", "{\"" + field + "\":\"forged\","), 422, "INVALID_REQUEST");
        }
        var response = send(message).andExpect(status().isCreated()).andReturn().getResponse();
        var receipt = json.readTree(response.getContentAsByteArray());
        assertThat(receipt.propertyNames()).containsExactlyInAnyOrder("report_id", "created_at");
        assertThat(receipt.required("report_id").asString()).startsWith("rpt_");
        assertThat(Instant.parse(receipt.required("created_at").asString())).isNotNull();
        assertThat(deleteMessage()).isOne();
        db.sql("DELETE FROM channels WHERE channel_id='c_1'").update();
        assertThat(db.sql("SELECT * FROM reports").query().singleRow())
                .containsEntry("target_message_id", "m_1")
                .containsEntry("message_snapshot", "테스트용 문장")
                .containsEntry("message_author_id", "u_2")
                .containsEntry("context_server_id", "s_1")
                .containsEntry("context_channel_id", "c_1")
                .containsEntry("context_type", "SERVER_CHAT");
    }

    @Test
    @DisplayName("N08·F13 사유가 달라도 같은 글은 한 번, 만료된 본인 신고만 일괄 삭제 전 교체한다")
    void reportAgainAfterExpiry() throws Exception {
        addMessage();
        db.sql("INSERT INTO server_members(server_id,user_id) VALUES ('s_1','u_3')").update();
        send(message).andExpect(status().isCreated());
        send(mvc, 3, expectedBy(message, 3)).andExpect(status().isCreated());
        assertThat(count()).isEqualTo(2);
        String changed = message.replace("SPAM", "THREAT");
        rejected(changed, 409, "REPORT_DUPLICATE");
        db.sql(
                        """
                        UPDATE reports SET created_at=created_at-interval '2161 hours',
                            expires_at=expires_at-interval '2161 hours'
                        WHERE reporter_id='u_1'
                        """)
                .update();
        db.sql("UPDATE messages SET body='수정된 테스트 문장' WHERE message_id='m_1'").update();
        send(changed).andExpect(status().isCreated());
        assertThat(
                        db.sql("SELECT message_snapshot FROM reports ORDER BY reporter_id")
                                .query(String.class)
                                .list())
                .containsExactly("수정된 테스트 문장", "테스트용 문장");
    }

    @Test
    @DisplayName("계정과 메시지 신고 한도를 합산하며 한도 초과 시에도 같은 글 중복을 먼저 알린다")
    void mixedLimit() throws Exception {
        addMessage();
        seed(9);
        send(message).andExpect(status().isCreated());
        rejected(message, 409, "REPORT_DUPLICATE");
        rejected(target(11), 429, "TOO_MANY_REQUESTS");
        assertThat(count()).isEqualTo(10);
    }

    @Test
    @DisplayName("C01 한 회원이 같은 메시지를 동시에 열 번 신고하면 한 건만 접수한다")
    void messageRace() throws Exception {
        addMessage();
        assertThat(race(10, i -> send(message)))
                .hasSize(10)
                .containsOnly(201, 409)
                .containsOnlyOnce(201);
        assertThat(count()).isOne();
    }

    @Test
    @DisplayName("C05 서로 다른 회원 100명이 같은 글을 동시에 신고하면 100건이 남는다")
    void messageReporters() throws Exception {
        addMessage();
        db.sql(
                        """
                        INSERT INTO server_members(server_id,user_id)
                        SELECT 's_1','u_'||i FROM generate_series(3,102) i
                        """)
                .update();
        assertThat(race(100, i -> send(mvc, i + 3, expectedBy(message, i + 3))))
                .hasSize(100)
                .containsOnly(201);
        assertThat(
                        db.sql(
                                        "SELECT count(distinct reporter_id) FROM reports WHERE target_message_id='m_1'")
                                .query(Integer.class)
                                .single())
                .isEqualTo(100);
        assertThat(count()).isEqualTo(100);
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    @DisplayName("C07 글 또는 채널 삭제가 먼저 잠그면 대기하던 신고는 커밋 후 404로 끝난다")
    void deletionWins(boolean deleteChannel) throws Exception {
        addMessage();
        try (var pool = Executors.newSingleThreadExecutor()) {
            Future<ResultActions> report =
                    transaction.execute(tx -> {
                        if (deleteChannel) {
                            assertThat(
                                            db.sql("DELETE FROM channels WHERE channel_id='c_1'")
                                                    .update())
                                    .isOne();
                        } else {
                            assertThat(deleteMessage()).isOne();
                        }
                        var task = pool.submit(() -> send(message));
                        awaitBlocked(task);
                        return task;
                    });
            report.get(20, TimeUnit.SECONDS)
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        }
        assertThat(count()).isZero();
    }

    @Test
    @DisplayName("C07 신고가 먼저 글을 잠그면 삭제가 커밋까지 대기하고 신고에 원문이 남는다")
    void reportWins() throws Exception {
        addMessage();
        try (var pool = Executors.newSingleThreadExecutor()) {
            // MVC의 신고 서비스가 참여하는 트랜잭션을 열어 커밋 직전 상태에서 잠금을 확인한다.
            Future<Integer> deletion =
                    transaction.execute(tx -> {
                        try {
                            send(message).andExpect(status().isCreated());
                        } catch (Exception e) {
                            throw new AssertionError(e);
                        }
                        var task = pool.submit(this::deleteMessage);
                        awaitBlocked(task);
                        return task;
                    });
            assertThat(deletion.get(20, TimeUnit.SECONDS)).isOne();
        }
        assertThat(db.sql("SELECT message_snapshot FROM reports").query(String.class).single())
                .isEqualTo("테스트용 문장");
    }

    @Test
    @DisplayName("N07·N09·F14 같은 대상의 다른 사유는 접수하고 10분 경계부터 재신고한다")
    void duplicateWindow() throws Exception {
        send(user).andExpect(status().isCreated());
        rejected(user, 409, "REPORT_DUPLICATE");
        var first =
                db.sql("SELECT created_at FROM reports")
                        .query((rs, i) -> rs.getTimestamp(1).toInstant())
                        .single();
        var request = json.readValue(user, CreateReportRequest.class);
        assertThat(reports.isDuplicate("u_1", request, first.plusSeconds(599))).isTrue();
        assertThat(reports.isDuplicate("u_1", request, first.plusSeconds(600))).isFalse();
        send(user.replace("HARASSMENT", "THREAT")).andExpect(status().isCreated());
        db.sql(
                        """
                        UPDATE reports SET created_at=created_at-interval '10 minutes',
                            expires_at=expires_at-interval '10 minutes' WHERE reporter_id='u_1'
                        """)
                .update();
        send(user).andExpect(status().isCreated());
        assertThat(count()).isEqualTo(3);
    }

    @Test
    @DisplayName("N10·F16 최근 9건이면 접수, 10건이면 거절하고 정확히 60분 전의 행을 제외한다")
    void hourlyLimit() throws Exception {
        seed(9);
        assertThat(reports.recentCount("u_1", reports.now())).isEqualTo(9);
        send(target(11)).andExpect(status().isCreated());
        assertThat(count()).isEqualTo(10);
        rejected(target(12), 429, "TOO_MANY_REQUESTS");
        db.sql(
                        """
                        UPDATE reports SET created_at=created_at-interval '1 minute',
                            expires_at=expires_at-interval '1 minute' WHERE target_user_id='u_2'
                        """)
                .update();
        var first =
                db.sql("SELECT min(created_at) FROM reports")
                        .query((rs, i) -> rs.getTimestamp(1).toInstant())
                        .single();
        assertThat(reports.recentCount("u_1", first.plusSeconds(3599))).isEqualTo(10);
        assertThat(reports.recentCount("u_1", first.plusSeconds(3600))).isEqualTo(9);
    }

    @Test
    @DisplayName("D06·D07 접수 90일 직전에는 보관하고 만료 시각부터 삭제한다")
    void expiryBoundary() throws Exception {
        send(user).andExpect(status().isCreated());
        var expires =
                db.sql("SELECT expires_at FROM reports")
                        .query((rs, i) -> rs.getTimestamp(1).toInstant())
                        .single();
        assertThat(reports.deleteExpired(expires.minusSeconds(1))).isZero();
        assertThat(count()).isOne();
        assertThat(reports.deleteExpired(expires)).isOne();
        assertThat(count()).isZero();
    }

    @Test
    @DisplayName("D08 청소 중 트랜잭션 중단 후 다음 실행에서 만료 행만 삭제한다")
    void cleanupRetry() throws Exception {
        seed(2);
        db.sql(
                        """
                        UPDATE reports SET created_at=created_at-interval '2161 hours',
                            expires_at=expires_at-interval '2161 hours' WHERE target_user_id='u_2'
                        """)
                .update();
        transaction.executeWithoutResult(tx -> {
            cleanup.deleteExpired();
            assertThat(count()).isOne();
            tx.setRollbackOnly();
        });
        assertThat(count()).isEqualTo(2);
        cleanup.deleteExpired();
        assertThat(db.sql("SELECT target_user_id FROM reports").query(String.class).single())
                .isEqualTo("u_3");
    }

    @Test
    @DisplayName("C08 실제 DB 제약 위반 후 신고와 잠금이 롤백되어 같은 회원이 다시 접수할 수 있다")
    void retryAfterConstraintFailure() throws Exception {
        db.sql("ALTER TABLE reports ADD CONSTRAINT reports_test_fail CHECK (false) NOT VALID")
                .update();
        try {
            rejected(user, 500, "INTERNAL_ERROR");
        } finally {
            db.sql("ALTER TABLE reports DROP CONSTRAINT reports_test_fail").update();
        }
        send(user).andExpect(status().isCreated());
        assertThat(count()).isOne();
    }

    @Test
    @ExtendWith(OutputCaptureExtension.class)
    @DisplayName("메시지 신고 저장 중 DB 오류가 나도 원문과 신고 사유가 응답과 로그에 노출되지 않는다")
    void privateFailure(CapturedOutput output) throws Exception {
        addMessage();
        db.sql("ALTER TABLE reports ADD CONSTRAINT reports_private_fail CHECK (false) NOT VALID")
                .update();
        try {
            String body = message.replace("{", "{\"description\":\"테스트용 상세 사유\",");
            var response =
                    send(body)
                            .andExpect(status().isInternalServerError())
                            .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
                            .andReturn()
                            .getResponse();
            assertThat(response.getContentAsString()).doesNotContain("테스트용 문장", "테스트용 상세 사유");
            assertThat(output.getAll())
                    .contains("신고 저장 실패")
                    .doesNotContain("테스트용 문장", "테스트용 상세 사유");
            assertThat(count()).isZero();
        } finally {
            db.sql("ALTER TABLE reports DROP CONSTRAINT reports_private_fail").update();
        }
        send(message).andExpect(status().isCreated());
        assertThat(count()).isOne();
    }

    @Test
    @DisplayName("메시지 신고는 만료 직전까지 중복이고 정확히 90일이 되면 만료된다. 청소는 한국 시각 매일 3시다")
    void messageExpiryBoundary() throws Exception {
        addMessage();
        send(message).andExpect(status().isCreated());
        var created =
                db.sql("SELECT created_at FROM reports")
                        .query((rs, i) -> rs.getTimestamp(1).toInstant())
                        .single();
        var expiry = created.plus(Duration.ofDays(90));
        var request = json.readValue(message, CreateReportRequest.class);
        assertThat(reports.isDuplicate("u_1", request, expiry.minusMillis(1))).isTrue();
        assertThat(reports.isDuplicate("u_1", request, expiry)).isFalse();
        assertThat(reports.deleteExpired(expiry)).isOne();
        var job =
                ReportCleanup.class
                        .getDeclaredMethod("deleteExpired")
                        .getAnnotation(Scheduled.class);
        assertThat(job.cron()).isEqualTo("0 0 3 * * *");
        assertThat(job.zone()).isEqualTo("Asia/Seoul");
    }

    @Test
    @DisplayName("합성 신고 행의 메시지 중복 제약과 원본 삭제 독립성을 DB에서 확인한다")
    void syntheticMessageConstraints() {
        addMessage();
        String insert =
                """
                INSERT INTO reports(reporter_id,target_type,target_message_id,reason_code,context_type,
                    message_author_id,message_snapshot,created_at,expires_at)
                VALUES (?,'MESSAGE','m_1','SPAM','SERVER_CHAT','u_2','합성 자료',now(),now()+interval '2160 hours')
                """;
        db.sql(insert).param("u_1").update();
        assertThatThrownBy(() -> db.sql(insert).param("u_1").update())
                .isInstanceOf(DataIntegrityViolationException.class);
        db.sql(insert).param("u_3").update();
        db.sql("DELETE FROM channels WHERE channel_id='c_1'").update();
        assertThat(db.sql("SELECT message_snapshot FROM reports").query(String.class).list())
                .containsExactly("합성 자료", "합성 자료");
    }

    @FunctionalInterface
    private interface Request {
        ResultActions run(int index) throws Exception;
    }

    private List<Integer> race(int size, Request request) throws Exception {
        var start = new CyclicBarrier(size);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var pending = new ArrayList<Future<Integer>>();
            for (int i = 0; i < size; i++) {
                int index = i;
                pending.add(
                        pool.submit(() -> {
                            start.await(30, TimeUnit.SECONDS);
                            return request.run(index).andReturn().getResponse().getStatus();
                        }));
            }
            var results = new ArrayList<Integer>();
            for (var response : pending) results.add(response.get(60, TimeUnit.SECONDS));
            return results;
        }
    }

    @Test
    @DisplayName("C02 동일 회원에게 동일 사유로 동시에 10건을 보내면 한 건만 접수한다")
    void duplicateRace() throws Exception {
        assertThat(race(10, i -> send(user)))
                .containsOnly(201, 409)
                .containsOnlyOnce(201)
                .hasSize(10);
        assertThat(count()).isOne();
    }

    @Test
    @DisplayName("사유 하나만 겹치는 두 복수 신고가 동시에 도착해도 한 건만 접수한다")
    void overlappingReasonRace() throws Exception {
        addMessage();
        String first = multi("author");
        String second =
                first.replace("HARASSMENT", "THREAT").replace("ABUSIVE_LANGUAGE", "HARASSMENT");
        assertThat(race(2, i -> send(i == 0 ? first : second))).containsExactlyInAnyOrder(201, 409);
        assertThat(count()).isOne();
        assertThat(
                        db.sql("SELECT array_to_string(reason_codes, ',') FROM reports")
                                .query(String.class)
                                .single())
                .isIn("ABUSIVE_LANGUAGE,HARASSMENT", "HARASSMENT,THREAT");
    }

    @Test
    @DisplayName("C03 이미 9건일 때 다른 대상 10명에 대한 동시 신고 중 한 건만 접수한다")
    void lastSlot() throws Exception {
        seed(9);
        assertThat(race(10, i -> send(target(i + 11))))
                .containsOnly(201, 429)
                .containsOnlyOnce(201)
                .hasSize(10);
        assertThat(count()).isEqualTo(10);
    }

    @Test
    @DisplayName("C04 다른 대상 100명에게 동시에 신고해도 10건만 접수한다")
    void hundredAttempts() throws Exception {
        var responses = race(100, i -> send(target(i + 2)));
        assertThat(responses).containsOnly(201, 429).hasSize(100);
        assertThat(responses).filteredOn(code -> code == 201).hasSize(10);
        assertThat(count()).isEqualTo(10);
    }

    @Test
    @DisplayName("100명이 같은 계정을 동시에 신고하면 각자 한 건씩 접수한다")
    void separateReporters() throws Exception {
        assertThat(race(100, i -> send(mvc, i + 3, expectedBy(user, i + 3))))
                .containsOnly(201)
                .hasSize(100);
        assertThat(
                        db.sql("SELECT count(distinct reporter_id) FROM reports")
                                .query(Integer.class)
                                .single())
                .isEqualTo(100);
    }

    @Test
    @DisplayName("C06 같은 PostgreSQL을 공유하는 두 Spring 앱은 신고자의 마지막 한 자리를 공유한다")
    void sharedDatabase(@Autowired PostgreSQLContainer postgres) throws Exception {
        try (var second =
                new SpringApplicationBuilder(ApiApplication.class)
                        .run(
                                "--server.port=0",
                                "--spring.datasource.url=" + postgres.getJdbcUrl(),
                                "--spring.datasource.username=" + postgres.getUsername(),
                                "--spring.datasource.password=" + postgres.getPassword(),
                                "--spring.data.redis.url="
                                        + app.getEnvironment()
                                                .getRequiredProperty("spring.data.redis.url"),
                                "--livekit.api-key=devkey",
                                "--livekit.api-secret=secret")) {
            var other = client((WebApplicationContext) second);
            assertThat(race(2, i -> send(i == 0 ? mvc : other, 1, user)))
                    .containsExactlyInAnyOrder(201, 409);
            assertThat(count()).isOne();
            for (int i = 3; i <= 10; i++) send(target(i)).andExpect(status().isCreated());
            assertThat(count()).isEqualTo(9);
            assertThat(race(2, i -> send(i == 0 ? mvc : other, 1, target(11 + i))))
                    .containsExactlyInAnyOrder(201, 429);
            assertThat(count()).isEqualTo(10);
        }
    }

    private static final String REVIEW = "/api/v1/servers/s_1/reports";

    private String multi(String name) throws Exception {
        return Files.readString(FIXTURES.resolve(name + "-multi.request.json"));
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("계정과 서버는 단일·복수 사유의 순서와 관계없이 일부가 겹쳐도 전체를 거부한다")
    void overlappingReasons(boolean legacyFirst) throws Exception {
        addMessage();
        String author = multi("author");
        String site = multi("server");
        send(legacyFirst ? user : author).andExpect(status().isCreated());
        send(legacyFirst ? server : site).andExpect(status().isCreated());
        rejected(legacyFirst ? author : user, 409, "REPORT_DUPLICATE");
        rejected(legacyFirst ? site : server, 409, "REPORT_DUPLICATE");
        assertThat(count()).isEqualTo(2);
        if (!legacyFirst) {
            rejected(author.replace("ABUSIVE_LANGUAGE", "THREAT"), 409, "REPORT_DUPLICATE");
            rejected(site.replace("ILLEGAL_ACTIVITY", "SCAM"), 409, "REPORT_DUPLICATE");
            send(user.replace("HARASSMENT", "THREAT")).andExpect(status().isCreated());
        }
        db.sql(
                        "UPDATE reports SET created_at=created_at-interval '10 minutes', expires_at=expires_at-interval '10 minutes'")
                .update();
        send(legacyFirst ? author : user).andExpect(status().isCreated());
        send(legacyFirst ? site : server).andExpect(status().isCreated());
    }

    @Test
    @DisplayName("복수 사유는 기존 응답을 유지하고 증거와 시간당 신고 횟수 모두 한 건이다")
    void oneReportForManyReasons() throws Exception {
        addMessage();
        seed(9);
        var receipt =
                send(multi("message")).andExpect(status().isCreated()).andReturn().getResponse();
        assertThat(json.readTree(receipt.getContentAsByteArray()).propertyNames())
                .containsExactlyInAnyOrder("report_id", "created_at");
        assertThat(reports.recentCount("u_1", reports.now())).isEqualTo(10);
        assertThat(
                        db.sql(
                                        """
                                        SELECT reason_code, array_to_string(reason_codes, ',') AS reasons, message_snapshot
                                        FROM reports WHERE target_message_id='m_1'
                                        """)
                                .query()
                                .singleRow())
                .containsEntry("reason_code", "ABUSIVE_LANGUAGE")
                .containsEntry("reasons", "ABUSIVE_LANGUAGE,SPAM")
                .containsEntry("message_snapshot", "테스트용 문장");
        rejected(message.replace("SPAM", "SCAM"), 409, "REPORT_DUPLICATE");
        rejected(target(12), 429, "TOO_MANY_REQUESTS");
        assertThat(count()).isEqualTo(10);
    }

    @Test
    @DisplayName("복수 사유 요청은 배열의 각 원소와 중복·대상·기타 설명·단수 필드 동시 지정을 검증한다")
    void invalidReasonSets() throws Exception {
        addServer();
        for (String value :
                List.of(
                        "null",
                        "[]",
                        "42",
                        "\"HARASSMENT\"",
                        "[1]",
                        "[null]",
                        "[true]",
                        "[{}]",
                        "[\"UNKNOWN\"]",
                        "[\"THREAT\",\"THREAT\"]",
                        "[\"THREAT\",\"SPAM\"]")) {
            rejected(
                    user.replace("\"reason_code\": \"HARASSMENT\"", "\"reason_codes\": " + value),
                    422,
                    "INVALID_REQUEST");
        }
        rejected(user.replace("{", "{\"reason_codes\":null,"), 422, "INVALID_REQUEST");
        rejected(
                multi("server").replace("{", "{\"reason_code\":\"ILLEGAL_ACTIVITY\","),
                422,
                "INVALID_REQUEST");
        rejected(multi("server").replace("{", "{\"reason_code\":null,"), 422, "INVALID_REQUEST");
        var site = (ObjectNode) json.readTree(multi("server"));
        site.remove("description");
        rejected(site.toString(), 422, "INVALID_REQUEST");
        for (String reason : List.of(" ", "\u00a0\u0085", "가".repeat(501))) {
            site.put("description", reason);
            rejected(site.toString(), 422, "INVALID_REQUEST");
        }
        site.put("description", "가".repeat(500));
        send(site.toString()).andExpect(status().isCreated());
        send(user.replace("\"reason_code\": \"HARASSMENT\"", "\"reason_codes\": [\"HARASSMENT\"]"))
                .andExpect(status().isCreated());
        rejected(user, 409, "REPORT_DUPLICATE");
    }

    @Test
    @DisplayName("음성 참여자 복수 사유는 회원 신고 한 건으로 저장하고 같은 회원의 단일 신고와 중복 처리한다")
    void voiceReasons() throws Exception {
        addServerRoom();
        send(multi("voice").replace("PARTY_VOICE", "SERVER_VOICE")).andExpect(status().isCreated());
        rejected(user.replace("HARASSMENT", "THREAT"), 409, "REPORT_DUPLICATE");
        assertThat(
                        db.sql(
                                        "SELECT target_user_id, message_snapshot, context_server_id FROM reports")
                                .query()
                                .singleRow())
                .containsEntry("target_user_id", "u_2")
                .containsEntry("context_server_id", "s_1")
                .containsEntry("message_snapshot", null);
        mvc.perform(get(REVIEW).session(login(2)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].target_type").value("USER"))
                .andExpect(
                        jsonPath("$.items[0].reason_codes")
                                .value(
                                        org.hamcrest.Matchers.contains(
                                                "ABUSIVE_LANGUAGE", "THREAT")));
    }

    @Test
    @DisplayName("서버 신고 목록은 소유자와 명시적으로 위임받은 회원만 읽고 회수와 탈퇴 직후 차단한다")
    void reviewPermission() throws Exception {
        addServer();
        mvc.perform(get(REVIEW))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("LOGIN_REQUIRED"));
        mvc.perform(get(REVIEW).session(login(3))).andExpect(status().isForbidden());
        mvc.perform(get(REVIEW).session(login(2))).andExpect(status().isOk());
        db.sql("INSERT INTO server_member_roles VALUES ('s_1','u_1','admin')").update();
        db.sql(
                        "INSERT INTO server_custom_roles(server_id,role_id,name,color,position) VALUES ('s_1','reviewer','역할','#123456',1)")
                .update();
        db.sql("INSERT INTO server_custom_role_assignments VALUES ('s_1','u_1','reviewer')")
                .update();
        db.sql("INSERT INTO server_role_delegations VALUES ('s_1','reviewer','manage_messages')")
                .update();
        var session = login(1);
        mvc.perform(get(REVIEW).session(session))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        var grant =
                "INSERT INTO server_role_delegations VALUES ('s_1','reviewer','moderate_members')";
        db.sql(grant).update();
        mvc.perform(get(REVIEW).session(session)).andExpect(status().isOk());
        db.sql(
                        "DELETE FROM server_role_delegations WHERE server_id='s_1' AND action='moderate_members'")
                .update();
        mvc.perform(get(REVIEW).session(session)).andExpect(status().isForbidden());
        db.sql(grant).update();
        db.sql("DELETE FROM server_members WHERE server_id='s_1' AND user_id='u_1'").update();
        mvc.perform(get(REVIEW).session(session)).andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("서버 목록에는 신고자·대상·원문·설명 없이 단일 및 복수 사유를 배열로만 보여 준다")
    void reviewResponse() throws Exception {
        addMessage();
        send(message).andExpect(status().isCreated());
        send(multi("author")).andExpect(status().isCreated());
        send(server).andExpect(status().isCreated());
        send(target(3)).andExpect(status().isCreated());
        db.sql(
                        "UPDATE reports SET report_id=CASE WHEN target_type='MESSAGE' THEN 'rpt_1' ELSE 'rpt_2' END, description='비공개' WHERE context_type='SERVER_CHAT'")
                .update();
        var result =
                mvc.perform(get(REVIEW).session(login(2)))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse();
        var actual = json.readTree(result.getContentAsByteArray());
        var expected = json.readTree(FIXTURES.resolve("list.response.json").toFile());
        for (int i = 0; i < 2; i++) {
            String stamp = actual.required("items").required(i).required("created_at").asString();
            Instant.parse(stamp);
            ((ObjectNode) expected.required("items").required(i)).put("created_at", stamp);
        }
        assertThat(actual).isEqualTo(expected);
    }

    @Test
    @DisplayName("30건을 넘겨도 동일 접수 시각은 ID 역순으로 이어지고 비공개·타 서버·만료 신고를 커서로 쓸 수 없다")
    void reviewCursor() throws Exception {
        addServer();
        db.sql(
                        """
                        INSERT INTO reports(report_id,reporter_id,target_type,target_user_id,reason_code,context_type,context_server_id,created_at,expires_at)
                        SELECT 'rpt_'||lpad(i::text,2,'0'),'u_1','USER','u_2','HARASSMENT',
                               CASE i WHEN 31 THEN 'DM' WHEN 32 THEN 'PARTY_VOICE' ELSE 'SERVER_CHAT' END,
                               CASE WHEN i=33 THEN 's_2' ELSE 's_1' END,
                               moment,moment + interval '2160 hours'
                        FROM generate_series(1,34) i
                        CROSS JOIN LATERAL (SELECT now() - CASE i WHEN 34 THEN interval '91 days' ELSE interval '0' END AS moment) t
                        """)
                .update();
        var owner = login(2);
        mvc.perform(get(REVIEW).session(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(30))
                .andExpect(jsonPath("$.items[0].report_id").value("rpt_30"))
                .andExpect(jsonPath("$.items[29].report_id").value("rpt_01"))
                .andExpect(jsonPath("$.next_before").isEmpty());
        db.sql(
                        "INSERT INTO reports(report_id,target_type,target_user_id,reason_code,context_type,context_server_id,created_at,expires_at) SELECT 'rpt_00',target_type,target_user_id,reason_code,context_type,context_server_id,created_at,expires_at FROM reports WHERE report_id='rpt_01'")
                .update();
        mvc.perform(get(REVIEW).session(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(30))
                .andExpect(jsonPath("$.next_before").value("rpt_01"));
        mvc.perform(get(REVIEW).session(owner).param("before", "rpt_01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].report_id").value("rpt_00"))
                .andExpect(jsonPath("$.next_before").isEmpty());
        for (String id : List.of("", " ", "unknown", "rpt_31", "rpt_32", "rpt_33", "rpt_34")) {
            mvc.perform(get(REVIEW).session(owner).param("before", id))
                    .andExpect(status().is(422))
                    .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        }
    }
}
