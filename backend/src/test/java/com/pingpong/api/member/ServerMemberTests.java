package com.pingpong.api.member;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.nio.file.Path;
import java.util.List;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class ServerMemberTests {
    private static final String MEMBERS = "/api/v1/servers/s_1/members";
    private static final String ADMIN = MEMBERS + "/u_2/roles/admin";

    @Autowired JdbcClient db;
    @Autowired ServerAccess access;
    @Autowired ObjectMapper json;
    private MockMvc mvc;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired FilterChainProxy security) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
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
                        VALUES ('c_1', 's_1', '일반', 'text'), ('c_2', 's_2', '일반', 'text')
                        """)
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

    @Test
    @DisplayName("소유자가 관리자를 지정하고 회수하면 같은 세션과 재접속 모두 최신 권한으로 동작한다")
    void assignsAndRevokes() throws Exception {
        var owner = login("u_1");
        var member = login("u_2");
        access.requireManageChannel("u_1", "c_1");
        access.requireManageMember("u_1", "s_1", "u_2");
        forbidden(() -> access.requireManageChannel("u_2", "c_1"));
        mvc.perform(put(ADMIN).session(owner)).andExpect(status().isNoContent());
        mvc.perform(put(ADMIN).session(owner)).andExpect(status().isNoContent());
        var response =
                mvc.perform(get(MEMBERS).session(owner))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse();
        assertThat(json.readTree(response.getContentAsByteArray()))
                .isEqualTo(
                        json.readTree(Path.of("../contracts/member/list.response.json").toFile()));
        mvc.perform(get(MEMBERS).session(member))
                .andExpect(jsonPath("$.can_assign_admin").value(false))
                .andExpect(jsonPath("$.members[1].role").value("admin"));
        access.requireManageChannel("u_2", "c_1");
        access.requireManageMember("u_2", "s_1", "u_3");
        forbidden(() -> access.requireManageChannel("u_2", "c_2"));
        forbidden(() -> access.requireManageMember("u_2", "s_1", "u_1"));
        mvc.perform(delete(ADMIN).session(owner)).andExpect(status().isNoContent());
        mvc.perform(delete(ADMIN).session(owner)).andExpect(status().isNoContent());
        for (var session : List.of(member, login("u_2"))) {
            mvc.perform(get(MEMBERS).session(session))
                    .andExpect(jsonPath("$.members[1].role").value("member"));
        }
        forbidden(() -> access.requireManageChannel("u_2", "c_1"));
        forbidden(() -> access.requireManageMember("u_2", "s_1", "u_3"));
    }

    @Test
    @DisplayName("비로그인·비멤버·자기 승격·소유자 변경과 관리자의 역할 변경을 거절한다")
    void deniesEscalation() throws Exception {
        mvc.perform(get(MEMBERS))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("LOGIN_REQUIRED"));
        mvc.perform(get("/api/v1/servers/s_2/members").session(login("u_1")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(put(ADMIN).session(login("u_2"))).andExpect(status().isForbidden());
        mvc.perform(put(MEMBERS + "/u_1/roles/admin").session(login("u_1")))
                .andExpect(status().isForbidden());
        mvc.perform(put(ADMIN).session(login("u_1"))).andExpect(status().isNoContent());
        mvc.perform(put(MEMBERS + "/u_3/roles/admin").session(login("u_2")))
                .andExpect(status().isForbidden());
        mvc.perform(delete(ADMIN).session(login("u_2"))).andExpect(status().isForbidden());
        mvc.perform(put(MEMBERS + "/u_3/roles/admin").session(login("u_1")))
                .andExpect(status().isNoContent());
        forbidden(() -> access.requireManageMember("u_2", "s_1", "u_3"));
        mvc.perform(delete(MEMBERS + "/u_3/roles/admin").session(login("u_2")))
                .andExpect(status().isForbidden());
        access.requireManageChannel("u_3", "c_1");
    }

    @Test
    @DisplayName("서버 밖의 대상과 미지원 역할은 소유자에게만 없음으로 응답한다")
    void missingTargetOrRole() throws Exception {
        for (var path : List.of(MEMBERS + "/u_2/roles/owner", MEMBERS + "/absent/roles/admin")) {
            mvc.perform(put(path).session(login("u_1")))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("NOT_FOUND"));
            mvc.perform(delete(path).session(login("u_2"))).andExpect(status().isForbidden());
        }
    }

    @Test
    @DisplayName("탈퇴하고 다시 가입하면 관리자 권한이 복원되지 않는다")
    void removesRolesOnLeave() throws Exception {
        mvc.perform(put(ADMIN).session(login("u_1"))).andExpect(status().isNoContent());
        db.sql("DELETE FROM server_members WHERE server_id = 's_1' AND user_id = 'u_2'").update();
        db.sql("INSERT INTO server_members (server_id, user_id) VALUES ('s_1','u_2')").update();
        forbidden(() -> access.requireManageChannel("u_2", "c_1"));
    }

    private void forbidden(Runnable action) {
        assertThatThrownBy(action::run)
                .isInstanceOfSatisfying(
                        ApiException.class,
                        error -> assertThat(error.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    }
}
