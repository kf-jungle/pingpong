package com.pingpong.api.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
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

/** 민수(u_1)의 서버 s_1과 게임사 계정(u_2)의 서버 s_2가 있다. Emma(u_3)와 지우(u_4)는 s_2의 멤버이고 하루(u_5)는 밖에 있다. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class PublicServerTests {
    private static final String DISCOVER = "/api/v1/discover/servers";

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
                        INSERT INTO users (user_id, nickname, tag, speak_lang)
                        VALUES ('u_1', '민수', '9201', NULL), ('u_2', '게임사', '9202', 'en'),
                               ('u_3', 'Emma', '9203', 'ko'), ('u_4', '지우', '9204', 'ko'),
                               ('u_5', '하루', '9205', 'ja')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO servers (server_id, name, owner_user_id)
                        VALUES ('s_1', '새벽 스쿼드', 'u_1'), ('s_2', '배틀그라운드 공식', 'u_2')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO server_members (server_id, user_id)
                        VALUES ('s_1', 'u_1'), ('s_2', 'u_2'), ('s_2', 'u_3'), ('s_2', 'u_4')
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

    /** 사용자가 없으면 로그인하지 않은 요청이다. */
    private ResultActions send(@Nullable String user, MockHttpServletRequestBuilder request)
            throws Exception {
        return mvc.perform(user == null ? request : request.session(login(user)));
    }

    private ResultActions update(@Nullable String user, String server, String body)
            throws Exception {
        return send(
                user,
                patch("/api/v1/servers/" + server)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body));
    }

    private void open(String server, String owner) throws Exception {
        update(owner, server, "{\"visibility\":\"public\"}").andExpect(status().isOk());
    }

    private void accountType(String user, String type) {
        db.sql("UPDATE users SET account_type = ? WHERE user_id = ?").params(type, user).update();
    }

    private ResultActions join(@Nullable String user, String server) throws Exception {
        return join(user, server, "{\"expected_user_id\":\"%s\"}".formatted(user));
    }

    private ResultActions join(@Nullable String user, String server, String body) throws Exception {
        return send(
                user,
                post("/api/v1/servers/" + server + "/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body));
    }

    /** 하루가 찾은 서버 ID. 조건은 name=value를 차례로 적는다. */
    private List<String> found(String... filters) throws Exception {
        var request = get(DISCOVER);
        for (var filter : filters) {
            request.param(filter.split("=", 2)[0], filter.split("=", 2)[1]);
        }
        return read(send("u_5", request).andExpect(status().isOk()))
                .findValuesAsString("server_id");
    }

    private JsonNode read(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsByteArray());
    }

    private static String contract(String name) throws Exception {
        return Files.readString(Path.of("../contracts/server/" + name + ".json"));
    }

    private JsonNode server(String user, String server) throws Exception {
        return read(send(user, get("/api/v1/servers/" + server)).andExpect(status().isOk()))
                .get("server");
    }

    @Test
    @DisplayName("서버는 비공개로 시작하고 소유자가 보낸 값만 바뀐다")
    void updatesOnlySentValues() throws Exception {
        assertThat(server("u_1", "s_1").get("visibility").asString()).isEqualTo("private");

        var updated = update("u_1", "s_1", contract("update.request")).andExpect(status().isOk());
        assertThat(read(updated)).isEqualTo(json.readTree(contract("update.response")));
        assertThat(server("u_1", "s_1")).isEqualTo(json.readTree(contract("update.response")));

        update("u_1", "s_1", "{\"name\":\" 아침 스쿼드 \"}").andExpect(status().isOk());
        var renamed = server("u_1", "s_1");
        assertThat(renamed.get("name").asString()).isEqualTo("아침 스쿼드");
        assertThat(renamed.get("game").asString()).isEqualTo("pubg");
        assertThat(renamed.get("visibility").asString()).isEqualTo("public");

        // 대표 게임은 null을 보내 지운다.
        update("u_1", "s_1", "{\"game\":null}").andExpect(status().isOk());
        assertThat(server("u_1", "s_1").get("game").isNull()).isTrue();
        assertThat(server("u_1", "s_1").get("visibility").asString()).isEqualTo("public");
    }

    @Test
    @DisplayName("관리자와 멤버, 서버 밖의 사람은 바꿀 수 없고 없는 서버도 똑같이 답한다")
    void onlyOwnerUpdates() throws Exception {
        db.sql("INSERT INTO server_member_roles VALUES ('s_2', 'u_3', 'admin')").update();
        for (var user : List.of("u_3", "u_4", "u_5")) {
            update(user, "s_2", contract("update.request"))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        }
        update("u_1", "s_absent", contract("update.request")).andExpect(status().isForbidden());
        update(null, "s_2", contract("update.request")).andExpect(status().isUnauthorized());
        assertThat(server("u_2", "s_2").get("visibility").asString()).isEqualTo("private");
    }

    @ParameterizedTest
    @DisplayName("잘못된 값과 요청으로 바꿀 수 없는 값은 거절하고 아무것도 바꾸지 않는다")
    @ValueSource(
            strings = {
                "{}",
                "[]",
                "{\"name\":\"  \",\"visibility\":\"public\"}",
                "{\"name\":null,\"visibility\":\"public\"}",
                "{\"game\":\"tetris\",\"visibility\":\"public\"}",
                "{\"visibility\":\"everyone\"}",
                "{\"visibility\":0}",
                "{\"visibility\":null}",
                "{\"members_can_invite\":null}",
                "{\"members_can_invite\":\"no\"}",
                "{\"official\":true,\"visibility\":\"public\"}",
                "{\"account_type\":\"business\",\"visibility\":\"public\"}"
            })
    void rejectsInvalidUpdate(String body) throws Exception {
        update("u_1", "s_1", body)
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        assertThat(server("u_1", "s_1").get("visibility").asString()).isEqualTo("private");
    }

    @Test
    @DisplayName("공개 서버만 찾고 공식 서버가 먼저 나오며 멤버가 많이 쓰는 언어부터 보여 준다")
    void discovers() throws Exception {
        assertThat(found()).isEmpty();
        accountType("u_2", "business");
        open("s_1", "u_1");
        update("u_2", "s_2", "{\"game\":\"pubg\",\"visibility\":\"public\"}")
                .andExpect(status().isOk());

        db.sql("UPDATE servers SET rules = ?, rules_version = 2 WHERE server_id = 's_2'")
                .param("팀원을 존중하고 개인 정보를 공유하지 마세요.")
                .update();

        var result = send("u_5", get(DISCOVER)).andExpect(status().isOk());
        assertThat(read(result)).isEqualTo(json.readTree(contract("discover.response")));
        send(null, get(DISCOVER))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("LOGIN_REQUIRED"));
    }

    @Test
    @DisplayName("멤버가 적어도 공식 서버가 먼저, 그다음은 멤버가 많은 서버 순서로 50개까지만 준다")
    void ordersAndLimits() throws Exception {
        accountType("u_1", "business");
        open("s_1", "u_1");
        // 혼자 있는 서버 50개가 먼저 만들어졌어도 멤버가 3명인 s_2가 앞선다.
        db.sql(
                        """
                        WITH made AS (
                            INSERT INTO servers (server_id, name, owner_user_id, visibility, created_at)
                            SELECT 's_more_' || n, '서버 ' || n, 'u_5', 'public', '2026-12-01'
                            FROM generate_series(1, 50) n RETURNING server_id
                        )
                        INSERT INTO server_members (server_id, user_id)
                        SELECT server_id, 'u_5' FROM made
                        """)
                .update();
        open("s_2", "u_2");
        assertThat(found()).hasSize(50).startsWith("s_1", "s_2");
    }

    @ParameterizedTest
    @DisplayName("이름과 게임, 공식 여부로 거른다")
    @CsvSource(
            nullValues = "-",
            value = {
                "q=' 스쿼드 ', s_1",
                "q=pro, s_2",
                "q=%, -",
                "q=_, -",
                "q=, s_2 s_1",
                "game=pubg, s_2",
                "game=lol, -",
                "official=true, s_2",
                "official=false, s_1"
            })
    void filters(String filter, @Nullable String expected) throws Exception {
        accountType("u_2", "business");
        open("s_1", "u_1");
        update("u_2", "s_2", "{\"name\":\"PUBG PRO\",\"game\":\"pubg\",\"visibility\":\"public\"}")
                .andExpect(status().isOk());
        assertThat(found(filter.replace("'", "")))
                .containsExactlyElementsOf(
                        expected == null ? List.of() : List.of(expected.split(" ")));
    }

    @Test
    @DisplayName("없는 게임과 저장할 수 없는 글자로는 찾지 않는다")
    void rejectsInvalidFilter() throws Exception {
        send("u_5", get(DISCOVER).param("game", "tetris"))
                .andExpect(status().isUnprocessableContent());
        send("u_5", get(DISCOVER).param("q", "a\0")).andExpect(status().isUnprocessableContent());
    }

    @Test
    @DisplayName("공식 표시는 운영자가 정한 소유자의 계정 종류만 따른다")
    void officialFollowsOwnerAccount() throws Exception {
        open("s_2", "u_2");
        assertThat(found("official=true")).isEmpty();
        // 멤버가 기업 회원이어도 소유자가 아니면 붙지 않는다.
        accountType("u_3", "business");
        assertThat(found("official=true")).isEmpty();
        accountType("u_2", "business");
        assertThat(found("official=true")).containsExactly("s_2");
        update("u_2", "s_2", "{\"visibility\":\"private\"}").andExpect(status().isOk());
        assertThat(found()).isEmpty();
    }

    @Test
    @DisplayName("공개 서버에는 초대 없이 한 번만 가입하고 이미 멤버면 200을 받는다")
    void joinsPublicServer() throws Exception {
        update("u_1", "s_1", contract("update.request")).andExpect(status().isOk());
        for (int expected : List.of(201, 200)) {
            var joined =
                    join("u_5", "s_1", contract("join.request")).andExpect(status().is(expected));
            assertThat(read(joined)).isEqualTo(json.readTree(contract("join.response")));
        }
        assertThat(server("u_5", "s_1").get("name").asString()).isEqualTo("새벽 스쿼드");
        join(null, "s_1").andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("가입 확인 창을 연 회원과 로그인한 회원이 다르거나 누구인지 보내지 않으면 가입시키지 않는다")
    void refusesChangedAccount() throws Exception {
        open("s_1", "u_1");
        join("u_4", "s_1", contract("join.request"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        for (var body : List.of("", "{}", "{\"expected_user_id\":null}"))
            join("u_4", "s_1", body).andExpect(status().isUnprocessableContent());
        send("u_4", get("/api/v1/servers/s_1")).andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("비공개로 돌리면 검색에서 빠지고 없는 서버와 똑같이 거절하며 기존 멤버는 남는다")
    void hidesPrivateServer() throws Exception {
        open("s_1", "u_1");
        join("u_4", "s_1").andExpect(status().isCreated());
        update("u_1", "s_1", "{\"visibility\":\"private\"}").andExpect(status().isOk());

        assertThat(found()).isEmpty();
        var refused = join("u_5", "s_1").andExpect(status().isNotFound());
        var absent = join("u_5", "s_absent").andExpect(status().isNotFound());
        assertThat(read(refused).get("code").asString()).isEqualTo("NOT_FOUND");
        assertThat(read(refused).get("message")).isEqualTo(read(absent).get("message"));
        send("u_5", get("/api/v1/servers/s_1")).andExpect(status().isForbidden());
        assertThat(server("u_4", "s_1").get("visibility").asString()).isEqualTo("private");
    }

    // 여러 트랜잭션을 겹치려면 준비한 데이터를 커밋해야 한다.
    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName("비공개로 바꾸는 중에 온 가입은 기다렸다가 거절된다")
    void waitsForPrivate() throws Exception {
        try (var executor = Executors.newSingleThreadExecutor()) {
            open("s_1", "u_1");
            Future<Integer> joined =
                    transaction.execute(status -> {
                        db.sql("UPDATE servers SET visibility = 'private' WHERE server_id = 's_1'")
                                .update();
                        var request =
                                executor.submit(() ->
                                        join("u_5", "s_1").andReturn().getResponse().getStatus());
                        waitForBlocked();
                        return request;
                    });
            assertThat(joined.get(10, TimeUnit.SECONDS)).isEqualTo(404);
            assertThat(
                            db.sql("SELECT count(*) FROM server_members WHERE user_id = 'u_5'")
                                    .query(Long.class)
                                    .single())
                    .isZero();
        } finally {
            transaction.executeWithoutResult(status -> deleteServers());
        }
    }

    private void waitForBlocked() {
        var deadline = Instant.now().plusSeconds(10);
        while (db.sql("SELECT count(*) FROM pg_locks WHERE NOT granted")
                        .query(Integer.class)
                        .single()
                < 1) {
            assertThat(Instant.now()).isBefore(deadline);
            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(20));
        }
    }

    private void deleteServers() {
        db.sql("DELETE FROM server_members WHERE server_id IN ('s_1', 's_2')").update();
        db.sql("DELETE FROM servers WHERE server_id IN ('s_1', 's_2')").update();
        db.sql("DELETE FROM users WHERE user_id IN ('u_1', 'u_2', 'u_3', 'u_4', 'u_5')").update();
    }
}
