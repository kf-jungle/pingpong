package com.pingpong.api.friend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@RecordApplicationEvents
@Import(TestcontainersConfiguration.class)
class FriendTests {
    private static final String REQUESTS = "/api/v1/friend-requests";
    private static final String FRIENDS = "/api/v1/friends";
    private static final Path EXAMPLES = Path.of("../contracts/friend");
    private static final String A = "u_1";
    private static final String B = "u_2";
    private static final String C = "u_3";

    @Autowired JdbcClient db;
    @Autowired ObjectMapper json;
    @Autowired FriendService friends;
    @Autowired ApplicationEvents events;
    @Autowired TransactionTemplate transactions;
    private MockMvc mvc;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired FilterChainProxy security) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        db.sql(
                        """
                        INSERT INTO users (user_id,nickname,tag) VALUES
                        ('u_1','민수','0427'), ('u_2','Emma','1183'), ('u_3','Emma','1184')
                        """)
                .update();
    }

    @AfterEach
    void cleanup() {
        db.sql("DELETE FROM users WHERE user_id IN (?,?,?)").params(A, B, C).update();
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

    private ResultActions send(String actor) throws Exception {
        return mvc.perform(
                post(REQUESTS)
                        .session(login(actor))
                        .contentType("application/json")
                        .content(Files.readString(EXAMPLES.resolve("send.request.json"))));
    }

    private String request() throws Exception {
        var response = send(A).andExpect(status().isCreated()).andReturn().getResponse();
        return json.readTree(response.getContentAsByteArray()).get("request_id").asString();
    }

    @Test
    @DisplayName("보낸 쪽과 받은 쪽에서 대기 요청을 확인하고 수신자만 수락할 수 있다")
    void requestAndAccept() throws Exception {
        mvc.perform(get(FRIENDS))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("LOGIN_REQUIRED"));
        var response = send(A).andExpect(status().isCreated()).andReturn().getResponse();
        var sent = json.readTree(response.getContentAsByteArray());
        String id = sent.get("request_id").asString();
        String created = sent.get("created_at").asString();
        assertThat(id).startsWith("fr_");
        for (var name : List.of("send.response.json", "requests.response.json")) {
            var expected =
                    Files.readString(EXAMPLES.resolve(name))
                            .replace("fr_1", id)
                            .replace("2026-12-30T12:00:00Z", created);
            var actual =
                    name.equals("send.response.json")
                            ? sent
                            : json.readTree(
                                    mvc.perform(get(REQUESTS).session(login(A)))
                                            .andExpect(status().isOk())
                                            .andReturn()
                                            .getResponse()
                                            .getContentAsByteArray());
            assertThat(actual).isEqualTo(json.readTree(expected));
        }
        mvc.perform(get(REQUESTS).session(login(B)))
                .andExpect(jsonPath("$.received[0].request_id").value(id));
        mvc.perform(get(REQUESTS).session(login(C))).andExpect(jsonPath("$.received").isEmpty());
        for (var actor : List.of(A, C)) {
            mvc.perform(post(REQUESTS + "/" + id + "/accept").session(login(actor)))
                    .andExpect(status().isNotFound());
            mvc.perform(post(REQUESTS + "/" + id + "/decline").session(login(actor)))
                    .andExpect(status().isNotFound());
        }
        mvc.perform(post(REQUESTS + "/" + id + "/accept").session(login(B)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user_id").value(A));
        mvc.perform(post(REQUESTS + "/" + id + "/accept").session(login(B)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        var list =
                mvc.perform(get(FRIENDS).session(login(A)))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse();
        assertThat(json.readTree(list.getContentAsByteArray()))
                .isEqualTo(json.readTree(EXAMPLES.resolve("friends.response.json").toFile()));
        mvc.perform(get(FRIENDS).session(login(B)))
                .andExpect(jsonPath("$.items[0].user_id").value(A));
        send(A).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ALREADY_FRIENDS"));
        mvc.perform(delete(FRIENDS + "/" + A).session(login(C))).andExpect(status().isNotFound());
        mvc.perform(delete(FRIENDS + "/" + A).session(login(B))).andExpect(status().isNoContent());
        for (var actor : List.of(A, B)) {
            mvc.perform(get(FRIENDS).session(login(actor)))
                    .andExpect(jsonPath("$.items").isEmpty());
        }
    }

    @Test
    @DisplayName("자기 요청은 거절하고 같은 방향은 기존 요청을 반환하며 거절 후 역방향은 자동 수락한다")
    void duplicateDeclineAndReverse() throws Exception {
        send(B).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CANNOT_MESSAGE"));
        var id = request();
        send(A).andExpect(status().isOk()).andExpect(jsonPath("$.request_id").value(id));
        mvc.perform(post(REQUESTS + "/" + id + "/decline").session(login(B)))
                .andExpect(status().isNoContent());
        assertThat(friends.requests(A).sent()).isEmpty();
        friends.send(B, new SendFriendRequest("민수", "0427"));
        var accepted = send(A).andExpect(status().isOk()).andReturn().getResponse();
        assertThat(json.readTree(accepted.getContentAsByteArray()))
                .isEqualTo(json.readTree(EXAMPLES.resolve("accepted.response.json").toFile()));
        assertThat(friends.requests(B).sent()).isEmpty();
        assertThat(friends.list(A)).hasSize(1);
    }

    @Test
    @DisplayName("동시에 교차 요청을 보내면 한 번 생성·수락하고 대기 행을 남기지 않는다")
    void concurrentCrossRequest() throws Exception {
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var forward =
                    pool.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        return friends.send(A, new SendFriendRequest("Emma", "1183"));
                    });
            var reverse =
                    pool.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        return friends.send(B, new SendFriendRequest("민수", "0427"));
                    });
            assertThat(
                            List.of(
                                    forward.get(10, TimeUnit.SECONDS).getClass(),
                                    reverse.get(10, TimeUnit.SECONDS).getClass()))
                    .containsExactlyInAnyOrder(
                            FriendService.Pending.class, FriendService.Accepted.class);
        }
        assertThat(friends.list(A)).hasSize(1);
        assertThat(friends.requests(A))
                .isEqualTo(new FriendRequestListResponse(List.of(), List.of()));
    }

    @Test
    @DisplayName("수락 중 롤백하면 대기 행이 복구되고 친구 관계는 남지 않는다")
    void rollback() throws Exception {
        var id = request();
        assertThat(events.stream(FriendService.Requested.class)).hasSize(1);
        transactions.executeWithoutResult(tx -> {
            friends.accept(B, id);
            tx.setRollbackOnly();
        });
        assertThat(events.stream(FriendService.Updated.class)).isEmpty();
        assertThat(friends.requests(B).received()).hasSize(1);
        assertThat(friends.list(A)).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"accept", "decline"})
    @DisplayName("동시 수락·수락과 거절의 경합은 한 건만 반영하고 뒤 요청은 404로 종료한다")
    void concurrentAnswers(String second) throws Exception {
        String path = REQUESTS + "/" + request() + "/";
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> answer(start, path + "accept"));
            var other = pool.submit(() -> answer(start, path + second));
            var statuses =
                    List.of(first.get(10, TimeUnit.SECONDS), other.get(10, TimeUnit.SECONDS));
            if (second.equals("decline") && statuses.contains(204)) {
                assertThat(statuses).containsExactlyInAnyOrder(204, 404);
                assertThat(friends.list(A)).isEmpty();
            } else {
                assertThat(statuses).containsExactlyInAnyOrder(200, 404);
                assertThat(friends.list(A)).hasSize(1);
            }
        }
        assertThat(friends.requests(A).sent()).isEmpty();
    }

    private int answer(CyclicBarrier start, String path) throws Exception {
        start.await(5, TimeUnit.SECONDS);
        return mvc.perform(post(path).session(login(B))).andReturn().getResponse().getStatus();
    }

    @Test
    @DisplayName("잘못된 닉네임의 널 문자는 조회 전에 거절한다")
    void rejectNulNickname() throws Exception {
        mvc.perform(
                        post(REQUESTS)
                                .session(login(A))
                                .contentType("application/json")
                                .content("{\"nickname\":\"Emma\\u0000\",\"tag\":\"1183\"}"))
                .andExpect(status().is(422))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    @DisplayName("식별번호가 맞지 않으면 이름이 같아도 요청이 생성되지 않는다")
    void missingTarget() throws Exception {
        mvc.perform(
                        post(REQUESTS)
                                .session(login(A))
                                .contentType("application/json")
                                .content("{\"nickname\":\"Emma\",\"tag\":\"9999\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("USER_NOT_FOUND"));
        assertThat(friends.requests(A).sent()).isEmpty();
    }

    @Test
    @DisplayName("동시에 같은 상대에게 보낸 요청은 하나만 생성되고 나머지는 같은 요청을 돌려준다")
    void simultaneousDuplicates() throws Exception {
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first =
                    pool.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        return send(A).andReturn().getResponse();
                    });
            start.await(5, TimeUnit.SECONDS);
            var other = send(A).andReturn().getResponse();
            var result = first.get(10, TimeUnit.SECONDS);
            assertThat(List.of(result.getStatus(), other.getStatus()))
                    .containsExactlyInAnyOrder(201, 200);
            assertThat(json.readTree(result.getContentAsByteArray()))
                    .isEqualTo(json.readTree(other.getContentAsByteArray()));
        }
        assertThat(friends.requests(A).sent()).hasSize(1);
        assertThat(friends.requests(B).received()).hasSize(1);
        assertThat(friends.list(A)).isEmpty();
    }
}
