package com.pingpong.api.member;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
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
import java.nio.file.Files;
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
    private static final String ROLES = "/api/v1/servers/s_1/roles";
    private static final Path EXAMPLES = Path.of("../contracts/member");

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

    private String createRole(String body) throws Exception {
        var response =
                mvc.perform(
                                post(ROLES)
                                        .session(login("u_1"))
                                        .contentType("application/json")
                                        .content(body))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse();
        return json.readTree(response.getContentAsByteArray()).required("role_id").asString();
    }

    @Test
    @DisplayName("겸임 권한은 합산하고 순위 변경·회수·삭제를 다음 관리 요청부터 반영한다")
    void combinesRolesAndChecksRank() throws Exception {
        var owner = login("u_1");
        var member = login("u_2");
        var expected = json.readTree(EXAMPLES.resolve("roles.response.json").toFile());
        String first = createRole(Files.readString(EXAMPLES.resolve("role.create.request.json")));
        var secondBody = expected.get("roles").get(1).asObject().deepCopy();
        secondBody.remove("role_id");
        secondBody.remove("position");
        String second = createRole(secondBody.toString());
        var roles = expected.get("roles");
        roles.get(0).asObject().put("role_id", first);
        roles.get(1).asObject().put("role_id", second);
        var list = mvc.perform(get(ROLES).session(member)).andExpect(status().isOk()).andReturn();
        assertThat(json.readTree(list.getResponse().getContentAsByteArray())).isEqualTo(expected);

        String actor = MEMBERS + "/u_2/roles/";
        String target = MEMBERS + "/u_3/roles/";
        mvc.perform(put(actor + first).session(owner)).andExpect(status().isNoContent());
        mvc.perform(put(target + second).session(owner)).andExpect(status().isNoContent());
        access.requireManageMember("u_2", "s_1", "u_3");
        forbidden(() -> access.requireManageChannel("u_2", "c_1"));
        mvc.perform(
                        patch(ROLES + "/" + second)
                                .session(owner)
                                .contentType("application/json")
                                .content(
                                        Files.readString(
                                                EXAMPLES.resolve("role.update.request.json"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.position").value(1));
        forbidden(() -> access.requireManageMember("u_2", "s_1", "u_3"));
        mvc.perform(put(actor + second).session(owner)).andExpect(status().isNoContent());
        forbidden(() -> access.requireManageMember("u_2", "s_1", "u_3"));
        access.requireManageChannel("u_2", "c_1");
        forbidden(() -> access.requireManageChannel("u_2", "c_2"));
        mvc.perform(get(MEMBERS).session(member))
                .andExpect(jsonPath("$.members[1].role").value("member"))
                .andExpect(jsonPath("$.members[1].role_ids[0]").value(second))
                .andExpect(jsonPath("$.members[1].role_ids[1]").value(first));
        mvc.perform(delete(target + second).session(owner)).andExpect(status().isNoContent());
        access.requireManageMember("u_2", "s_1", "u_3");
        mvc.perform(delete(actor + first).session(owner)).andExpect(status().isNoContent());
        forbidden(() -> access.requireManageMember("u_2", "s_1", "u_3"));
        access.requireManageChannel("u_2", "c_1");
        mvc.perform(delete(ROLES + "/" + second).session(owner)).andExpect(status().isNoContent());
        forbidden(() -> access.requireManageChannel("u_2", "c_1"));
        mvc.perform(get(MEMBERS).session(member))
                .andExpect(jsonPath("$.members[1].role_ids").isEmpty());
        mvc.perform(get(ROLES).session(member))
                .andExpect(jsonPath("$.roles[0].position").value(1))
                .andExpect(jsonPath("$.roles[0].role_id").value(first));
    }

    @Test
    @DisplayName("다른 서버 배정과 관리자·본인의 역할 변경을 막고 재가입 시 배정을 복원하지 않는다")
    void isolatesCustomRoles() throws Exception {
        var owner = login("u_1");
        String body = Files.readString(EXAMPLES.resolve("role.create.request.json"));
        String id = createRole(body);
        String path = MEMBERS + "/u_2/roles/" + id;
        mvc.perform(get(ROLES)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/servers/s_2/roles").session(owner))
                .andExpect(status().isForbidden());
        mvc.perform(put(MEMBERS + "/u_1/roles/" + id).session(owner))
                .andExpect(status().isForbidden());
        mvc.perform(put("/api/v1/servers/s_2/members/u_2/roles/" + id).session(login("u_3")))
                .andExpect(status().isNotFound());
        mvc.perform(put(ADMIN).session(owner)).andExpect(status().isNoContent());
        var admin = login("u_2");
        mvc.perform(post(ROLES).session(admin).contentType("application/json").content(body))
                .andExpect(status().isForbidden());
        mvc.perform(delete(ROLES + "/" + id).session(admin)).andExpect(status().isForbidden());
        mvc.perform(put(MEMBERS + "/u_3/roles/" + id).session(admin))
                .andExpect(status().isForbidden());
        mvc.perform(put(path).session(owner)).andExpect(status().isNoContent());
        mvc.perform(delete(ADMIN).session(owner)).andExpect(status().isNoContent());
        access.requireManageMember("u_2", "s_1", "u_3");
        forbidden(() -> access.requireManageChannel("u_2", "c_1"));
        db.sql("DELETE FROM server_members WHERE server_id = 's_1' AND user_id = 'u_2'").update();
        db.sql("INSERT INTO server_members (server_id, user_id) VALUES ('s_1','u_2')").update();
        forbidden(() -> access.requireManageMember("u_2", "s_1", "u_3"));
    }

    @Test
    @DisplayName("잘못된 수정은 기존 값을 유지하고 올바른 이름과 색상은 함께 저장한다")
    void validatesRoleUpdates() throws Exception {
        String id = createRole(Files.readString(EXAMPLES.resolve("role.create.request.json")));
        var owner = login("u_1");
        for (String body :
                List.of(
                        """
                        {"name":"   "}
                        """,
                        """
                        {"color":"#xyz"}
                        """,
                        """
                        {"position":2,"name":"오류"}
                        """)) {
            mvc.perform(
                            patch(ROLES + "/" + id)
                                    .session(owner)
                                    .contentType("application/json")
                                    .content(body))
                    .andExpect(status().is(422))
                    .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        }
        mvc.perform(get(ROLES).session(owner)).andExpect(jsonPath("$.roles[0].name").value("운영진"));
        mvc.perform(
                        patch(ROLES + "/" + id)
                                .session(owner)
                                .contentType("application/json")
                                .content(
                                        """
                                        {"name":"  부길드장  ","color":"#123456"}
                                        """))
                .andExpect(status().isOk());
        mvc.perform(get(ROLES).session(owner))
                .andExpect(jsonPath("$.roles[0].name").value("부길드장"))
                .andExpect(jsonPath("$.roles[0].color").value("#123456"))
                .andExpect(jsonPath("$.roles[0].manage_members").value(true));
    }

    @Test
    @DisplayName("첫 역할을 맨 아래로 옮기고 중간 역할을 지우면 남은 순위에 빈칸이 없다")
    void reordersAndCompacts() throws Exception {
        var owner = login("u_1");
        String body = Files.readString(EXAMPLES.resolve("role.create.request.json"));
        String first = createRole(body);
        String second = createRole(body.replace("운영진", "부길드장"));
        String third = createRole(body.replace("운영진", "공격대장"));
        mvc.perform(
                        patch(ROLES + "/" + first)
                                .session(owner)
                                .contentType("application/json")
                                .content("{\"position\":3}"))
                .andExpect(status().isOk());
        mvc.perform(get(ROLES).session(owner))
                .andExpect(jsonPath("$.roles[0].role_id").value(second))
                .andExpect(jsonPath("$.roles[1].role_id").value(third))
                .andExpect(jsonPath("$.roles[2].role_id").value(first));
        mvc.perform(delete(ROLES + "/" + third).session(owner)).andExpect(status().isNoContent());
        mvc.perform(get(ROLES).session(owner))
                .andExpect(jsonPath("$.roles.length()").value(2))
                .andExpect(jsonPath("$.roles[0].role_id").value(second))
                .andExpect(jsonPath("$.roles[0].position").value(1))
                .andExpect(jsonPath("$.roles[1].role_id").value(first))
                .andExpect(jsonPath("$.roles[1].position").value(2));
    }

    @Test
    @DisplayName("멤버 관리 권한으로 역할을 변경하거나 관리자를 관리할 수 없다")
    void limitsDelegatedManagement() throws Exception {
        var owner = login("u_1");
        var member = login("u_3");
        String id = createRole(Files.readString(EXAMPLES.resolve("role.create.request.json")));
        mvc.perform(put(MEMBERS + "/u_3/roles/" + id).session(owner))
                .andExpect(status().isNoContent());
        access.requireManageMember("u_3", "s_1", "u_2");
        mvc.perform(put(MEMBERS + "/u_2/roles/" + id).session(member))
                .andExpect(status().isForbidden());
        String change = "{\"manage_channels\":true}";
        mvc.perform(
                        patch(ROLES + "/" + id)
                                .session(member)
                                .contentType("application/json")
                                .content(change))
                .andExpect(status().isForbidden());
        forbidden(() -> access.requireManageChannel("u_3", "c_1"));
        mvc.perform(
                        patch(ROLES + "/" + id)
                                .session(owner)
                                .contentType("application/json")
                                .content(change))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.manage_members").value(true))
                .andExpect(jsonPath("$.manage_channels").value(true));
        access.requireManageChannel("u_3", "c_1");
        access.requireManageMember("u_3", "s_1", "u_2");
        mvc.perform(put(ADMIN).session(owner)).andExpect(status().isNoContent());
        forbidden(() -> access.requireManageMember("u_3", "s_1", "u_2"));
    }

    @Test
    @DisplayName("메시지 관리 위임은 소유자만 조회·변경하고 다른 위임과 생략한 값을 보존한다")
    void messagePermission() throws Exception {
        var owner = login("u_1");
        var member = login("u_2");
        var body =
                json.readTree(Files.readString(EXAMPLES.resolve("role.create.request.json")))
                        .asObject();
        body.put("manage_messages", true);
        String id = createRole(body.toString());
        String url = ROLES + "/" + id;
        db.sql("INSERT INTO server_role_delegations VALUES ('s_1', ?, 'moderate_members')")
                .param(id)
                .update();
        mvc.perform(get(ROLES).session(owner))
                .andExpect(jsonPath("$.roles[0].manage_messages").value(true));
        mvc.perform(get(ROLES).session(member))
                .andExpect(jsonPath("$.roles[0].manage_messages").doesNotExist());
        String disable = "{\"manage_messages\":false}";
        mvc.perform(patch(url).session(member).contentType("application/json").content(disable))
                .andExpect(status().isForbidden());
        for (String bad : List.of("null", "1", "\"true\"")) {
            mvc.perform(
                            patch(url)
                                    .session(owner)
                                    .contentType("application/json")
                                    .content("{\"manage_messages\":" + bad + "}"))
                    .andExpect(status().isUnprocessableContent());
        }
        mvc.perform(
                        patch(url)
                                .session(owner)
                                .contentType("application/json")
                                .content("{\"name\":\"수정\"}"))
                .andExpect(jsonPath("$.manage_messages").value(true));
        mvc.perform(patch(url).session(owner).contentType("application/json").content(disable))
                .andExpect(jsonPath("$.manage_messages").value(false));
        assertThat(
                        db.sql(
                                        "SELECT action FROM server_role_delegations WHERE server_id='s_1' AND role_id=?")
                                .param(id)
                                .query(String.class)
                                .list())
                .containsExactly("moderate_members");
    }

    @Test
    @DisplayName("용어집 권한을 모르는 이전 화면이 역할을 만들면 그 권한은 끈 채로 만든다")
    void createsRoleWithoutGlossaryPermission() throws Exception {
        var body =
                json.readTree(Files.readString(EXAMPLES.resolve("role.create.request.json")))
                        .asObject();
        body.remove("manage_glossary");
        body.remove("manage_messages");
        createRole(body.toString());
        mvc.perform(get(ROLES).session(login("u_1")))
                .andExpect(jsonPath("$.roles[0].manage_glossary").value(false))
                .andExpect(jsonPath("$.roles[0].manage_messages").value(false));

        body.remove("manage_channels");
        mvc.perform(
                        post(ROLES)
                                .session(login("u_1"))
                                .contentType("application/json")
                                .content(body.toString()))
                .andExpect(status().isUnprocessableContent());
    }

    @Test
    @DisplayName("기존 채널 관리 권한만으로는 카테고리나 새 채널을 만들 수 없다")
    void channelManagementDoesNotGrantCreation() throws Exception {
        var member = login("u_2");
        String server = "/api/v1/servers/s_1";
        String id =
                createRole(
                        """
                        {"name":"채널 담당","color":"#168268","manage_members":false,"manage_channels":true,"create_invites":false,"manage_glossary":false}
                        """);
        mvc.perform(put(MEMBERS + "/u_2/roles/" + id).session(login("u_1")))
                .andExpect(status().isNoContent());
        access.requireManageChannel("u_2", "c_1");
        mvc.perform(get(server).session(member))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.can_create_channel").value(false))
                .andExpect(jsonPath("$.can_manage_channels").value(true));
        mvc.perform(
                        post(server + "/categories")
                                .session(member)
                                .contentType("application/json")
                                .content("{\"name\":\"게임\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(
                        post(server + "/channels")
                                .session(member)
                                .contentType("application/json")
                                .content("{\"name\":\"모집\",\"type\":\"text\"}"))
                .andExpect(status().isForbidden());
    }

    private void forbidden(Runnable action) {
        assertThatThrownBy(action::run)
                .isInstanceOfSatisfying(
                        ApiException.class,
                        error -> assertThat(error.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    }
}
