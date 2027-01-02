package com.pingpong.api.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import java.util.stream.IntStream;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
import tools.jackson.databind.node.ObjectNode;

/** 민수(i_1)의 서버 is_1에 관리자 Emma(i_2)와 멤버 지우(i_3)가 있고, 하루(i_4)는 밖에 있다. is_1은 멤버의 초대를 막아 두었다. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class ServerInviteTests {
    private static final String INVITES = "/api/v1/servers/is_1/invites";

    @Autowired JdbcClient db;
    @Autowired ObjectMapper json;
    @Autowired TransactionTemplate transaction;
    private MockMvc mvc;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired FilterChainProxy security) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        // 서버와 소유자 멤버십은 서로를 가리켜 한 트랜잭션에서 저장해야 한다.
        transaction.executeWithoutResult(status -> insertServers());
    }

    private void insertServers() {
        db.sql(
                        """
                        INSERT INTO users (user_id, nickname, tag)
                        VALUES ('i_1', '민수', '9101'), ('i_2', 'Emma', '9102'),
                               ('i_3', '지우', '9103'), ('i_4', '하루', '9104')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO servers (server_id, name, owner_user_id, members_can_invite)
                        VALUES ('is_1', '새벽 스쿼드', 'i_1', false), ('is_2', '다른 서버', 'i_4', true)
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO server_members (server_id, user_id)
                        VALUES ('is_1', 'i_1'), ('is_1', 'i_2'), ('is_1', 'i_3'), ('is_2', 'i_4')
                        """)
                .update();
        db.sql("INSERT INTO server_member_roles VALUES ('is_1', 'i_2', 'admin')").update();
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

    /** 사용자가 없으면 로그인하지 않은 요청이다. */
    private ResultActions send(@Nullable String user, MockHttpServletRequestBuilder request)
            throws Exception {
        return mvc.perform(user == null ? request : request.session(login(user)));
    }

    private ResultActions create(String user, String expiresIn) throws Exception {
        return send(
                user,
                post(INVITES)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expires_in\":\"" + expiresIn + "\"}"));
    }

    private String link(String user) throws Exception {
        return read(create(user, "week").andExpect(status().isCreated())).get("code").asString();
    }

    private ResultActions preview(String code) throws Exception {
        return send(null, get("/api/v1/server-invites/" + code));
    }

    private ResultActions join(@Nullable String user, String code) throws Exception {
        return send(user, post("/api/v1/server-invites/" + code + "/join"));
    }

    private void remove(String user, String code, int expected) throws Exception {
        send(user, delete(INVITES + "/" + code)).andExpect(status().is(expected));
    }

    private JsonNode read(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsByteArray());
    }

    private ObjectNode contract(String name) throws Exception {
        return (ObjectNode)
                json.readTree(
                        Files.readString(Path.of("../contracts/server/invite-" + name + ".json")));
    }

    private long memberships(String user) {
        return db.sql(
                        "SELECT count(*) FROM server_members WHERE server_id = 'is_1' AND user_id = ?")
                .param(user)
                .query(Long.class)
                .single();
    }

    @Test
    @DisplayName("소유자가 만든 링크를 로그인하지 않은 사람도 열어 서버 이름과 인원을 본다")
    void createsAndPreviews() throws Exception {
        var request =
                post(INVITES)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(contract("create.request").toString());
        var created = (ObjectNode) read(send("i_1", request).andExpect(status().isCreated()));
        var code = created.get("code").asString();

        // 짐작해서 맞힐 수 없게 128비트에 가까운 코드를 쓴다.
        assertThat(code).matches("[0-9a-f]{32}");
        assertThat(created.get("invite_url").asString()).endsWith("/s/" + code);
        assertThat(Instant.parse(created.get("expires_at").asString()))
                .isCloseTo(Instant.now().plus(7, ChronoUnit.DAYS), within(1, ChronoUnit.MINUTES));
        assertThat(created.get("created_by").asString()).isEqualTo("i_1");
        assertThat(created.get("can_delete").asBoolean()).isTrue();
        assertThat(created.propertyNames())
                .containsExactlyElementsOf(contract("create.response").propertyNames());

        db.sql("UPDATE servers SET rules = ?, rules_version = 2 WHERE server_id = 'is_1'")
                .param("팀원을 존중하고 개인 정보를 공유하지 마세요.")
                .update();
        var preview = contract("preview.response").put("server_id", "is_1").put("member_count", 3);
        assertThat(read(preview(code).andExpect(status().isOk()))).isEqualTo(preview);
    }

    @ParameterizedTest
    @DisplayName("고른 기간만큼 쓸 수 있고 만료 없음은 만료 시각을 비운다")
    @CsvSource({"day,1", "week,7", "never,"})
    void expiry(String choice, @Nullable Integer days) throws Exception {
        var expiresAt =
                read(create("i_1", choice).andExpect(status().isCreated())).get("expires_at");
        if (days == null) assertThat(expiresAt.isNull()).isTrue();
        else
            assertThat(Instant.parse(expiresAt.asString()))
                    .isCloseTo(
                            Instant.now().plus(days, ChronoUnit.DAYS),
                            within(1, ChronoUnit.MINUTES));
    }

    @ParameterizedTest
    @DisplayName("기간이 없거나 정한 값이 아니면 만들지 않는다")
    @ValueSource(strings = {"{}", "{\"expires_in\":null}", "{\"expires_in\":\"year\"}"})
    void rejectsUnknownExpiry(String body) throws Exception {
        send("i_1", post(INVITES).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @ParameterizedTest
    @DisplayName("멤버의 초대를 막은 서버에서 일반 멤버와 서버 밖의 사람은 링크를 만들거나 볼 수 없다")
    @ValueSource(strings = {"i_3", "i_4"})
    void onlyManagersInvite(String user) throws Exception {
        link("i_1");
        create(user, "week")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        send(user, get(INVITES))
                .andExpect(status().isForbidden())
                .andExpect(content().string(not(containsString("/s/"))));
        send(user, get("/api/v1/servers/none/invites")).andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("한 사람의 링크는 하나만 유효하고 다른 사람의 링크는 그대로 둔다")
    void keepsOneLinkPerPerson() throws Exception {
        var first = link("i_1");
        var admin = link("i_2");
        var second = link("i_1");
        // 한 트랜잭션에서 만든 링크는 만든 시각이 같다. 순서를 확인하려고 앞당긴다.
        db.sql(
                        "UPDATE server_invites SET created_at = created_at - interval '1 minute' WHERE code = ?")
                .param(admin)
                .update();

        preview(first)
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("INVITE_EXPIRED"));
        // 소유자는 모두 지울 수 있고 관리자는 자기 것만 지울 수 있다.
        send("i_1", get(INVITES))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].code").value(contains(admin, second)))
                .andExpect(jsonPath("$.items[*].can_delete").value(contains(true, true)));
        var items = read(send("i_2", get(INVITES))).get("items");
        assertThat(items)
                .allSatisfy(item ->
                        assertThat(item.get("can_delete").asBoolean())
                                .isEqualTo(item.get("code").asString().equals(admin)));
        assertThat(items.get(0).propertyNames())
                .containsExactlyElementsOf(
                        contract("list.response").get("items").get(0).propertyNames());
    }

    @Test
    @DisplayName("링크로 여러 번 들어와도 한 번만 가입하고 이미 멤버면 200을 받는다")
    void joinsOnce() throws Exception {
        var code = link("i_2");
        var expected =
                contract("join.response")
                        .put("server_id", "is_1")
                        .put("owner_user_id", "i_1")
                        .put("members_can_invite", false);
        assertThat(read(join("i_4", code).andExpect(status().isCreated()))).isEqualTo(expected);
        assertThat(read(join("i_4", code).andExpect(status().isOk()))).isEqualTo(expected);
        join("i_1", code).andExpect(status().isOk());

        assertThat(memberships("i_4")).isEqualTo(1);
        send("i_4", get("/api/v1/servers/is_1")).andExpect(status().isOk());
        // 초대로 들어온 사람은 일반 멤버다.
        create("i_4", "week").andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("로그인하지 않으면 가입할 수 없다")
    void joinNeedsLogin() throws Exception {
        join(null, link("i_1"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("LOGIN_REQUIRED"));
    }

    @Test
    @DisplayName("없는 링크는 404, 지웠거나 기간이 지난 링크는 410으로 구분하고 가입시키지 않는다")
    void refusesEndedLinks() throws Exception {
        preview("none")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("INVITE_NOT_FOUND"));
        join("i_4", "none").andExpect(status().isNotFound());

        var deleted = link("i_1");
        remove("i_1", deleted, 204);
        var old = link("i_2");
        db.sql("UPDATE server_invites SET expires_at = CURRENT_TIMESTAMP WHERE code = ?")
                .param(old)
                .update();
        for (var code : List.of(deleted, old)) {
            preview(code)
                    .andExpect(status().isGone())
                    .andExpect(jsonPath("$.code").value("INVITE_EXPIRED"));
            join("i_4", code).andExpect(status().isGone());
        }
        assertThat(memberships("i_4")).isZero();
        send("i_1", get(INVITES)).andExpect(jsonPath("$.items").isEmpty());
    }

    @Test
    @DisplayName("만든 사람과 소유자만 지우고 이미 지운 링크를 다시 지워도 성공한다")
    void deletes() throws Exception {
        var owner = link("i_1");
        var admin = link("i_2");
        remove("i_2", owner, 403);
        remove("i_3", owner, 403);
        remove("i_4", owner, 403);
        remove("i_2", "none", 404);
        // 다른 서버의 주소로는 지울 수 없다.
        send("i_4", delete("/api/v1/servers/is_2/invites/" + owner))
                .andExpect(status().isNotFound());
        preview(owner).andExpect(status().isOk());

        remove("i_2", admin, 204);
        preview(admin).andExpect(status().isGone());
        remove("i_2", admin, 204);
        var again = link("i_2");
        remove("i_1", again, 204);
        preview(again).andExpect(status().isGone());
    }

    @Test
    @DisplayName("만든 사람이 관리자에서 내려오면 퍼뜨린 링크도 멈추고 목록에서 빠진다")
    void stopsWhenCreatorLosesPermission() throws Exception {
        var code = link("i_2");
        db.sql("DELETE FROM server_member_roles WHERE server_id = 'is_1' AND user_id = 'i_2'")
                .update();
        preview(code).andExpect(status().isGone());
        join("i_4", code).andExpect(status().isGone());
        send("i_1", get(INVITES)).andExpect(jsonPath("$.items").isEmpty());
    }

    @Test
    @DisplayName("멤버 누구나 초대하고, 소유자가 막으면 역할이 없는 멤버의 링크만 멈췄다가 다시 열면 살아난다")
    void everyoneInvitesUntilOwnerStops() throws Exception {
        membersCanInvite("i_1", true).andExpect(status().isOk());
        var member = link("i_3");
        var admin = link("i_2");
        preview(member).andExpect(status().isOk());
        assertThat(read(send("i_3", get(INVITES))).get("items")).hasSize(2);
        // 서버 밖의 사람은 여전히 만들 수 없고, 소유자만 이 설정을 바꾼다.
        create("i_4", "week").andExpect(status().isForbidden());
        for (var user : List.of("i_2", "i_3")) {
            membersCanInvite(user, false).andExpect(status().isForbidden());
        }

        membersCanInvite("i_1", false).andExpect(status().isOk());
        create("i_3", "week").andExpect(status().isForbidden());
        join("i_4", member).andExpect(status().isGone());
        preview(admin).andExpect(status().isOk());
        assertThat(read(send("i_1", get(INVITES))).get("items")).hasSize(1);

        membersCanInvite("i_1", true).andExpect(status().isOk());
        join("i_4", member).andExpect(status().isCreated());
    }

    private ResultActions membersCanInvite(String user, boolean allowed) throws Exception {
        return send(
                user,
                patch("/api/v1/servers/is_1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"members_can_invite\":" + allowed + "}"));
    }

    @Test
    @DisplayName("초대하기를 켠 역할을 맡은 멤버도 초대하고, 끄거나 회수하면 그 링크도 멈춘다")
    void roleGrantsInvite() throws Exception {
        var body =
                Files.readString(Path.of("../contracts/member/role.create.request.json"))
                        .replace("\"manage_members\": true", "\"manage_members\": false")
                        .replace("\"create_invites\": false", "\"create_invites\": true");
        var roles = "/api/v1/servers/is_1/roles";
        var role =
                read(send("i_1", post(roles).contentType(MediaType.APPLICATION_JSON).content(body))
                                .andExpect(status().isCreated())
                                .andExpect(jsonPath("$.manage_members").value(false))
                                .andExpect(jsonPath("$.create_invites").value(true)))
                        .get("role_id")
                        .asString();
        var assignment = "/api/v1/servers/is_1/members/i_3/roles/" + role;
        create("i_3", "week").andExpect(status().isForbidden());
        send("i_1", put(assignment)).andExpect(status().isNoContent());
        var code = link("i_3");
        preview(code).andExpect(status().isOk());
        send("i_3", get(INVITES))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].code").value(code));

        // 멤버 관리처럼 다른 권한이 있어도 초대하기를 끄면 초대할 수 없다.
        send(
                        "i_1",
                        patch(roles + "/" + role)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"create_invites\":false,\"manage_members\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.manage_members").value(true))
                .andExpect(jsonPath("$.create_invites").value(false));
        create("i_3", "week").andExpect(status().isForbidden());
        send("i_3", get(INVITES)).andExpect(status().isForbidden());
        join("i_4", code).andExpect(status().isGone());

        db.sql("UPDATE server_custom_roles SET create_invites = true").update();
        preview(code).andExpect(status().isOk());
        send("i_1", delete(assignment)).andExpect(status().isNoContent());
        preview(code).andExpect(status().isGone());
    }

    @Test
    @DisplayName("같은 사람이 동시에 만들어도 모두 성공하고 유효한 링크는 하나만 남는다")
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void createsAtTheSameTime() throws Exception {
        try (var pool = Executors.newFixedThreadPool(4)) {
            var ready = new CountDownLatch(1);
            var results =
                    IntStream.range(0, 4)
                            .mapToObj(i ->
                                    pool.submit(() -> {
                                        ready.await();
                                        return create("i_1", "week")
                                                .andReturn()
                                                .getResponse()
                                                .getStatus();
                                    }))
                            .toList();
            ready.countDown();
            for (var result : results) {
                assertThat(result.get(20, TimeUnit.SECONDS)).isEqualTo(201);
            }
            assertThat(read(send("i_1", get(INVITES))).get("items")).hasSize(1);
        } finally {
            // 이 시험만 실제로 저장하므로 직접 지운다.
            transaction.executeWithoutResult(status -> deleteServers());
        }
    }

    @Test
    @DisplayName("초대 권한을 끄는 중에 온 가입과 만들기는 기다렸다가 거절된다")
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void waitsForPermissionChange() throws Exception {
        try (var pool = Executors.newFixedThreadPool(2)) {
            db.sql(
                            """
                            INSERT INTO server_custom_roles
                                (server_id, role_id, name, color, position, create_invites)
                            VALUES ('is_1', 'ir_1', '모집 담당', '#6100ff', 1, true)
                            """)
                    .update();
            db.sql("INSERT INTO server_custom_role_assignments VALUES ('is_1', 'i_3', 'ir_1')")
                    .update();
            var code = link("i_3");
            var results =
                    transaction.execute(status -> {
                        // 역할 수정과 같은 순서로 서버를 잠그고, 두 요청이 멈춘 것을 본 뒤 저장한다.
                        db.sql("SELECT 1 FROM servers WHERE server_id = 'is_1' FOR UPDATE")
                                .query(Integer.class)
                                .single();
                        db.sql("UPDATE server_custom_roles SET create_invites = false").update();
                        var sent =
                                List.of(
                                        pool.submit(() -> join("i_4", code)),
                                        pool.submit(() -> create("i_3", "week")));
                        waitForBlocked(2);
                        return sent;
                    });
            results.get(0).get(20, TimeUnit.SECONDS).andExpect(status().isGone());
            results.get(1).get(20, TimeUnit.SECONDS).andExpect(status().isForbidden());
        } finally {
            transaction.executeWithoutResult(status -> deleteServers());
        }
    }

    private void waitForBlocked(int requests) {
        var deadline = Instant.now().plusSeconds(10);
        while (db.sql("SELECT count(*) FROM pg_locks WHERE NOT granted")
                        .query(Integer.class)
                        .single()
                < requests) {
            assertThat(Instant.now()).isBefore(deadline);
            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(20));
        }
    }

    private void deleteServers() {
        db.sql("DELETE FROM server_invites WHERE server_id = 'is_1'").update();
        db.sql("DELETE FROM server_member_roles WHERE server_id = 'is_1'").update();
        db.sql("DELETE FROM server_members WHERE server_id IN ('is_1', 'is_2')").update();
        db.sql("DELETE FROM servers WHERE server_id IN ('is_1', 'is_2')").update();
        db.sql("DELETE FROM users WHERE user_id IN ('i_1', 'i_2', 'i_3', 'i_4')").update();
    }
}
