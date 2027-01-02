package com.pingpong.api.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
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
        for (var body : new String[] {null, "{}", version(1), version(3)}) {
            send("o_4", post(path), body)
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("SERVER_RULES_NOT_AGREED"));
        }
        assertThat(members()).isEqualTo(3);

        send("o_4", post(path), contract("join.request")).andExpect(status().isCreated());
        assertThat(membership("o_4")).containsEntry("agreed_rules_version", 2);
        assertThat(membership("o_4").get("agreed_rules_at")).isNotNull();
        assertThat(unread("o_4")).isFalse();
        // 이미 들어온 멤버에게는 규칙이 바뀌어도 다시 묻지 않는다.
        rules("또 바뀐 규칙");
        send("o_4", post(path), null).andExpect(status().isOk());
        assertThat(membership("o_4")).containsEntry("agreed_rules_version", 2);
    }

    @ParameterizedTest
    @DisplayName("규칙이 없거나 지운 서버에는 묻지 않고 들어오며 동의한 기록도 남기지 않는다")
    @ValueSource(strings = {SERVER + "/join", INVITE + "/join"})
    void joinsWithoutRules(String path) throws Exception {
        send("o_4", post(path), null).andExpect(status().isCreated());
        rules("잠깐 쓴 규칙");
        rules(null);
        // 화면을 연 뒤 규칙을 지웠어도 들어온다.
        send("o_5", post(path), version(1)).andExpect(status().isCreated());
        for (var user : List.of("o_4", "o_5")) {
            assertThat(membership(user).get("agreed_rules_version")).isNull();
            assertThat(membership(user).get("agreed_rules_at")).isNull();
        }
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
