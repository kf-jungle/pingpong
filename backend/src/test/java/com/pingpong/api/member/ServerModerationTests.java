package com.pingpong.api.member;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.test.context.transaction.TestTransaction;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class ServerModerationTests {
    private static final String MEMBERS = "/api/v1/servers/s_1/members";
    private static final String ADMIN = MEMBERS + "/u_2/roles/admin";
    private static final String BAN = "/api/v1/servers/s_1/bans";
    private static final String TIMEOUT = MEMBERS + "/u_2/timeout";
    private static final String CHAT = "/api/v1/channels/c_1/messages";
    private static final String SETTINGS = "/api/v1/me/notification-settings";
    private static final String JOIN = "/api/v1/server-invites/test_moderation/join";
    private static final String TEXT = "{\"client_message_id\":\"test-a\",\"text\":\"시험\"}";
    private static final Path EXAMPLES = Path.of("../contracts/member");

    @Autowired JdbcClient db;
    @Autowired SessionRepository<?> sessions;
    @Autowired TransactionTemplate tx;
    @Autowired ObjectMapper json;
    private MockMvc mvc;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired FilterChainProxy security) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        if (!TestTransaction.isActive()) return;
        db.sql(
                        """
                        INSERT INTO users (user_id, nickname, tag)
                        VALUES ('u_1', '하늘', '0001'), ('u_2', '바다', '0002'), ('u_3', '구름', '0003')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO servers (server_id, name, owner_user_id)
                        VALUES ('s_1', '연습 서버', 'u_1'), ('s_2', '다른 서버', 'u_3')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO server_members (server_id, user_id)
                        VALUES ('s_1', 'u_2'), ('s_1', 'u_1'), ('s_1', 'u_3'), ('s_2', 'u_3'), ('s_2', 'u_2')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO channels (channel_id, server_id, name, type)
                        VALUES ('c_1', 's_1', '일반', 'text'), ('c_2', 's_2', '일반', 'text'),
                               ('v_1', 's_1', '음성', 'voice')
                        """)
                .update();
        db.sql(
                        "INSERT INTO server_invites(code,server_id,created_by) VALUES ('test_moderation','s_1','u_1')")
                .update();
    }

    private MockHttpSession login(String id) {
        var session = new MockHttpSession();
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        id, null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
        return session;
    }

    private String example(String file) throws Exception {
        return Files.readString(EXAMPLES.resolve(file + ".request.json"));
    }

    private MockHttpServletRequestBuilder body(
            MockHttpServletRequestBuilder request, String content) {
        return request.contentType("application/json").content(content);
    }

    private void apply(MockHttpServletRequestBuilder request, String file) throws Exception {
        String content = example(file);
        // 해제 예시의 시각은 이 시험에서 방금 만든 제재의 시각으로 바꿔 보낸다.
        if (file.equals("clear-timeout"))
            content = content.replace("2027-01-02T07:00:00Z", shownTimeout());
        if (file.equals("unban")) content = content.replace("2027-01-02T06:00:00Z", shownBan());
        mvc.perform(body(request, content).session(login("u_1"))).andExpect(status().isNoContent());
    }

    private void blocked(MockHttpServletRequestBuilder request) throws Exception {
        mvc.perform(request.session(login("u_2")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    private String shown(String path, String field) throws Exception {
        var content =
                mvc.perform(get(path).session(login("u_1")))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsString();
        return com.jayway.jsonpath.JsonPath.<List<String>>read(content, field).getFirst();
    }

    private String shownTimeout() throws Exception {
        return shown(MEMBERS, "$.members[?(@.user_id=='u_2')].timeout_until");
    }

    private String shownBan() throws Exception {
        return shown(BAN, "$.items[?(@.user_id=='u_2')].banned_at");
    }

    private void send(MockHttpServletRequestBuilder request, int expected, String fields)
            throws Exception {
        String content =
                "{\"expected_user_id\":\"u_1\",\"request_id\":\"%s\"%s}"
                        .formatted(java.util.UUID.randomUUID(), fields);
        var response = mvc.perform(body(request, content).session(login("u_1")));
        response.andExpect(status().is(expected));
        if (expected == 409) response.andExpect(jsonPath("$.code").value("MODERATION_CONFLICT"));
        if (expected == 422) response.andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    private int actions() {
        return db.sql("SELECT count(*) FROM server_moderation_actions WHERE server_id='s_1'")
                .query(Integer.class)
                .single();
    }

    @Test
    @DisplayName("읽기 전용 공지의 반응과 위임 고정은 타임아웃 동안만 추가·취소를 막고 조회는 유지한다")
    void timeoutBlocksActivity() throws Exception {
        db.sql("UPDATE channels SET type='announcement' WHERE channel_id='c_1'").update();
        db.sql(
                        "INSERT INTO server_custom_roles(server_id,role_id,name,color,position) VALUES ('s_1','r_pin','공지 담당','#121212',1)")
                .update();
        db.sql("INSERT INTO server_custom_role_assignments VALUES ('s_1','u_2','r_pin')").update();
        db.sql("INSERT INTO server_role_delegations VALUES ('s_1','r_pin','pin_messages')")
                .update();
        String written =
                mvc.perform(body(post(CHAT), TEXT).session(login("u_1")))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString();
        String message = CHAT + "/" + json.readTree(written).get("message_id").asString();
        String reaction = message + "/reactions/✅";
        String pin = message + "/pin";
        String pins = "/api/v1/channels/c_1/pins";
        var member = login("u_2");
        blocked(body(post(CHAT), TEXT));
        mvc.perform(put(reaction).session(member)).andExpect(status().isNoContent());
        mvc.perform(put(pin).session(member)).andExpect(status().isNoContent());

        apply(put(TIMEOUT), "timeout");
        blocked(put(message + "/reactions/👍"));
        blocked(delete(reaction));
        blocked(put(pin));
        blocked(delete(pin));
        mvc.perform(get(reaction).session(member))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1));
        mvc.perform(get(pins).session(member))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.can_react").value(false))
                .andExpect(jsonPath("$.can_pin").value(false))
                .andExpect(jsonPath("$.can_unpin").value(false));

        apply(delete(TIMEOUT), "clear-timeout");
        mvc.perform(delete(reaction).session(member)).andExpect(status().isNoContent());
        mvc.perform(delete(pin).session(member)).andExpect(status().isNoContent());
        blocked(body(post(CHAT), TEXT));
    }

    @Test
    @DisplayName("타임아웃은 글쓰기와 반응만 막고, 만료되거나 해제하면 기존 역할의 쓰기를 복원한다")
    void timeout() throws Exception {
        var written =
                mvc.perform(
                                body(post(CHAT), TEXT.replace("test-a", "test-own"))
                                        .session(login("u_2")))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString();
        String own =
                CHAT + "/" + com.jayway.jsonpath.JsonPath.<String>read(written, "$.message_id");
        apply(put(TIMEOUT), "timeout");
        apply(put(TIMEOUT), "timeout");
        assertThat(actions()).isOne();
        var member = login("u_2");
        mvc.perform(get(CHAT).session(member)).andExpect(status().isOk());
        mvc.perform(get(SETTINGS).session(member))
                .andExpect(status().isOk())
                .andExpect(
                        jsonPath("$.targets[?(@.channel_id=='c_1')].can_write")
                                .value(org.hamcrest.Matchers.contains(false)))
                .andExpect(
                        jsonPath("$.targets[?(@.channel_id=='c_2')].can_write")
                                .value(org.hamcrest.Matchers.contains(true)));
        mvc.perform(get(MEMBERS).session(member))
                .andExpect(jsonPath("$.members[1].timeout_until").isNotEmpty());
        mvc.perform(get(MEMBERS).session(login("u_3")))
                .andExpect(jsonPath("$.members[1].timeout_until").isEmpty());
        blocked(body(post(CHAT), TEXT));
        blocked(body(patch(own), "{\"text\":\"수정\"}"));
        blocked(put(CHAT + "/m_1/reactions/example"));
        blocked(delete(CHAT + "/m_1/reactions/example"));
        mvc.perform(
                        body(put(TIMEOUT), example("timeout").replace("600", "3600"))
                                .session(login("u_1")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("MODERATION_CONFLICT"));
        apply(delete(TIMEOUT), "clear-timeout");
        mvc.perform(body(patch(own), "{\"text\":\"수정\"}").session(member))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.text").value("수정"));
        mvc.perform(body(post(CHAT), TEXT).session(member)).andExpect(status().isCreated());
        mvc.perform(
                        body(put(TIMEOUT), example("timeout").replace("0122", "0422"))
                                .session(login("u_1")))
                .andExpect(status().isNoContent());
        db.sql(
                        "UPDATE server_moderation SET timeout_until=statement_timestamp() WHERE server_id='s_1'")
                .update();
        mvc.perform(body(post(CHAT), TEXT.replace("test-a", "test-b")).session(member))
                .andExpect(status().isCreated());
        // 만료된 행이 남아 있어도 목록처럼 타임아웃이 없는 것으로 보고 다시 적용한다.
        send(
                put(TIMEOUT),
                409,
                ",\"duration_seconds\":600,\"expected_timeout_until\":\"2027-01-02T07:00:00Z\"");
        send(put(TIMEOUT), 204, ",\"duration_seconds\":600");
    }

    @Test
    @DisplayName("창을 연 뒤 타임아웃이 새로 걸리거나 바뀌면 이전 창의 해제와 재설정을 409로 거절한다")
    void staleTimeout() throws Exception {
        send(put(TIMEOUT), 204, ",\"duration_seconds\":604800");
        String first = shownTimeout();
        // 타임아웃이 없을 때 연 창에서 더 짧은 기간을 적용한다.
        send(put(TIMEOUT), 409, ",\"duration_seconds\":600");
        assertThat(shownTimeout()).isEqualTo(first);

        String seen = ",\"expected_timeout_until\":\"" + first + "\"";
        send(put(TIMEOUT), 204, ",\"duration_seconds\":604800" + seen);
        String second = shownTimeout();
        assertThat(second).isNotEqualTo(first);
        send(delete(TIMEOUT), 409, seen);
        send(put(TIMEOUT), 409, ",\"duration_seconds\":600" + seen);
        assertThat(shownTimeout()).isEqualTo(second);
        assertThat(actions()).isEqualTo(2);

        send(delete(TIMEOUT), 204, ",\"expected_timeout_until\":\"" + second + "\"");
        assertThat(shownTimeout()).isNull();
    }

    @Test
    @DisplayName("성공한 해제 요청을 다시 받아도 그 뒤에 새로 걸린 타임아웃은 유지한다")
    void replayClearTimeout() throws Exception {
        send(put(TIMEOUT), 204, ",\"duration_seconds\":600");
        String clear = example("clear-timeout").replace("2027-01-02T07:00:00Z", shownTimeout());
        var owner = login("u_1");
        mvc.perform(body(delete(TIMEOUT), clear).session(owner)).andExpect(status().isNoContent());
        send(put(TIMEOUT), 204, ",\"duration_seconds\":604800");
        String renewed = shownTimeout();
        mvc.perform(body(delete(TIMEOUT), clear).session(owner)).andExpect(status().isNoContent());
        assertThat(shownTimeout()).isEqualTo(renewed);
    }

    @Test
    @DisplayName("창을 연 뒤 해제되고 다시 차단되면 이전 창의 차단 해제를 409로 거절한다")
    void staleUnban() throws Exception {
        send(put(BAN + "/u_2"), 204, ",\"reason\":\"첫 차단\"");
        String reason = ",\"reason\":\"재검토\",\"expected_banned_at\":\"";
        String first = shownBan();
        send(delete(BAN + "/u_2"), 204, reason + first + "\"");
        send(put(BAN + "/u_2"), 204, ",\"reason\":\"다시 차단\"");
        String second = shownBan();
        assertThat(second).isNotEqualTo(first);
        send(delete(BAN + "/u_2"), 409, reason + first + "\"");
        assertThat(shownBan()).isEqualTo(second);
        assertThat(actions()).isEqualTo(3);
        send(delete(BAN + "/u_2"), 204, reason + second + "\"");
        mvc.perform(get(MEMBERS).session(login("u_2"))).andExpect(status().isOk());
    }

    @Test
    @DisplayName("확인한 제재 시각이 빠지거나 형식이 틀리거나 다른 조치에 붙으면 422로 거절한다")
    void invalidExpectedTime() throws Exception {
        String until = ",\"expected_timeout_until\":\"2027-01-02T07:00:00Z\"";
        String banned = ",\"expected_banned_at\":\"2027-01-02T06:00:00Z\"";
        String reason = ",\"reason\":\"재검토\"";
        send(delete(TIMEOUT), 422, "");
        send(delete(TIMEOUT), 422, until + banned);
        send(delete(BAN + "/u_2"), 422, reason);
        send(delete(BAN + "/u_2"), 422, reason + until + banned);
        send(put(BAN + "/u_2"), 422, reason + banned);
        send(delete(MEMBERS + "/u_2"), 422, until);
        for (String invalid : List.of("null", "\"\"", "\"어제\"", "1767337200"))
            send(
                    put(TIMEOUT),
                    422,
                    ",\"duration_seconds\":600,\"expected_timeout_until\":" + invalid);
        assertThat(actions()).isZero();
    }

    @Test
    @DisplayName("차단 중에는 원래 역할을 유지하되 조회·가입·탈퇴를 막고 해제 시에만 역할을 다시 적용한다")
    void ban() throws Exception {
        var owner = login("u_1");
        mvc.perform(put(ADMIN).session(owner)).andExpect(status().isNoContent());
        apply(put(TIMEOUT), "timeout");
        apply(put(BAN + "/u_2"), "ban");
        blocked(get(MEMBERS));
        blocked(get(BAN));
        blocked(get(CHAT));
        blocked(body(post(CHAT), TEXT));
        blocked(body(patch(SETTINGS), "{\"server_id\":\"s_1\",\"mode\":\"MUTE\"}"));
        blocked(body(delete(MEMBERS + "/me"), example("leave")));
        voiceForbidden(sessions);
        mvc.perform(get(SETTINGS).session(login("u_2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.targets[?(@.server_id=='s_1')]").isEmpty());
        mvc.perform(get("/api/v1/servers").session(login("u_2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$..server_id").value(org.hamcrest.Matchers.contains("s_2")));
        mvc.perform(post(JOIN).session(login("u_2")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("SERVER_BANNED"));
        mvc.perform(delete(ADMIN).session(owner)).andExpect(status().isNotFound());
        mvc.perform(get(BAN).session(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].user_id").value("u_2"))
                .andExpect(jsonPath("$.items[0].can_unban").value(true))
                .andExpect(jsonPath("$.items[0].reason").doesNotExist());
        assertThat(
                        db.sql(
                                        "SELECT reason FROM server_moderation_actions WHERE server_id='s_1' AND action='ban'")
                                .query(String.class)
                                .single())
                .isEqualTo(json.readTree(example("ban")).get("reason").asString());
        apply(delete(BAN + "/u_2"), "unban");
        apply(put(BAN + "/u_2"), "ban");
        assertThat(actions()).isEqualTo(3);
        mvc.perform(get(MEMBERS).session(login("u_2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.members[1].role").value("admin"))
                .andExpect(jsonPath("$.members[1].timeout_until").isEmpty());
        mvc.perform(get(BAN).session(owner)).andExpect(jsonPath("$.items").isEmpty());
    }

    private <S extends Session> void voiceForbidden(SessionRepository<S> store) throws Exception {
        var stored = store.createSession();
        var session = new MockHttpSession(null, stored.getId());
        String key = HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY;
        Object context = login("u_2").getAttribute(key);
        session.setAttribute(key, context);
        stored.setAttribute(key, context);
        store.save(stored);
        try {
            var payload = Files.readString(Path.of("../contracts/server/voice-join.request.json"));
            mvc.perform(body(post("/api/v1/channels/v_1/join"), payload).session(session))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        } finally {
            store.deleteById(stored.getId());
        }
    }

    @Test
    @DisplayName("강퇴·탈퇴 후 재가입하면 역할만 초기화하고 타임아웃과 기존 요청의 중복 방지는 유지한다")
    void leaveAndKick() throws Exception {
        apply(put(TIMEOUT), "timeout");
        var until =
                db.sql(
                                "SELECT timeout_until FROM server_moderation WHERE server_id='s_1' AND user_id='u_2'")
                        .query(java.sql.Timestamp.class)
                        .single();
        for (boolean kick : List.of(true, false)) {
            mvc.perform(put(ADMIN).session(login("u_1"))).andExpect(status().isNoContent());
            var actor = login(kick ? "u_1" : "u_2");
            String path = MEMBERS + (kick ? "/u_2" : "/me");
            String payload = example(kick ? "kick" : "leave");
            mvc.perform(body(delete(path), payload).session(actor))
                    .andExpect(status().isNoContent());
            blocked(get(MEMBERS));
            mvc.perform(post(JOIN).session(login("u_2"))).andExpect(status().isCreated());
            mvc.perform(body(delete(path), payload).session(actor))
                    .andExpect(status().isNoContent());
            mvc.perform(get(MEMBERS).session(login("u_2")))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.members[1].role").value("member"))
                    .andExpect(
                            jsonPath("$.members[1].timeout_until")
                                    .value(until.toInstant().toString()));
            blocked(body(post(CHAT), TEXT));
        }
        assertThat(actions()).isEqualTo(3);
    }

    private MockHttpServletRequestBuilder publicJoin(String server, String member) {
        return body(
                        post("/api/v1/servers/" + server + "/join"),
                        "{\"expected_user_id\":\"%s\"}".formatted(member))
                .session(login(member));
    }

    private void counts(int size, String... langs) throws Exception {
        mvc.perform(get("/api/v1/discover/servers").session(login("u_2")).param("q", "연습 서버"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].server_id").value("s_1"))
                .andExpect(jsonPath("$.items[0].member_count").value(size))
                .andExpect(
                        jsonPath("$.items[0].langs").value(org.hamcrest.Matchers.contains(langs)));
        mvc.perform(get("/api/v1/server-invites/test_moderation"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.member_count").value(size));
    }

    @Test
    @DisplayName("차단 중에는 공개 카드만 남고 회원 수·언어에서 제외하며 양쪽 가입을 거절하고 해제 후 기존 역할을 복원한다")
    void publicAndInviteBan() throws Exception {
        db.sql("UPDATE servers SET visibility='public' WHERE server_id='s_1'").update();
        db.sql(
                        "UPDATE users SET speak_lang=CASE WHEN user_id='u_2' THEN 'en' ELSE 'ko' END WHERE user_id IN ('u_1','u_2','u_3')")
                .update();
        mvc.perform(put(ADMIN).session(login("u_1"))).andExpect(status().isNoContent());
        counts(3, "ko", "en");
        apply(put(BAN + "/u_2"), "ban");
        counts(2, "ko");
        mvc.perform(get(MEMBERS).session(login("u_1")))
                .andExpect(
                        jsonPath("$.members[*].user_id")
                                .value(org.hamcrest.Matchers.contains("u_1", "u_3")));
        for (var request : List.of(publicJoin("s_1", "u_2"), post(JOIN).session(login("u_2")))) {
            mvc.perform(request)
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("SERVER_BANNED"));
        }
        mvc.perform(publicJoin("s_1", "u_1").session(login("u_2")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(post("/api/v1/server-invites/absent/join").session(login("u_2")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("INVITE_NOT_FOUND"));
        db.sql("UPDATE servers SET visibility='private' WHERE server_id='s_1'").update();
        for (String server : List.of("s_1", "absent")) {
            mvc.perform(publicJoin(server, "u_2"))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        }
        db.sql("UPDATE servers SET visibility='public' WHERE server_id='s_1'").update();
        apply(delete(BAN + "/u_2"), "unban");
        counts(3, "ko", "en");
        mvc.perform(publicJoin("s_1", "u_2")).andExpect(status().isOk());
        mvc.perform(post(JOIN).session(login("u_2"))).andExpect(status().isOk());
        mvc.perform(get(MEMBERS).session(login("u_2")))
                .andExpect(jsonPath("$.members[1].role").value("admin"));
    }

    @Test
    @DisplayName("규칙이 있는 서버도 차단을 먼저 거절하고, 차단 중에는 서버 안의 규칙을 보거나 읽음으로 바꿀 수 없다")
    void banBeforeRules() throws Exception {
        db.sql(
                        "UPDATE servers SET visibility='public', rules='서로 존중하기', rules_version=1 WHERE server_id='s_1'")
                .update();
        apply(put(BAN + "/u_2"), "ban");
        String agreed = "{\"expected_user_id\":\"u_2\",\"rules_version\":1}";
        for (var request :
                List.of(
                        publicJoin("s_1", "u_2"),
                        body(post("/api/v1/servers/s_1/join"), agreed).session(login("u_2")),
                        post(JOIN).session(login("u_2")),
                        body(post(JOIN), agreed).session(login("u_2")))) {
            mvc.perform(request)
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("SERVER_BANNED"));
        }
        blocked(get("/api/v1/servers/s_1"));
        blocked(body(patch("/api/v1/servers/s_1/onboarding"), "{\"rules\":null}"));
        blocked(body(put("/api/v1/servers/s_1/rules/seen"), "{\"rules_version\":1}"));
        assertThat(
                        db.sql(
                                        "SELECT seen_rules_version FROM server_members WHERE server_id='s_1' AND user_id='u_2'")
                                .query(Integer.class)
                                .single())
                .isZero();
        apply(delete(BAN + "/u_2"), "unban");
        mvc.perform(publicJoin("s_1", "u_2")).andExpect(status().isOk());
    }

    @Test
    @DisplayName("공개 서버 강퇴 후 바로 재가입하면 기본 멤버가 되고 기존 타임아웃 종료 시각은 바뀌지 않는다")
    void publicRejoinAfterKick() throws Exception {
        db.sql("UPDATE servers SET visibility='public' WHERE server_id='s_1'").update();
        mvc.perform(put(ADMIN).session(login("u_1"))).andExpect(status().isNoContent());
        apply(put(TIMEOUT), "timeout");
        var until =
                db.sql(
                                "SELECT timeout_until FROM server_moderation WHERE server_id='s_1' AND user_id='u_2'")
                        .query(java.sql.Timestamp.class)
                        .single()
                        .toInstant()
                        .toString();
        apply(delete(MEMBERS + "/u_2"), "kick");
        mvc.perform(publicJoin("s_1", "u_2")).andExpect(status().isCreated());
        mvc.perform(publicJoin("s_1", "u_2")).andExpect(status().isOk());
        mvc.perform(get(MEMBERS).session(login("u_2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.members[1].role").value("member"))
                .andExpect(jsonPath("$.members[1].timeout_until").value(until));
        blocked(body(post(CHAT), TEXT));
    }

    @Test
    @DisplayName("세션 불일치·권한 누락·소유자 탈퇴·잘못된 기간과 사유는 이력을 남기지 않는다")
    void invalid() throws Exception {
        var owner = login("u_1");
        mvc.perform(body(put(TIMEOUT), example("timeout")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("LOGIN_REQUIRED"));
        blocked(body(put(TIMEOUT), example("timeout")));
        blocked(body(put(BAN + "/u_3"), example("ban").replace("u_1", "u_2")));
        mvc.perform(
                        body(delete(MEMBERS + "/me"), example("leave").replace("u_2", "u_1"))
                                .session(owner))
                .andExpect(status().isForbidden());
        for (String invalid : List.of("60", "600.5", "\"600\"", "null")) {
            mvc.perform(
                            body(put(TIMEOUT), example("timeout").replace("600", invalid))
                                    .session(owner))
                    .andExpect(status().is(422))
                    .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        }
        for (String invalid : List.of("", "   ", "가".repeat(501))) {
            mvc.perform(
                            body(put(BAN + "/u_2"), example("ban").replace("반복된 채널 규칙 위반", invalid))
                                    .session(owner))
                    .andExpect(status().is(422))
                    .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        }
        mvc.perform(body(delete(BAN + "/u_2"), example("unban")).session(owner))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("MODERATION_CONFLICT"));
        assertThat(actions()).isZero();
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName("동일한 요청 두 개가 동시에 도착해도 차단 한 건만 기록한다")
    void duplicateBan() throws Exception {
        raceSetup();
        try (var pool = Executors.newFixedThreadPool(2)) {
            var start = new CyclicBarrier(2);
            String payload = example("ban").replace("u_1", "race_owner");
            Callable<Integer> send =
                    () -> {
                        start.await(5, TimeUnit.SECONDS);
                        return mvc.perform(
                                        body(
                                                        put(
                                                                "/api/v1/servers/race_mod/bans/race_member"),
                                                        payload)
                                                .session(login("race_owner")))
                                .andReturn()
                                .getResponse()
                                .getStatus();
                    };
            var first = pool.submit(send);
            var second = pool.submit(send);
            assertThat(first.get(15, TimeUnit.SECONDS)).isEqualTo(204);
            assertThat(second.get(15, TimeUnit.SECONDS)).isEqualTo(204);
            assertThat(
                            db.sql(
                                            "SELECT count(*) FROM server_moderation_actions WHERE server_id='race_mod'")
                                    .query(Integer.class)
                                    .single())
                    .isOne();
            assertThat(
                            db.sql(
                                            "SELECT count(*) FROM server_moderation WHERE server_id='race_mod' AND banned_at IS NOT NULL")
                                    .query(Integer.class)
                                    .single())
                    .isOne();
        } finally {
            raceCleanup();
        }
    }

    private void raceSetup() {
        // 두 HTTP 요청 모두 커밋된 별도 서버를 읽어야 한다.
        tx.executeWithoutResult(status -> {
            db.sql(
                            "INSERT INTO users(user_id,nickname,tag) VALUES ('race_owner','조치자','7411'),('race_member','대상자','7412')")
                    .update();
            db.sql(
                            "INSERT INTO servers(server_id,name,owner_user_id) VALUES ('race_mod','동시 처리 시험','race_owner')")
                    .update();
            db.sql(
                            "INSERT INTO server_members(server_id,user_id) VALUES ('race_mod','race_owner'),('race_mod','race_member')")
                    .update();
        });
    }

    private void raceCleanup() {
        tx.executeWithoutResult(status -> {
            db.sql("DELETE FROM server_members WHERE server_id='race_mod'").update();
            db.sql("DELETE FROM servers WHERE server_id='race_mod'").update();
            db.sql("DELETE FROM users WHERE user_id IN ('race_owner','race_member')").update();
        });
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName("차단이 먼저 서버를 잠그면 대기하던 공개 가입은 커밋 후 차단 상태를 다시 확인한다")
    void publicJoinWaitsForBan(@Autowired ServerModerationService service) throws Exception {
        joinWaitsForBan(service, sessions, false);
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName("차단 대기 중 음성 채널 입장도 차단 커밋 후 거절한다")
    void voiceJoinWaitsForBan(@Autowired ServerModerationService service) throws Exception {
        joinWaitsForBan(service, sessions, true);
    }

    private <S extends Session> void joinWaitsForBan(
            ServerModerationService service, SessionRepository<S> store, boolean voice)
            throws Exception {
        raceSetup();
        var stored = store.createSession();
        try (var pool = Executors.newSingleThreadExecutor()) {
            db.sql("UPDATE servers SET visibility='public' WHERE server_id='race_mod'").update();
            MockHttpServletRequestBuilder request;
            if (voice) {
                db.sql(
                                "INSERT INTO channels(channel_id, server_id, name, type) VALUES ('v_race', 'race_mod', '음성', 'voice')")
                        .update();
                String key = HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY;
                var context = login("race_member").getAttribute(key);
                stored.setAttribute(key, context);
                store.save(stored);
                var session = new MockHttpSession(null, stored.getId());
                session.setAttribute(key, context);
                request =
                        body(
                                        post("/api/v1/channels/v_race/join"),
                                        Files.readString(
                                                Path.of(
                                                        "../contracts/server/voice-join.request.json")))
                                .session(session);
            } else {
                request = publicJoin("race_mod", "race_member");
            }
            var ban =
                    json.readValue(
                            example("ban").replace("u_1", "race_owner"), ModerationRequest.class);
            var joining =
                    tx.execute(status -> {
                        service.apply(
                                "race_owner",
                                "race_mod",
                                "race_member",
                                ModerationRequest.Action.BAN,
                                ban);
                        var pending = pool.submit(() -> mvc.perform(request));
                        var deadline = Instant.now().plusSeconds(10);
                        while (!db.sql(
                                        "SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid)))")
                                .query(Boolean.class)
                                .single()) {
                            assertThat(Instant.now()).isBefore(deadline);
                            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(20));
                        }
                        return pending;
                    });
            joining.get(10, TimeUnit.SECONDS)
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value(voice ? "FORBIDDEN" : "SERVER_BANNED"));
        } finally {
            if (voice) {
                store.deleteById(stored.getId());
                db.sql("DELETE FROM channels WHERE channel_id='v_race'").update();
            }
            raceCleanup();
        }
    }

    @Test
    @DisplayName("제재 위임자도 동급·상위·관리자에게 조치할 수 없고 차단 목록의 해제 권한도 같은 기준이다")
    void delegatedHttpRank() throws Exception {
        db.sql(
                        """
                        INSERT INTO server_custom_roles(server_id,role_id,name,color,position)
                        VALUES ('s_1','high','상위','#112233',1), ('s_1','mod','중간','#334455',2)
                        """)
                .update();
        db.sql(
                        "INSERT INTO server_custom_role_assignments VALUES ('s_1','u_2','mod'),('s_1','u_3','mod')")
                .update();
        db.sql("INSERT INTO server_role_delegations VALUES ('s_1','mod','moderate_members')")
                .update();
        String target = BAN + "/u_3";
        String request = example("ban").replace("u_1", "u_2");
        blocked(body(put(target), request));
        db.sql(
                        "UPDATE server_custom_role_assignments SET role_id='high' WHERE server_id='s_1' AND user_id='u_3'")
                .update();
        blocked(body(put(target), request));
        db.sql("DELETE FROM server_custom_role_assignments WHERE server_id='s_1' AND user_id='u_3'")
                .update();
        db.sql("INSERT INTO server_member_roles VALUES ('s_1','u_3','admin')").update();
        blocked(body(put(target), request));
        assertThat(actions()).isZero();
        apply(put(target), "ban");
        mvc.perform(get(BAN).session(login("u_2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].user_id").value("u_3"))
                .andExpect(jsonPath("$.items[0].can_unban").value(false));
        blocked(body(delete(target), example("unban").replace("u_1", "u_2")));
        assertThat(actions()).isOne();
    }

    @Test
    @DisplayName("차단된 회원의 서버·메시지 신고는 404로 거절하고 해제 후 같은 대상 신고를 허용한다")
    void bannedReportAccess() throws Exception {
        db.sql(
                        """
                        INSERT INTO messages(message_id,channel_id,channel_seq,author_id,client_message_id,body,lang)
                        VALUES ('m_1','c_1',1,'u_3','sample','신고 시험','ko')
                        """)
                .update();
        apply(put(BAN + "/u_2"), "ban");
        for (boolean banned : List.of(true, false)) {
            if (!banned) apply(delete(BAN + "/u_2"), "unban");
            for (String type : List.of("server", "message")) {
                String report =
                        Files.readString(Path.of("../contracts/report/" + type + ".request.json"))
                                .replace("u_1", "u_2");
                var response =
                        mvc.perform(body(post("/api/v1/reports"), report).session(login("u_2")));
                if (banned)
                    response.andExpect(status().isNotFound())
                            .andExpect(jsonPath("$.code").value("NOT_FOUND"));
                else response.andExpect(status().isCreated());
            }
            assertThat(
                            db.sql("SELECT count(*) FROM reports WHERE reporter_id='u_2'")
                                    .query(Integer.class)
                                    .single())
                    .isEqualTo(banned ? 0 : 2);
        }
    }
}
