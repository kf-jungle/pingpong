package com.pingpong.api.friend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.RepeatedTest;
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
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@RecordApplicationEvents
@Import(TestcontainersConfiguration.class)
class BlockTests {
    private static final String BLOCKS = "/api/v1/blocks";
    private static final String A = "u_1";
    private static final String B = "u_2";
    private static final SendFriendRequest TO_A = new SendFriendRequest("민수", "0427");
    private static final SendFriendRequest TO_B = new SendFriendRequest("Emma", "1183");

    @Autowired JdbcClient db;
    @Autowired ObjectMapper json;
    @Autowired FriendService friends;
    @Autowired BlockService blocks;
    @Autowired ApplicationEvents events;
    private MockMvc mvc;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired FilterChainProxy security) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        db.sql(
                        """
                        INSERT INTO users (user_id,nickname,tag) VALUES
                        ('u_1','민수','0427'), ('u_2','Emma','1183')
                        """)
                .update();
    }

    @AfterEach
    void cleanup() {
        db.sql("DELETE FROM users WHERE user_id IN (?,?)").params(A, B).update();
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

    private ResultActions request(String actor, SendFriendRequest target) throws Exception {
        return mvc.perform(
                post("/api/v1/friend-requests")
                        .session(login(actor))
                        .contentType("application/json")
                        .content(json.writeValueAsString(target)));
    }

    private String pendingId(String sender, SendFriendRequest target) {
        return ((FriendService.Pending) friends.send(sender, target)).request().requestId();
    }

    private void befriend() {
        friends.accept(B, pendingId(A, TO_B));
    }

    @Test
    @DisplayName("차단과 해제를 반복해도 성공하고 내가 차단한 사람만 목록에 보인다")
    void blockAndUnblock() throws Exception {
        for (int i = 0; i < 2; i++) {
            mvc.perform(put(BLOCKS + "/" + B).session(login(A)))
                    .andExpect(status().isNoContent())
                    .andExpect(content().string(""));
        }
        var mine =
                mvc.perform(get(BLOCKS).session(login(A)))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsByteArray();
        assertThat(json.readTree(mine))
                .isEqualTo(
                        json.readTree(
                                Files.readString(
                                        Path.of("../contracts/friend/blocks.response.json"))));
        mvc.perform(get(BLOCKS).session(login(B))).andExpect(jsonPath("$.items").isEmpty());

        for (int i = 0; i < 2; i++) {
            mvc.perform(delete(BLOCKS + "/" + B).session(login(A)))
                    .andExpect(status().isNoContent());
        }
        mvc.perform(get(BLOCKS).session(login(A))).andExpect(jsonPath("$.items").isEmpty());
    }

    @Test
    @DisplayName("없는 회원과 자신은 차단할 수 없다")
    void rejectsInvalidTarget() throws Exception {
        mvc.perform(put(BLOCKS + "/u_none").session(login(A)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("USER_NOT_FOUND"));
        mvc.perform(put(BLOCKS + "/" + A).session(login(A)))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    @DisplayName("차단하면 양쪽 친구 목록에서 사라지고 해제해도 되살아나지 않는다")
    void blockEndsFriendship() {
        befriend();
        blocks.block(A, B);

        assertThat(friends.list(A)).isEmpty();
        assertThat(friends.list(B)).isEmpty();
        // 상대에게는 친구를 삭제했을 때와 같은 알림 하나만 간다.
        assertThat(events.stream(FriendService.Updated.class).map(FriendService.Updated::state))
                .containsExactly("added", "removed");

        blocks.unblock(A, B);
        assertThat(friends.list(A)).isEmpty();
    }

    @Test
    @DisplayName("친구가 아니던 사람을 차단하면 상대에게 알림이 가지 않는다")
    void blockingStrangerIsSilent() {
        blocks.block(A, B);
        assertThat(events.stream(FriendService.Updated.class)).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {A, B})
    @DisplayName("대기 중인 요청은 어느 쪽이 차단해도 지워져 나중에 수락할 수 없다")
    void blockRemovesPendingRequest(String blocker) {
        var id = pendingId(A, TO_B);
        blocks.block(blocker, blocker.equals(A) ? B : A);

        assertThat(friends.requests(A).sent()).isEmpty();
        assertThat(friends.requests(B).received()).isEmpty();
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> friends.accept(B, id))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.NOT_FOUND));
    }

    @Test
    @DisplayName("차단 중에는 어느 쪽도 친구 요청을 보낼 수 없고 해제하면 바로 보낼 수 있다")
    void blockStopsFriendRequest() throws Exception {
        blocks.block(A, B);
        var byBlocker = request(A, TO_B).andExpect(status().isForbidden()).andReturn();
        var byBlocked = request(B, TO_A).andExpect(status().isForbidden()).andReturn();
        // 응답만 보고 누가 차단했는지 알 수 없어야 한다.
        assertThat(byBlocked.getResponse().getContentAsString())
                .isEqualTo(byBlocker.getResponse().getContentAsString())
                .contains("CANNOT_MESSAGE");

        blocks.unblock(A, B);
        request(B, TO_A).andExpect(status().isCreated());
    }

    @RepeatedTest(5)
    @DisplayName("차단과 수락이 겹쳐도 차단한 채로 친구가 되지 않는다")
    void concurrentBlockAndAccept() throws Exception {
        var id = pendingId(A, TO_B);
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var accepted =
                    pool.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        try {
                            friends.accept(B, id);
                        } catch (ApiException e) {
                            assertThat(e.errorCode()).isEqualTo(ErrorCode.NOT_FOUND);
                        }
                        return true;
                    });
            start.await(5, TimeUnit.SECONDS);
            blocks.block(A, B);
            assertThat(accepted.get(10, TimeUnit.SECONDS)).isTrue();
        }
        assertThat(friends.list(A)).isEmpty();
        assertThat(blocks.list(A)).hasSize(1);
    }
}
