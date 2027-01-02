package com.pingpong.api.dm;

import static com.pingpong.api.server.ChannelPermission.READ;
import static com.pingpong.api.server.ChannelPermission.WRITE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertAll;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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
import java.util.Map;
import java.util.UUID;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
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
        return channelIds(read(list(actor, "").andExpect(status().isOk())));
    }

    // 마지막 글에도 channel_id가 있어 대화방의 것만 모은다.
    private static List<String> channelIds(JsonNode page) {
        return page.get("items").valueStream().map(dm -> dm.get("channel_id").asString()).toList();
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

    private ResultActions call(MockHttpServletRequestBuilder request, String actor, String body)
            throws Exception {
        return mvc.perform(
                request.session(login(actor)).contentType("application/json").content(body));
    }

    private JsonNode send(String actor, String channel, String text) throws Exception {
        var body =
                json.writeValueAsString(
                        Map.of("text", text, "client_message_id", UUID.randomUUID().toString()));
        return read(
                call(post("/api/v1/channels/" + channel + "/messages"), actor, body)
                        .andExpect(status().isCreated()));
    }

    private ResultActions messages(String actor, String channel) throws Exception {
        return mvc.perform(get("/api/v1/channels/" + channel + "/messages").session(login(actor)));
    }

    private ResultActions rename(String actor, String channel, String body) throws Exception {
        return call(patch(DMS + "/" + channel), actor, body);
    }

    private ResultActions add(String actor, String channel, String... others) throws Exception {
        return call(
                post(DMS + "/" + channel + "/members"),
                actor,
                "{\"user_ids\":" + json.writeValueAsString(others) + "}");
    }

    private ResultActions leave(String actor, String channel) throws Exception {
        return mvc.perform(delete(DMS + "/" + channel + "/members/me").session(login(actor)));
    }

    private ResultActions detail(String actor, String channel) throws Exception {
        return mvc.perform(get(DMS + "/" + channel).session(login(actor)));
    }

    private List<String> memberIds(String actor, String channel) throws Exception {
        return read(detail(actor, channel).andExpect(status().isOk()))
                .get("members")
                .findValuesAsString("user_id");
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
        assertThat(rooms(B)).as("글을 쓰기 전에는 만든 사람에게만 보인다").isEmpty();
        for (var pair : List.of(List.of(A, B), List.of(B, A))) {
            openWith(pair.get(0), pair.get(1))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.channel_id").value(channel))
                    .andExpect(jsonPath("$.members[0].user_id").value(pair.get(0)));
        }
        var message = send(A, channel, "다음 판 갈까요?");
        var expected =
                json.readTree(
                        Files.readString(EXAMPLES.resolve("list.response.json"))
                                .replace("\"c_9\"", "\"" + channel + "\"")
                                .replace("\"m_1\"", message.get("message_id").toString())
                                .replace(
                                        "2027-01-02T12:00:00Z",
                                        message.get("created_at").asString()));
        assertThat(read(list(A, ""))).isEqualTo(expected);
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
                                                ? dms.open(A, List.of(B), null)
                                                : dms.open(B, List.of(A), null);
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
                        get(DMS + "/c_9"),
                        patch(DMS + "/c_9")
                                .contentType("application/json")
                                .content("{\"name\":null}"),
                        post(DMS + "/c_9/members")
                                .contentType("application/json")
                                .content("{\"user_ids\":[\"u_2\"]}"),
                        delete(DMS + "/c_9/members/me"),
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
        send(A, channel, "차단 전 글");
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
                                        return dms.open(A, others, null).created();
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
        send(A, direct, "둘이 보는 글");
        send(A, group, "함께 보는 글");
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

    @Test
    @DisplayName("첫 글 전에는 만든 사람에게만 보이고 첫 글부터 모두의 목록에 마지막 글 순으로 보인다")
    void showsFromFirstMessage() throws Exception {
        String direct = room(A, B);
        String group = room(A, B, C);
        assertThat(rooms(A)).containsExactly(group, direct);
        assertThat(rooms(B)).isEmpty();
        assertThat(rooms(C)).isEmpty();

        send(A, group, "첫 글");
        var last = send(B, direct, "먼저 만든 대화의 새 글");
        assertThat(rooms(A)).containsExactly(direct, group);
        assertThat(rooms(B)).containsExactly(direct, group);
        assertThat(rooms(C)).containsExactly(group);
        assertThat(read(list(A, "")).at("/items/0/last_message")).isEqualTo(last);

        hide(A, direct);
        assertThat(rooms(A)).containsExactly(group);
        assertThat(read(detail(A, direct).andExpect(status().isOk())).get("last_message"))
                .as("숨긴 대화도 주소로 열 수 있다")
                .isEqualTo(last);
        send(B, direct, "숨긴 뒤의 글");
        assertThat(rooms(A)).containsExactly(direct, group);
        for (var channel : List.of(direct, "c_none")) {
            detail(C, channel)
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    @DisplayName("개인·그룹 DM 고정은 목록 순서와 숨김을 유지하고 새 글만 대화를 맨 위로 되돌린다")
    void pinKeepsOrderAndHiddenState(boolean group) throws Exception {
        String channel = group ? room(A, B, C) : room(A, B);
        var original = send(B, channel, "고정할 글");
        String newer = room(B, C);
        send(B, newer, "더 최근 글");
        hide(A, channel);
        assertThat(rooms(A)).isEmpty();
        assertThat(rooms(B)).containsExactly(newer, channel);

        mvc.perform(
                        put(
                                        "/api/v1/channels/{channel}/messages/{message}/pin",
                                        channel,
                                        original.get("message_id").asString())
                                .session(login(B)))
                .andExpect(status().isNoContent());

        var page = read(list(B, "").andExpect(status().isOk()));
        assertAll(
                () -> assertThat(rooms(A)).isEmpty(),
                () -> assertThat(channelIds(page)).containsExactly(newer, channel),
                () ->
                        assertThat(page.at("/items/1/last_message/message_id"))
                                .isEqualTo(original.get("message_id")));

        send(B, channel, "숨긴 뒤의 새 글");
        assertThat(rooms(A)).containsExactly(channel);
        assertThat(rooms(B)).containsExactly(channel, newer);
    }

    @Test
    @DisplayName("나누어 읽는 동안 새 글로 순서가 바뀌어도 남은 대화를 빠뜨리지 않는다")
    void pagesWhileMessagesArrive() throws Exception {
        var channels = List.of(room(A, B), room(A, C), room(A, "u_4"), room(A, "u_5"));
        for (var channel : channels) send(A, channel, "글");

        var first = read(list(A, "?limit=2"));
        assertThat(channelIds(first)).startsWith(channels.get(3)).contains(channels.get(2));
        send(A, channels.get(2), "다음 쪽의 기준이 맨 위로 올라간다");
        var second = read(list(A, "?limit=10&before=" + first.get("next_before").asString()));
        assertThat(channelIds(second)).contains(channels.get(0), channels.get(1));
    }

    @Test
    @DisplayName("그룹 이름은 만들 때 정하고 참여자 누구나 바꾸거나 지운다")
    void namesGroup() throws Exception {
        var created =
                read(
                        open(A, Files.readString(EXAMPLES.resolve("group.create.request.json")))
                                .andExpect(status().isCreated()));
        String channel = created.get("channel_id").asString();
        assertThat(created).isEqualTo(example("group.response.json", channel));

        rename(C, channel, Files.readString(EXAMPLES.resolve("rename.request.json")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("평일 스쿼드"));
        detail(A, channel).andExpect(jsonPath("$.name").value("평일 스쿼드"));
        rename(A, channel, "{\"name\":\" " + "가".repeat(26) + " \"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("가".repeat(26)));
        for (var body :
                List.of("{}", "{\"name\":\" \"}", "{\"name\":\"" + "가".repeat(27) + "\"}")) {
            rename(A, channel, body)
                    .andExpect(status().isUnprocessableContent())
                    .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        }
        detail(A, channel).andExpect(jsonPath("$.name").value("가".repeat(26)));
        rename(A, channel, "{\"name\":null}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").isEmpty());

        rename("u_4", channel, "{\"name\":\"남의 그룹\"}").andExpect(status().isForbidden());
        rename(A, room(A, B), "{\"name\":\"둘\"}").andExpect(status().isUnprocessableContent());
        open(A, "{\"user_ids\":[\"u_3\"],\"name\":\"둘\"}")
                .andExpect(status().isUnprocessableContent());
        open(A, "{\"user_ids\":[\"u_2\",\"u_3\"],\"name\":\" \"}")
                .andExpect(status().isUnprocessableContent());
    }

    @Test
    @DisplayName("참여자가 추가한 사람은 지난 글부터 읽고 같은 요청을 다시 보내도 한 번만 들어간다")
    void addsMembers() throws Exception {
        String channel = room(A, B, C);
        var old = send(A, channel, "들어오기 전 글");
        detail("u_4", channel).andExpect(status().isForbidden());

        for (int i = 0; i < 2; i++) {
            call(
                            post(DMS + "/" + channel + "/members"),
                            B,
                            Files.readString(EXAMPLES.resolve("add-members.request.json")))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.members.length()").value(4))
                    .andExpect(jsonPath("$.members[0].user_id").value(B));
        }
        assertThat(rooms("u_4")).containsExactly(channel);
        assertThat(read(messages("u_4", channel).andExpect(status().isOk())).at("/items/0"))
                .isEqualTo(old);
        send("u_4", channel, "들어온 사람의 글");
    }

    @Test
    @DisplayName("추가할 수 없는 사람이 섞이면 아무도 들어가지 않는다")
    void rejectsMembers() throws Exception {
        String channel = room(A, B, C);
        block("u_5", A);

        add(A, channel, "u_4", "u_5")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CANNOT_MESSAGE"));
        add(A, channel, "u_4", "u_none")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("USER_NOT_FOUND"));
        var eight = IntStream.rangeClosed(4, 11).mapToObj(n -> "u_" + n).toArray(String[]::new);
        add(B, channel, eight).andExpect(status().isUnprocessableContent());
        for (var others : List.of(new String[0], new String[] {A}, new String[] {"u_4", "u_4"})) {
            add(A, channel, others).andExpect(status().isUnprocessableContent());
        }
        for (var unknown : List.of(channel, "c_none")) {
            add("u_6", unknown, "u_4")
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        }
        add(A, room(A, B), C).andExpect(status().isUnprocessableContent());
        assertThat(memberIds(A, channel)).containsExactlyInAnyOrder(A, B, C);

        add(B, channel, "u_5").andExpect(status().isOk());
        assertThat(memberIds(A, channel)).as("추가하는 사람과의 차단만 본다").contains("u_5");
    }

    @Test
    @DisplayName("나가면 읽기와 쓰기가 막히고 쓴 글은 남으며 마지막 사람이 나가면 대화방과 글을 지운다")
    void leavesGroup() throws Exception {
        String channel = room(A, B, C);
        var mine = send(B, channel, "나갈 사람의 글");
        leave(B, channel).andExpect(status().isNoContent());

        assertThat(rooms(B)).isEmpty();
        assertDenied(B, channel, READ, ErrorCode.FORBIDDEN);
        assertDenied(B, channel, WRITE, ErrorCode.FORBIDDEN);
        messages(B, channel).andExpect(status().isForbidden());
        leave(B, channel).andExpect(status().isForbidden());
        assertThat(memberIds(A, channel)).containsExactlyInAnyOrder(A, C);
        assertThat(read(messages(A, channel)).at("/items/0")).isEqualTo(mine);

        add(A, channel, B).andExpect(status().isOk());
        assertThat(read(messages(B, channel)).at("/items/0")).isEqualTo(mine);

        String direct = room(A, B);
        leave(A, direct).andExpect(status().isUnprocessableContent());
        for (var member : List.of(B, C, A))
            leave(member, channel).andExpect(status().isNoContent());
        for (var table : List.of("channels", "messages", "channel_message_heads")) {
            assertThat(count(table, channel)).as(table).isZero();
        }
        assertThat(count("channels", direct)).isOne();
    }

    private int count(String table, String channel) {
        return db.sql("SELECT count(*) FROM " + table + " WHERE channel_id = ?")
                .param(channel)
                .query(Integer.class)
                .single();
    }

    private void together(Runnable... actions) throws Exception {
        var start = new CyclicBarrier(actions.length);
        try (var pool = Executors.newFixedThreadPool(actions.length)) {
            var calls =
                    java.util.Arrays.stream(actions)
                            .map(action ->
                                    pool.submit(() -> {
                                        start.await(5, TimeUnit.SECONDS);
                                        action.run();
                                        return true;
                                    }))
                            .toList();
            for (var call : calls) call.get(20, TimeUnit.SECONDS);
        }
    }

    @Test
    @DisplayName("마지막 두 사람이 동시에 나가도 빈 대화방이 남지 않는다")
    void concurrentLeave() throws Exception {
        for (int i = 0; i < 10; i++) {
            String channel = room(A, B, C);
            leave(C, channel);
            together(() -> dms.leave(A, channel), () -> dms.leave(B, channel));
            assertThat(count("channels", channel)).isZero();
        }
    }

    @Test
    @DisplayName("동시에 추가해도 열 명을 넘지 않는다")
    void concurrentAdd() throws Exception {
        for (int i = 0; i < 10; i++) {
            String channel = room(A, B, C, "u_4", "u_5", "u_6", "u_7", "u_8", "u_9");
            var rejected = new java.util.concurrent.atomic.AtomicInteger();
            Runnable[] adds =
                    List.of("u_10", "u_11").stream()
                            .<Runnable>map(user ->
                                    () -> {
                                        try {
                                            dms.addMembers(A, channel, List.of(user));
                                        } catch (ApiException e) {
                                            rejected.incrementAndGet();
                                        }
                                    })
                            .toArray(Runnable[]::new);
            together(adds);
            assertThat(rejected).hasValue(1);
            assertThat(memberIds(A, channel)).hasSize(10);
        }
    }

    @Test
    @DisplayName("1:1에 보낸 그룹 요청은 대화방 잠금을 기다리지 않고 거절한다")
    void rejectsDirectWithoutLock() throws Exception {
        String channel = room(A, B);
        try (var pool = Executors.newSingleThreadExecutor()) {
            var rejected =
                    transactions.execute(tx -> {
                        db.sql("SELECT 1 FROM channels WHERE channel_id = ? FOR UPDATE")
                                .param(channel)
                                .query(Integer.class)
                                .single();
                        var renaming =
                                pool.submit(() ->
                                        rename(A, channel, "{\"name\":\"둘\"}")
                                                .andReturn()
                                                .getResponse()
                                                .getStatus());
                        try {
                            return renaming.get(5, TimeUnit.SECONDS);
                        } catch (Exception e) {
                            throw new IllegalStateException(e);
                        }
                    });
            assertThat(rejected).isEqualTo(422);
        }
    }

    @Test
    @DisplayName("보내는 쪽이 저장을 마칠 때까지 나가기가 기다린다")
    void leaveWaitsForWriter() throws Exception {
        String channel = room(A, B, C);
        try (var pool = Executors.newSingleThreadExecutor()) {
            var leaving =
                    transactions.execute(tx -> {
                        try {
                            send(A, channel, "저장 중인 글");
                        } catch (Exception e) {
                            throw new IllegalStateException(e);
                        }
                        var waiting =
                                pool.submit(() -> {
                                    dms.leave(A, channel);
                                    return true;
                                });
                        assertThatThrownBy(() -> waiting.get(500, TimeUnit.MILLISECONDS))
                                .isInstanceOf(TimeoutException.class);
                        return waiting;
                    });
            assertThat(leaving.get(10, TimeUnit.SECONDS)).isTrue();
        }
        assertThat(read(messages(B, channel)).get("items").size()).isOne();
        assertDenied(A, channel, WRITE, ErrorCode.FORBIDDEN);
    }

    @Test
    @DisplayName("DM 하나의 알림만 끄고 켜며 그룹에서 나가면 설정도 지워진다")
    void mutesDm() throws Exception {
        String direct = room(A, B);
        String group = room(A, B, C);
        for (var channel : List.of(direct, group)) {
            notify(A, channel, "MUTE").andExpect(status().isOk());
        }
        assertThat(read(notify(A, direct, "MUTE")).get("muted_dms").size()).isEqualTo(2);
        notify(B, direct, "INHERIT")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.muted_dms.length()").value(0));
        notify(A, direct, "INHERIT")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.muted_dms[0]").value(group))
                .andExpect(jsonPath("$.muted_dms.length()").value(1));
        for (var mode : List.of("ALL", "MENTIONS", "OFF")) {
            notify(A, group, mode).andExpect(status().isUnprocessableContent());
        }
        notify("u_4", group, "MUTE").andExpect(status().isForbidden());

        leave(A, group);
        add(B, group, A);
        mvc.perform(get("/api/v1/me/notification-settings").session(login(A)))
                .andExpect(jsonPath("$.muted_dms.length()").value(0));
    }

    private ResultActions notify(String actor, String channel, String mode) throws Exception {
        return call(
                patch("/api/v1/me/notification-settings"),
                actor,
                json.writeValueAsString(Map.of("channel_id", channel, "mode", mode)));
    }
}
