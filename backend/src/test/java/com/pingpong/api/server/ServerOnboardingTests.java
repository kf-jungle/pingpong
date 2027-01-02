package com.pingpong.api.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 민수(o_1)의 공개 서버 os_1에 관리자 Emma(o_2)와 멤버 지우(o_3)가 있다. 하루(o_4)와 유나(o_5)는 밖에 있다. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class ServerOnboardingTests {
    private static final String SERVER = "/api/v1/servers/os_1";
    private static final String INVITE = "/api/v1/server-invites/rules-link";

    @Autowired JdbcClient db;
    @Autowired ObjectMapper json;
    @Autowired TransactionTemplate transaction;
    private MockMvc mvc;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired FilterChainProxy security) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        // 서버와 소유자 멤버십은 서로를 가리켜 한 트랜잭션에서 저장해야 한다.
        transaction.executeWithoutResult(status -> insertServer());
    }

    private void insertServer() {
        db.sql(
                        """
                        INSERT INTO users (user_id, nickname, tag)
                        VALUES ('o_1', '민수', '9301'), ('o_2', 'Emma', '9302'),
                               ('o_3', '지우', '9303'), ('o_4', '하루', '9304'), ('o_5', '유나', '9305')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO servers (server_id, name, owner_user_id, visibility)
                        VALUES ('os_1', '새벽 스쿼드', 'o_1', 'public')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO server_members (server_id, user_id)
                        VALUES ('os_1', 'o_1'), ('os_1', 'o_2'), ('os_1', 'o_3')
                        """)
                .update();
        db.sql("INSERT INTO server_member_roles VALUES ('os_1', 'o_2', 'admin')").update();
        db.sql(
                        """
                        INSERT INTO server_invites (code, server_id, created_by)
                        VALUES ('rules-link', 'os_1', 'o_1')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO servers (server_id, name, owner_user_id)
                        VALUES ('os_2', '다른 서버', 'o_5')
                        """)
                .update();
        db.sql("INSERT INTO server_members (server_id, user_id) VALUES ('os_2', 'o_5')").update();
        db.sql(
                        """
                        INSERT INTO channels (channel_id, server_id, name, type)
                        VALUES ('c_1', 'os_1', '일반', 'text'), ('c_2', 'os_1', '공지', 'announcement'),
                               ('c_3', 'os_1', '음성 1', 'voice'), ('c_4', 'os_2', '일반', 'text')
                        """)
                .update();
    }

    private static MockHttpSession login(String id) {
        var session = new MockHttpSession();
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        id, null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
        return session;
    }

    private ResultActions send(
            String user, MockHttpServletRequestBuilder request, @Nullable String body)
            throws Exception {
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(request.session(login(user)));
    }

    private ResultActions save(String user, String body) throws Exception {
        return send(user, patch(SERVER + "/onboarding"), body);
    }

    private void rules(@Nullable String rules) throws Exception {
        var body = json.createObjectNode().put("rules", rules);
        save("o_1", body.toString()).andExpect(status().isOk());
    }

    private ResultActions seen(String user, int version) throws Exception {
        return send(user, put(SERVER + "/rules/seen"), version(version));
    }

    private static String version(int version) {
        return "{\"rules_version\":" + version + "}";
    }

    /** 화면을 연 회원과 그 회원이 동의한 규칙의 번호를 보낸다. */
    private ResultActions join(String user, String path, @Nullable Integer rulesVersion)
            throws Exception {
        var body = json.createObjectNode().put("expected_user_id", user);
        if (rulesVersion != null) body.put("rules_version", rulesVersion);
        return send(user, post(path), body.toString());
    }

    private JsonNode onboarding(String user) throws Exception {
        return read(send(user, get(SERVER), null).andExpect(status().isOk())).get("onboarding");
    }

    private boolean unread(String user) throws Exception {
        return onboarding(user).get("rules_unread").asBoolean();
    }

    private Map<String, Object> membership(String user) {
        return db.sql("SELECT * FROM server_members WHERE server_id = 'os_1' AND user_id = ?")
                .param(user)
                .query()
                .singleRow();
    }

    private long members() {
        return db.sql("SELECT count(*) FROM server_members WHERE server_id = 'os_1'")
                .query(Long.class)
                .single();
    }

    private JsonNode read(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsByteArray());
    }

    private static String contract(String name) throws Exception {
        return Files.readString(Path.of("../contracts/server/" + name + ".json"));
    }

    @Test
    @DisplayName("규칙을 저장하면 번호가 오르고, 같은 글을 다시 저장하거나 지우면 그대로다")
    void savesRules() throws Exception {
        assertThat(onboarding("o_1").get("rules").isNull()).isTrue();
        assertThat(onboarding("o_1").get("rules_version").asInt()).isZero();

        rules("처음 규칙");
        var saved = save("o_1", contract("onboarding.request")).andExpect(status().isOk());
        assertThat(read(saved)).isEqualTo(json.readTree(contract("onboarding.response")));
        assertThat(onboarding("o_1")).isEqualTo(json.readTree(contract("onboarding.response")));

        var text = onboarding("o_1").get("rules").asString();
        rules("  " + text + "\n");
        assertThat(onboarding("o_1").get("rules").asString()).isEqualTo(text);
        assertThat(onboarding("o_1").get("rules_version").asInt()).isEqualTo(2);

        rules(" \n ");
        assertThat(onboarding("o_1").get("rules").isNull()).isTrue();
        assertThat(onboarding("o_1").get("rules_version").asInt()).isEqualTo(2);
        // 지웠다가 같은 글을 다시 써도 새 규칙으로 센다.
        rules(text);
        assertThat(onboarding("o_1").get("rules_version").asInt()).isEqualTo(3);
    }

    @Test
    @DisplayName("관리자도 고치고, 일반 멤버와 서버 밖의 사람은 고치지 못하며 멤버는 읽기만 한다")
    void onlyManagersEdit() throws Exception {
        save("o_2", contract("onboarding.request")).andExpect(status().isOk());
        for (var user : List.of("o_3", "o_4")) {
            save(user, "{\"rules\":null}")
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        }
        send("o_1", patch("/api/v1/servers/s_absent/onboarding"), "{\"rules\":null}")
                .andExpect(status().isForbidden());
        assertThat(onboarding("o_2").get("can_edit").asBoolean()).isTrue();
        assertThat(onboarding("o_3").get("can_edit").asBoolean()).isFalse();
        assertThat(onboarding("o_3").get("rules").asString()).startsWith("팀원을");
    }

    @ParameterizedTest
    @DisplayName("빈 요청과 모르는 값, 저장할 수 없는 글은 거절하고 쓰던 규칙을 남긴다")
    @ValueSource(
            strings = {
                "{}",
                "[]",
                "{\"rules\":\"a\\u0000b\"}",
                "{\"rules\":[]}",
                "{\"rules\":\"새 규칙\",\"rules_version\":9}",
                "{\"welcome_channel_id\":1}",
                "long"
            })
    void rejectsInvalidRules(String body) throws Exception {
        rules("쓰던 규칙");
        save("o_1", body.equals("long") ? "{\"rules\":\"" + "가".repeat(1001) + "\"}" : body)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        assertThat(onboarding("o_1").get("rules").asString()).isEqualTo("쓰던 규칙");
    }

    @ParameterizedTest
    @DisplayName("규칙이 있으면 지금 규칙에 동의한 사람만 들어오고 동의한 번호와 시각을 남긴다")
    @ValueSource(strings = {SERVER + "/join", INVITE + "/join"})
    void joinsAfterAgreeing(String path) throws Exception {
        rules("처음 규칙");
        rules("바뀐 규칙");
        // 동의하지 않았거나 읽는 사이 규칙이 바뀌었다.
        for (var version : Arrays.asList(null, 1, 3)) {
            join("o_4", path, version)
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("SERVER_RULES_NOT_AGREED"));
        }
        assertThat(members()).isEqualTo(3);

        join("o_4", path, 2).andExpect(status().isCreated());
        assertThat(membership("o_4")).containsEntry("agreed_rules_version", 2);
        assertThat(membership("o_4").get("agreed_rules_at")).isNotNull();
        assertThat(unread("o_4")).isFalse();
        // 이미 들어온 멤버에게는 규칙이 바뀌어도 다시 묻지 않는다.
        rules("또 바뀐 규칙");
        join("o_4", path, null).andExpect(status().isOk());
        assertThat(membership("o_4")).containsEntry("agreed_rules_version", 2);
    }

    @ParameterizedTest
    @DisplayName("규칙을 읽은 회원과 로그인한 회원이 다르거나 누구인지 빠지면 동의로 남기지 않고 거절한다")
    @ValueSource(strings = {SERVER + "/join", INVITE + "/join"})
    void rejectsChangedAccount(String path) throws Exception {
        rules("처음 규칙");
        rules("바뀐 규칙");
        // 예시의 회원은 u_5다. 그 회원이 읽고 동의한 뒤 다른 탭에서 계정이 바뀌었다.
        send("o_4", post(path), contract("join.request"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        for (var body : List.of("{}", version(2), "{\"expected_user_id\":null}")) {
            send("o_4", post(path), body).andExpect(status().isUnprocessableContent());
        }
        assertThat(members()).isEqualTo(3);
    }

    @ParameterizedTest
    @DisplayName("규칙이 없거나 지운 서버에는 묻지 않고 들어오며 동의한 기록도 남기지 않는다")
    @ValueSource(strings = {SERVER + "/join", INVITE + "/join"})
    void joinsWithoutRules(String path) throws Exception {
        join("o_4", path, null).andExpect(status().isCreated());
        rules("잠깐 쓴 규칙");
        rules(null);
        // 화면을 연 뒤 규칙을 지웠어도 들어온다.
        join("o_5", path, 1).andExpect(status().isCreated());
        for (var user : List.of("o_4", "o_5")) {
            assertThat(membership(user).get("agreed_rules_version")).isNull();
            assertThat(membership(user).get("agreed_rules_at")).isNull();
        }
    }

    @Test
    @DisplayName("환영 채널과 문구는 보낸 값만 바꾸고, 고칠 수 있는 사람에게만 보여 준다")
    void savesWelcome() throws Exception {
        save("o_2", contract("onboarding.request")).andExpect(status().isOk());
        save("o_1", "{\"welcome_text\":\" \"}").andExpect(status().isOk());
        var saved = onboarding("o_1");
        assertThat(saved.get("welcome_text").isNull()).isTrue();
        assertThat(saved.get("welcome_channel_id").asString()).isEqualTo("c_1");
        // 환영 글만 고치면 규칙은 그대로이고, 아직 읽지 않은 규칙도 읽은 것이 되지 않는다.
        assertThat(saved.get("rules_version").asInt()).isEqualTo(1);
        assertThat(saved.get("rules_unread").asBoolean()).isTrue();
        assertThat(onboarding("o_3").get("welcome_channel_id").isNull()).isTrue();

        db.sql("DELETE FROM channels WHERE channel_id = 'c_1'").update();
        assertThat(onboarding("o_1").get("welcome_channel_id").isNull()).isTrue();
    }

    @ParameterizedTest
    @DisplayName("공지·음성 채널과 다른 서버의 채널, 없는 채널은 고를 수 없고 함께 보낸 값도 저장하지 않는다")
    @ValueSource(strings = {"c_2", "c_3", "c_4", "c_absent"})
    void rejectsOtherChannels(String channel) throws Exception {
        save("o_1", "{\"rules\":\"새 규칙\",\"welcome_channel_id\":\"" + channel + "\"}")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        assertThat(onboarding("o_1").get("rules").isNull()).isTrue();
    }

    @ParameterizedTest
    @DisplayName("처음 들어올 때만 환영 글을 남기고, 채널을 고르지 않았거나 가입을 거절하면 남기지 않는다")
    @ValueSource(strings = {SERVER + "/join", INVITE + "/join"})
    void welcomes(String path) throws Exception {
        save("o_1", "{\"welcome_text\":\"어서 오세요\"}").andExpect(status().isOk());
        join("o_4", path, null).andExpect(status().isCreated());
        assertThat(welcomed()).isEmpty();

        save("o_1", contract("onboarding.request")).andExpect(status().isOk());
        join("o_5", path, null).andExpect(status().isConflict());
        assertThat(welcomed()).isEmpty();
        join("o_5", path, 1).andExpect(status().isCreated());
        join("o_5", path, 1).andExpect(status().isOk());
        assertThat(welcomed()).containsExactly("c_1 o_5 MEMBER_JOINED 편하게 인사하고 파티를 찾아 보세요!");
    }

    private List<String> welcomed() {
        return db.sql(
                        """
                        SELECT concat_ws(' ', channel_id, author_id, message_type, body) FROM messages
                        WHERE channel_id IN ('c_1', 'c_2', 'c_3', 'c_4')
                        """)
                .query(String.class)
                .list();
    }

    @ParameterizedTest
    @DisplayName("멤버 정보가 남은 채 명단에서 빠진 사람은 규칙에 동의해도 다시 들어오지 못하고 인원에서도 빠진다")
    @ValueSource(strings = {SERVER + "/join", INVITE + "/join"})
    void rejectsBanned(String path) throws Exception {
        save("o_1", contract("onboarding.request")).andExpect(status().isOk());
        join("o_3", path, null).andExpect(status().isOk());
        // 차단을 저장하는 곳(PP-120)이 생기기 전이라 뷰를 바꿔 흉내 낸다. 시험이 끝나면 되돌아간다.
        var view =
                db.sql("SELECT rtrim(pg_get_viewdef('server_member_access'), ';')")
                        .query(String.class)
                        .single();
        db.sql(
                        "CREATE OR REPLACE VIEW server_member_access AS SELECT * FROM ("
                                + view
                                + ") v WHERE user_id <> 'o_3'")
                .update();

        for (var version : Arrays.asList(null, 1)) {
            join("o_3", path, version)
                    .andExpect(status().isForbidden())
                    .andExpect(content().json(contract("../error.server_banned")));
        }
        assertThat(welcomed()).isEmpty();
        assertThat(read(send("o_3", get("/api/v1/servers"), null)).get("items")).isEmpty();
        send("o_3", get(INVITE), null).andExpect(jsonPath("$.member_count").value(2));
        send("o_3", get("/api/v1/discover/servers"), null)
                .andExpect(jsonPath("$.items[0].member_count").value(2));
    }

    @Test
    @DisplayName("관리자에서 내려오는 중에 온 저장은 기다렸다가 거절된다")
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void waitsForRoleChange() throws Exception {
        try (var pool = Executors.newSingleThreadExecutor()) {
            var sent =
                    transaction.execute(status -> {
                        // 역할 회수와 같은 순서로 서버를 잠그고, 저장 요청이 멈춘 것을 본 뒤 끝낸다.
                        db.sql("SELECT 1 FROM servers WHERE server_id = 'os_1' FOR UPDATE")
                                .query(Integer.class)
                                .single();
                        db.sql("DELETE FROM server_member_roles WHERE server_id = 'os_1'").update();
                        var saving = pool.submit(() -> save("o_2", "{\"rules\":\"늦은 규칙\"}"));
                        waitForBlocked();
                        return saving;
                    });
            sent.get(20, TimeUnit.SECONDS).andExpect(status().isForbidden());
            assertThat(onboarding("o_1").get("rules").isNull()).isTrue();
        } finally {
            // 이 시험만 실제로 저장하므로 직접 지운다.
            transaction.executeWithoutResult(status -> deleteServers());
        }
    }

    private void waitForBlocked() {
        var deadline = Instant.now().plusSeconds(10);
        while (db.sql("SELECT count(*) FROM pg_locks WHERE NOT granted")
                        .query(Integer.class)
                        .single()
                == 0) {
            assertThat(Instant.now()).isBefore(deadline);
            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(20));
        }
    }

    private void deleteServers() {
        for (var table :
                List.of(
                        "channels",
                        "server_invites",
                        "server_member_roles",
                        "server_members",
                        "servers")) {
            db.sql("DELETE FROM " + table + " WHERE server_id IN ('os_1', 'os_2')").update();
        }
        db.sql("DELETE FROM users WHERE user_id IN ('o_1', 'o_2', 'o_3', 'o_4', 'o_5')").update();
    }

    @Test
    @DisplayName("규칙이 바뀌면 고친 사람을 뺀 멤버에게 표시하고, 지금 규칙을 읽은 사람만 지운다")
    void marksUnreadRules() throws Exception {
        assertThat(unread("o_3")).isFalse();
        rules("처음 규칙");
        assertThat(unread("o_1")).isFalse();
        assertThat(unread("o_2")).isTrue();
        assertThat(unread("o_3")).isTrue();

        seen("o_3", 1).andExpect(status().isNoContent());
        assertThat(unread("o_3")).isFalse();
        assertThat(unread("o_2")).isTrue();

        rules("바뀐 규칙");
        // 예전 규칙을 보던 화면이 늦게 보낸 요청은 새 규칙을 읽은 것으로 치지 않는다.
        seen("o_3", 1).andExpect(status().isNoContent());
        assertThat(unread("o_3")).isTrue();
        // 아직 없는 번호를 보내도 다음 규칙까지 읽은 것이 되지 않는다.
        seen("o_3", 99).andExpect(status().isNoContent());
        assertThat(unread("o_3")).isFalse();
        rules("또 바뀐 규칙");
        assertThat(unread("o_3")).isTrue();
        // 규칙을 지우면 읽을 것이 없다.
        rules(null);
        assertThat(unread("o_3")).isFalse();

        seen("o_4", 1).andExpect(status().isForbidden());
        send("o_3", put(SERVER + "/rules/seen"), "{}").andExpect(status().isUnprocessableContent());
    }
}
