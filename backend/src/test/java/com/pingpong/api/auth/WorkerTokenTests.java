package com.pingpong.api.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = "VOICE_CLONE_WORKER_TOKEN=" + WorkerTokenTests.TOKEN)
class WorkerTokenTests {
    static final String TOKEN = "test-only-internal-worker-token-1234";
    private static final String BEARER = "Bearer " + TOKEN;
    private MockMvc mvc;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired FilterChainProxy security) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(
            strings = {
                "/internal/ai-events",
                "/internal/voice-commands",
                "/internal/voice-clones/check",
                "/internal/voice-clones/reference"
            })
    @DisplayName("워커 토큰이 맞아야 내부 API의 본문 검증까지 도달한다")
    void requiresWorkerToken(String path) throws Exception {
        mvc.perform(post(path)).andExpect(status().isUnauthorized());
        mvc.perform(post(path).header("Authorization", BEARER + "x"))
                .andExpect(status().isUnauthorized());
        mvc.perform(post(path).header("Authorization", BEARER)).andExpect(status().is(422));
    }

    @Test
    @DisplayName("새 내부 경로와 다른 HTTP 메서드에도 같은 인증을 적용한다")
    void coversAllInternalPaths() throws Exception {
        mvc.perform(get("/internal/new/status")).andExpect(status().isUnauthorized());
        mvc.perform(get("/internal/new/status").header("Authorization", BEARER))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("헤더가 중복되거나 Bearer 형식이 아니면 거부한다")
    void rejectsAmbiguousHeaders() throws Exception {
        mvc.perform(
                        post("/internal/voice-clones/check")
                                .header("Authorization", BEARER, "Bearer wrong"))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/internal/ai-events").header("Authorization", TOKEN))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("워커 토큰이 맞아도 다른 사이트에서 보낸 쓰기 요청은 막는다")
    void rejectsCrossSiteWrites() throws Exception {
        mvc.perform(
                        post("/internal/ai-events")
                                .header("Authorization", BEARER)
                                .header("Sec-Fetch-Site", "cross-site"))
                .andExpect(status().isForbidden());
    }

    @ParameterizedTest
    @ValueSource(
            strings = {"", "                                ", "1234567890123456789012345678901"})
    @DisplayName("설정이 비었거나 32자 미만이면 헤더 값이 같아도 거부한다")
    void rejectsInvalidConfiguration(String token) {
        var request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + token);
        assertThat(SecurityConfig.validWorkerToken(token, request)).isFalse();
    }

    @Test
    @DisplayName("유효한 방 토큰으로 내부 API에 접근할 수 없다")
    void rejectsRoomToken(@Autowired RoomTokenService roomTokens) throws Exception {
        var token = roomTokens.issueTokens("worker-test", "p1").roomToken();
        try {
            mvc.perform(post("/internal/ai-events").header("Authorization", "Bearer " + token))
                    .andExpect(status().isUnauthorized());
        } finally {
            roomTokens.revoke("worker-test", "p1");
        }
    }

    @Test
    @DisplayName("로그인 세션과 워커 토큰은 서로 대신할 수 없다")
    void separatesSessionAndWorker(@Autowired JdbcTemplate db) throws Exception {
        // 서버는 세션의 회원이 실제로 있는지도 확인한다.
        db.update(
                """
                INSERT INTO users (user_id, nickname, tag) VALUES ('test-user', '워커시험', '0001')
                ON CONFLICT DO NOTHING
                """);
        var session = new MockHttpSession();
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        "test-user", null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
        mvc.perform(get("/private-test").session(session)).andExpect(status().isNotFound());
        mvc.perform(post("/internal/ai-events").session(session))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/private-test").header("Authorization", BEARER))
                .andExpect(status().isUnauthorized());
        mvc.perform(
                        get("/api/v1/rooms/r1/participants/me/voice-sample")
                                .header("Authorization", BEARER))
                .andExpect(status().isUnauthorized());
    }
}
