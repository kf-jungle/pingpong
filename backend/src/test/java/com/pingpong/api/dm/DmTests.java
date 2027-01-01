package com.pingpong.api.dm;

import static com.pingpong.api.server.ChannelPermission.READ;
import static com.pingpong.api.server.ChannelPermission.WRITE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.friend.BlockService;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 민수(A)가 Emma(B), 지우(C)와 대화한다. 그룹 인원 시험에만 나머지 회원을 쓴다. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class DmTests {
    private static final String DMS = "/api/v1/dms";
    private static final Path EXAMPLES = Path.of("../contracts/dm");
    private static final String A = "u_1";
    private static final String B = "u_2";
    private static final String C = "u_3";

    @Autowired JdbcClient db;
    @Autowired ObjectMapper json;
    @Autowired ChannelAccess access;
    @Autowired BlockService blocks;
    @Autowired DmService dms;
    @Autowired TransactionTemplate transactions;
    private MockMvc mvc;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired FilterChainProxy security) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        db.sql(
                        """
                        INSERT INTO users (user_id,nickname,tag) VALUES
                        ('u_1','민수','0427'), ('u_2','Emma','1183'), ('u_3','지우','0003')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO users (user_id,nickname,tag)
                        SELECT 'u_' || n, '회원' || n, '0001' FROM generate_series(4, 11) n
                        """)
                .update();
    }

    @AfterEach
    void cleanup() {
        db.sql("DELETE FROM channels WHERE type IN ('direct','group')").update();
        db.sql("DELETE FROM users WHERE user_id IN (:ids)")
                .param("ids", IntStream.rangeClosed(1, 11).mapToObj(n -> "u_" + n).toList())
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

    private ResultActions open(String actor, String body) throws Exception {
        return mvc.perform(
                post(DMS).session(login(actor)).contentType("application/json").content(body));
    }

    private ResultActions openWith(String actor, String... others) throws Exception {
        return open(actor, "{\"user_ids\":" + json.writeValueAsString(others) + "}");
    }

    private JsonNode read(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsByteArray());
    }

    private String room(String actor, String... others) throws Exception {
        return read(openWith(actor, others).andExpect(status().isCreated()))
                .get("channel_id")
                .asString();
    }

    private ResultActions list(String actor, String query) throws Exception {
        return mvc.perform(get(DMS + query).session(login(actor)));
    }

    private List<String> rooms(String actor) throws Exception {
        return read(list(actor, "").andExpect(status().isOk()))
                .get("items")
                .findValuesAsString("channel_id");
    }

    private void block(String actor, String target) throws Exception {
        mvc.perform(put("/api/v1/blocks/" + target).session(login(actor)))
                .andExpect(status().isNoContent());
    }

    private void unblock(String actor, String target) throws Exception {
        mvc.perform(delete("/api/v1/blocks/" + target).session(login(actor)))
                .andExpect(status().isNoContent());
    }

    private void hide(String actor, String channel) throws Exception {
        mvc.perform(post(DMS + "/" + channel + "/hide").session(login(actor)))
                .andExpect(status().isNoContent());
    }

    private void assertDenied(
            String user, String channel, ChannelPermission permission, ErrorCode code) {
        assertThat(access.can(user, channel, permission)).isFalse();
        assertThatThrownBy(() -> access.require(user, channel, permission))
                .isInstanceOfSatisfying(
                        ApiException.class, e -> assertThat(e.errorCode()).isEqualTo(code));
    }

    @Test
    @DisplayName("1:1 DM을 만들고 어느 쪽에서 다시 열어도 같은 대화방을 준다")
    void reusesDirect() throws Exception {
        var created =
                read(
                        open(A, Files.readString(EXAMPLES.resolve("create.request.json")))
                                .andExpect(status().isCreated()));
        String channel = created.get("channel_id").asString();

        assertThat(created).isEqualTo(example("create.response.json", channel));
        for (var pair : List.of(List.of(A, B), List.of(B, A))) {
            openWith(pair.get(0), pair.get(1))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.channel_id").value(channel))
                    .andExpect(jsonPath("$.members[0].user_id").value(pair.get(0)));
        }
        assertThat(read(list(A, ""))).isEqualTo(example("list.response.json", channel));
        assertThat(rooms(B)).containsExactly(channel);
        assertThat(rooms(C)).isEmpty();
    }

    private JsonNode example(String name, String channel) throws Exception {
        return json.readTree(
                Files.readString(EXAMPLES.resolve(name)).replace("\"c_9\"", "\"" + channel + "\""));
    }

    @Test
    @DisplayName("두 사람이 동시에 시작해도 대화방은 하나만 생긴다")
    void concurrentOpen() throws Exception {
        int requests = 8;
        var start = new CyclicBarrier(requests);
        try (var pool = Executors.newFixedThreadPool(requests)) {
            var calls =
                    IntStream.range(0, requests)
                            .<Callable<DmService.Opened>>mapToObj(i ->
                                    () -> {
                                        start.await(5, TimeUnit.SECONDS);
                                        return i % 2 == 0
                                                ? dms.open(A, List.of(B))
                                                : dms.open(B, List.of(A));
                                    })
                            .map(pool::submit)
                            .toList();
            var channels = new java.util.HashSet<String>();
            int created = 0;
            for (var call : calls) {
                var opened = call.get(20, TimeUnit.SECONDS);
                channels.add(opened.dm().channelId());
                created += opened.created() ? 1 : 0;
            }
            assertThat(channels).hasSize(1);
            assertThat(created).isEqualTo(1);
        }
        assertThat(
                        db.sql("SELECT count(*) FROM channels WHERE type='direct'")
                                .query(Integer.class)
                                .single())
                .isEqualTo(1);
    }

    @Test
    @DisplayName("같은 두 사람의 두 번째 1:1 대화방은 DB가 거절한다")
    void databaseKeepsOneDirect() throws Exception {
        room(A, B);
        db.sql("INSERT INTO channels (channel_id, type) VALUES ('c_second','direct')").update();
        db.sql(
                        "INSERT INTO dm_members (channel_id, user_id) VALUES ('c_second','u_1'),('c_second','u_2')")
                .update();
        assertThatThrownBy(() ->
                        db.sql("INSERT INTO dm_pairs VALUES ('c_second','u_1','u_2')").update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("둘 이상을 고르면 그룹을 만들고 같은 사람들로도 새 그룹을 만든다")
    void createsGroup() throws Exception {
        var group = read(openWith(A, B, C).andExpect(status().isCreated()));
        String channel = group.get("channel_id").asString();

        assertThat(group.get("type").asString()).isEqualTo("group");
        assertThat(group.get("members").findValuesAsString("user_id"))
                .containsExactlyInAnyOrder(A, B, C)
                .startsWith(A);
        assertThat(room(A, B, C)).isNotEqualTo(channel);
        for (var member : List.of(A, B, C)) {
            assertThat(access.can(member, channel, READ)).isTrue();
            assertThat(access.can(member, channel, WRITE)).isTrue();
        }
        assertDenied("u_4", channel, READ, ErrorCode.FORBIDDEN);
        assertDenied("u_4", channel, WRITE, ErrorCode.FORBIDDEN);
    }

    @Test
    @DisplayName("그룹은 나를 포함해 10명까지 만든다")
    void limitsGroupSize() throws Exception {
        var nine = IntStream.rangeClosed(2, 10).mapToObj(n -> "u_" + n).toArray(String[]::new);
        var ten = IntStream.rangeClosed(2, 11).mapToObj(n -> "u_" + n).toArray(String[]::new);

        openWith(A, nine)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.members.length()").value(10));
        openWith(A, ten).andExpect(status().isUnprocessableContent());
    }

    @ParameterizedTest
    @CsvSource(
            delimiter = '|',
            value = {
                "빈 목록|{\"user_ids\":[]}|422|INVALID_REQUEST",
                "목록 없음|{}|422|INVALID_REQUEST",
                "빈 ID|{\"user_ids\":[\" \"]}|422|INVALID_REQUEST",
                "null ID|{\"user_ids\":[null]}|422|INVALID_REQUEST",
                "널 문자|{\"user_ids\":[\"u_2\\u0000\"]}|422|INVALID_REQUEST",
                "본인 포함|{\"user_ids\":[\"u_1\",\"u_2\"]}|422|INVALID_REQUEST",
                "중복|{\"user_ids\":[\"u_2\",\"u_2\"]}|422|INVALID_REQUEST",
                "없는 회원 포함|{\"user_ids\":[\"u_2\",\"u_none\"]}|404|USER_NOT_FOUND"
            })
    @DisplayName("잘못된 상대 목록은 대화방을 만들지 않고 거절한다")
    void rejectsInvalidMembers(String reason, String body, int status, String code)
            throws Exception {
        open(A, body).andExpect(status().is(status)).andExpect(jsonPath("$.code").value(code));
        assertThat(rooms(A)).as(reason).isEmpty();
    }

    @Test
    @DisplayName("로그인하지 않으면 DM과 차단 API를 쓸 수 없다")
    void requiresLogin() throws Exception {
        for (var request :
                List.of(
                        get(DMS),
                        post(DMS)
                                .contentType("application/json")
                                .content("{\"user_ids\":[\"u_2\"]}"),
                        post(DMS + "/c_9/hide"),
                        get("/api/v1/blocks"),
                        put("/api/v1/blocks/u_2"),
                        delete("/api/v1/blocks/u_2"))) {
            mvc.perform(request)
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("LOGIN_REQUIRED"));
        }
    }

    @Test
    @DisplayName("1:1 DM은 두 사람만 읽고 쓰며 서버 소유자도 들여다볼 수 없다")
    void onlyPairReadsDirect() throws Exception {
        String channel = room(A, B);

        for (var member : List.of(A, B)) {
            assertThat(access.can(member, channel, READ)).isTrue();
            assertThat(access.can(member, channel, WRITE)).isTrue();
        }
        for (var permission : ChannelPermission.values()) {
            assertDenied(C, channel, permission, ErrorCode.FORBIDDEN);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {A, B})
    @DisplayName("어느 쪽이 차단해도 둘 다 보내지 못하고 지난 대화는 읽으며 해제하면 바로 보낸다")
    void blockClosesDirectBothWays(String blocker) throws Exception {
        String channel = room(A, B);
        String blocked = blocker.equals(A) ? B : A;
        block(blocker, blocked);

        for (var member : List.of(A, B)) {
            assertThat(access.can(member, channel, READ)).isTrue();
            assertDenied(member, channel, WRITE, ErrorCode.CANNOT_MESSAGE);
            assertThat(rooms(member)).containsExactly(channel);
        }
        for (var pair : List.of(List.of(A, B), List.of(B, A))) {
            openWith(pair.get(0), pair.get(1))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("CANNOT_MESSAGE"));
        }
        assertDenied(C, channel, WRITE, ErrorCode.FORBIDDEN);

        unblock(blocker, blocked);
        assertThat(access.can(A, channel, WRITE)).isTrue();
        assertThat(access.can(B, channel, WRITE)).isTrue();
        openWith(A, B)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.channel_id").value(channel));
    }

    @Test
    @DisplayName("서로 차단하면 한쪽만 해제해도 보내지 못한다")
    void mutualBlock() throws Exception {
        String channel = room(A, B);
        block(A, B);
        block(B, A);

        unblock(A, B);
        assertDenied(A, channel, WRITE, ErrorCode.CANNOT_MESSAGE);
        unblock(B, A);
        assertThat(access.can(A, channel, WRITE)).isTrue();
    }

    @Test
    @DisplayName("그룹은 만드는 사람과의 차단만 확인하고 이미 만든 그룹은 그대로 쓴다")
    void groupChecksOnlyCreator() throws Exception {
        String before = room(A, B, C);
        block(B, C);

        room(A, B, C);
        for (var creator : List.of(B, C)) {
            openWith(creator, A, creator.equals(B) ? C : B)
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("CANNOT_MESSAGE"));
        }
        assertThat(access.can(B, before, WRITE)).isTrue();
        assertThat(access.can(C, before, WRITE)).isTrue();
    }

    @Test
    @DisplayName("보내는 쪽이 저장을 마칠 때까지 차단이 기다린다")
    void blockWaitsForWriter() throws Exception {
        String channel = room(A, B);
        try (var pool = Executors.newSingleThreadExecutor()) {
            var blocking =
                    transactions.execute(tx -> {
                        access.require(A, channel, WRITE);
                        var waiting =
                                pool.submit(() -> {
                                    block(B, A);
                                    return true;
                                });
                        assertThatThrownBy(() -> waiting.get(500, TimeUnit.MILLISECONDS))
                                .isInstanceOf(TimeoutException.class);
                        return waiting;
                    });
            assertThat(blocking.get(10, TimeUnit.SECONDS)).isTrue();
        }
        assertDenied(A, channel, WRITE, ErrorCode.CANNOT_MESSAGE);
    }

    @Test
    @DisplayName("같은 상대들로 그룹을 동시에 만들어도 서로 기다리다 멈추지 않는다")
    void concurrentGroups() throws Exception {
        var start = new CyclicBarrier(4);
        try (var pool = Executors.newFixedThreadPool(4)) {
            var calls =
                    List.of(
                                    List.of(B, C, "u_4"),
                                    List.of("u_4", C, B),
                                    List.of(C, B, "u_4"),
                                    List.of("u_4", B, C))
                            .stream()
                            .map(others ->
                                    pool.submit(() -> {
                                        start.await(5, TimeUnit.SECONDS);
                                        return dms.open(A, others).created();
                                    }))
                            .toList();
            for (var call : calls) {
                assertThat(call.get(20, TimeUnit.SECONDS)).isTrue();
            }
        }
    }

    @Test
    @DisplayName("숨기면 내 목록에서만 빠지고 상대 목록과 대화방은 남는다")
    void hidesOnlyForMe() throws Exception {
        String direct = room(A, B);
        String group = room(A, B, C);
        hide(A, direct);
        hide(A, direct);
        hide(A, group);

        assertThat(rooms(A)).isEmpty();
        assertThat(rooms(B)).containsExactly(group, direct);
        assertThat(access.can(A, direct, READ)).isTrue();
        for (var channel : List.of(direct, "c_none")) {
            mvc.perform(post(DMS + "/" + channel + "/hide").session(login(C)))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        }

        openWith(B, A).andExpect(status().isOk());
        assertThat(rooms(A)).as("상대가 다시 열어도 내 숨김은 유지한다").isEmpty();
        openWith(A, B).andExpect(status().isOk());
        assertThat(rooms(A)).containsExactly(direct);
    }

    @Test
    @DisplayName("목록은 최신순으로 나누어 주고 빠지거나 겹치는 대화방이 없다")
    void pages() throws Exception {
        var created =
                List.of(room(A, B), room(A, C), room(A, "u_4"), room(A, B, C), room(A, "u_5"));
        var newest = created.reversed();

        var first = read(list(A, "?limit=2").andExpect(status().isOk()));
        assertThat(first.get("items").findValuesAsString("channel_id"))
                .containsExactlyElementsOf(newest.subList(0, 2));
        String next = first.get("next_before").asString();
        // 다음 쪽을 부르기 전에 기준 대화방을 숨겨도 이어진다.
        hide(A, next);
        var second = read(list(A, "?limit=2&before=" + next).andExpect(status().isOk()));
        assertThat(second.get("items").findValuesAsString("channel_id"))
                .containsExactlyElementsOf(newest.subList(2, 4));
        var last =
                read(
                        list(A, "?limit=2&before=" + second.get("next_before").asString())
                                .andExpect(status().isOk()));
        assertThat(last.get("items").findValuesAsString("channel_id"))
                .containsExactly(newest.getLast());
        assertThat(last.get("next_before").isNull()).isTrue();
        assertThat(read(list(A, "?limit=4")).get("next_before").isNull()).isTrue();
    }

    @Test
    @DisplayName("목록 개수와 위치가 잘못되면 거절한다")
    void rejectsInvalidPage() throws Exception {
        String others = room(B, C);
        for (var query :
                List.of(
                        "?limit=0",
                        "?limit=101",
                        "?limit=x",
                        "?before=c_none",
                        "?before=" + others)) {
            list(A, query)
                    .andExpect(status().isUnprocessableContent())
                    .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        }
        list(A, "?limit=100").andExpect(status().isOk());
    }

    @Test
    @DisplayName("차단 확인은 두 사람 사이에만 적용된다")
    void blockIsPerPair() throws Exception {
        block(A, B);
        assertThat(blocks.canContact(A, B)).isFalse();
        assertThat(blocks.canContact(B, A)).isFalse();
        assertThat(blocks.canContact(A, C)).isTrue();
        room(A, C);
        room(B, C);
    }
}
