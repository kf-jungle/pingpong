package com.pingpong.api.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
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
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** 민수(u_1)의 서버 s_1에 Emma(u_2)가 들어와 있고, 지우(u_3)는 자기 서버 s_2에만 있다. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class ServerServiceTests {
    private static final String SERVERS = "/api/v1/servers";

    @Autowired JdbcClient db;
    @Autowired ObjectMapper json;
    private MockMvc mvc;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired FilterChainProxy security) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        db.sql(
                        """
                        INSERT INTO users (user_id, nickname, tag)
                        VALUES ('u_1', '민수', '0427'), ('u_2', 'Emma', '1183'), ('u_3', '지우', '0003')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO servers (server_id, name, owner_user_id)
                        VALUES ('s_1', '새벽 스쿼드', 'u_1'), ('s_2', '다른 서버', 'u_3')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO server_members (server_id, user_id)
                        VALUES ('s_1', 'u_2'), ('s_1', 'u_1'), ('s_2', 'u_3')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO channel_categories (category_id, server_id, name)
                        VALUES ('cat_1', 's_1', '배틀그라운드'), ('cat_2', 's_2', '다른 카테고리')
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

    private static String contract(String name) throws Exception {
        return Files.readString(Path.of("../contracts/server/" + name + ".json"));
    }

    private ResultActions create(String user, String path, String body) throws Exception {
        return mvc.perform(
                post(SERVERS + path)
                        .session(login(user))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body));
    }

    private JsonNode read(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsByteArray());
    }

    private JsonNode detail(String user, String server) throws Exception {
        return read(
                mvc.perform(get(SERVERS + "/" + server).session(login(user)))
                        .andExpect(status().isOk()));
    }

    /** 새로 만든 ID는 매번 달라 예시의 ID로 바꾼 뒤 비교한다. */
    private void matches(JsonNode actual, String idField, String contract) throws Exception {
        var expected = json.readTree(contract(contract));
        assertThat(actual.get(idField).asString()).isNotBlank();
        ((ObjectNode) actual).set(idField, expected.get(idField));
        assertThat(actual).isEqualTo(expected);
    }

    private long count(String table) {
        return db.sql("SELECT count(*) FROM " + table).query(Long.class).single();
    }

    private long countIn(String table, String server) {
        return db.sql("SELECT count(*) FROM " + table + " WHERE server_id = :server")
                .param("server", server)
                .query(Long.class)
                .single();
    }

    @ParameterizedTest
    @DisplayName("고른 템플릿의 카테고리와 채널이 정한 순서대로 생기고 만든 사람이 소유자가 된다")
    @CsvSource(
            delimiter = '|',
            textBlock =
                    """
                    empty     | ''             | ''
                    friends   | ''             | 일반:text:, 로비:voice:
                    community | 안내, 라운지, 파티 | 공지:announcement:안내, 일반:text:라운지, 로비:voice:라운지, 파티 모집:text:파티, 파티 1:voice:파티
                    """)
    void createsFromTemplate(String template, String categories, String channels) throws Exception {
        var body = "{\"name\":\" 새 서버 \",\"template\":\"" + template + "\"}";
        var created = read(create("u_2", "", body).andExpect(status().isCreated()));
        // 소유자가 명단에 없으면 커밋할 때 실패한다. 이 테스트는 커밋하지 않으므로 지금 검사하게 한다.
        db.sql("SET CONSTRAINTS ALL IMMEDIATE").update();

        assertThat(created.get("name").asString()).isEqualTo("새 서버");
        assertThat(created.get("owner_user_id").asString()).isEqualTo("u_2");
        var detail = detail("u_2", created.get("server_id").asString());
        assertThat(detail.get("server")).isEqualTo(created);
        assertThat(detail.get("members").findValuesAsString("user_id")).containsExactly("u_2");
        assertThat(String.join(", ", detail.get("categories").findValuesAsString("name")))
                .isEqualTo(categories);
        var names = new HashMap<String, String>();
        detail.get("categories")
                .forEach(c -> names.put(c.get("category_id").asString(), c.get("name").asString()));
        var actual = new ArrayList<String>();
        detail.get("channels")
                .forEach(c ->
                        actual.add(
                                c.get("name").asString()
                                        + ":"
                                        + c.get("type").asString()
                                        + ":"
                                        + names.getOrDefault(
                                                c.get("category_id").asString(""), "")));
        assertThat(String.join(", ", actual)).isEqualTo(channels);
    }

    @Test
    @DisplayName("서버를 복사하면 카테고리와 채널만 같은 순서로 생기고 대화, 멤버, 초대, 역할은 따라오지 않는다")
    void copiesOnlyStructure() throws Exception {
        db.sql("UPDATE servers SET game = 'pubg', visibility = 'public' WHERE server_id = 's_1'")
                .update();
        // 이름이나 ID가 아니라 만든 순서를 따르는지 보려고 시각을 거꾸로 넣는다.
        db.sql(
                        """
                        INSERT INTO channel_categories (category_id, server_id, name, created_at)
                        VALUES ('cat_0', 's_1', '빈 카테고리', now() + interval '1 hour')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO channels (channel_id, server_id, category_id, name, type, created_at)
                        VALUES ('c_3', 's_1', 'cat_1', '모집', 'text', now()),
                               ('c_2', 's_1', NULL, '공지', 'announcement', now() + interval '1 hour'),
                               ('c_1', 's_1', 'cat_1', '음성 1', 'voice', now() + interval '2 hours')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO server_member_roles (server_id, user_id, role_id)
                        VALUES ('s_1', 'u_2', 'admin')
                        """)
                .update();
        db.sql(
                        "INSERT INTO server_invites (code, server_id, created_by) VALUES ('code1', 's_1', 'u_1')")
                .update();
        db.sql(
                        """
                        INSERT INTO messages (channel_id, channel_seq, author_id, client_message_id, body, lang)
                        VALUES ('c_3', 1, 'u_2', 'm1', '안녕', 'ko')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO channel_permission_settings (server_id, channel_id, is_private)
                        VALUES ('s_1', 'c_3', true), ('s_1', 'c_2', false)
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO channel_permission_grants
                            (server_id, channel_id, action, allowed, administrator, user_id)
                        VALUES ('s_1', 'c_3', 'read', true, false, 'u_2')
                        """)
                .update();
        db.sql(
                        """
                        UPDATE servers SET rules = '원본 규칙', rules_version = 1, welcome_channel_id = 'c_3'
                        WHERE server_id = 's_1'
                        """)
                .update();
        var before = detail("u_1", "s_1");

        var copied = create("u_1", "/s_1/clone", contract("clone.request"));
        var server = read(copied.andExpect(status().isCreated()));
        db.sql("SET CONSTRAINTS ALL IMMEDIATE").update();

        var id = server.get("server_id").asString();
        var detail = detail("u_1", id);
        assertThat(detail.get("server")).isEqualTo(server);
        assertThat(detail.get("categories").findValuesAsString("name"))
                .containsExactly("배틀그라운드", "빈 카테고리");
        var category = detail.get("categories").get(0).get("category_id").asString();
        assertThat(category).isNotEqualTo("cat_1");
        var channels = new ArrayList<String>();
        detail.get("channels")
                .forEach(c ->
                        channels.add(
                                c.get("name").asString()
                                        + ":"
                                        + c.get("type").asString()
                                        + ":"
                                        + category.equals(c.get("category_id").asString(""))));
        assertThat(channels)
                .containsExactly("모집:text:true", "공지:announcement:false", "음성 1:voice:true");
        assertThat(detail.get("members").findValuesAsString("user_id")).containsExactly("u_1");
        for (var table : List.of("server_invites", "server_member_roles", "server_custom_roles")) {
            assertThat(countIn(table, id)).isZero();
        }
        assertThat(count("messages")).isEqualTo(1);
        assertThat(detail.at("/onboarding/rules").isNull()).isTrue();
        assertThat(detail.at("/onboarding/welcome_channel_id").isNull()).isTrue();
        // 비공개 채널은 허용한 사람 없이 비공개로만 남아 소유자만 본다. 일반 채널의 설정은 복사하지 않는다.
        assertThat(
                        db.sql(
                                        """
                                        SELECT c.name || ':' || p.is_private
                                        FROM channel_permission_settings p JOIN channels c USING (channel_id)
                                        WHERE p.server_id = ?
                                        """)
                                .param(id)
                                .query(String.class)
                                .list())
                .containsExactly("모집:true");
        assertThat(countIn("channel_permission_grants", id)).isZero();
        // 공개 범위와 대표 게임은 새 서버의 기본값이다.
        matches(server, "server_id", "clone.response");

        // 복사본을 바꿔도 원본은 그대로다.
        create(
                        "u_1",
                        "/" + id + "/channels",
                        contract("channel.request").replace("cat_1", category))
                .andExpect(status().isCreated());
        assertThat(detail("u_1", "s_1")).isEqualTo(before);
    }

    @Test
    @DisplayName("서버 복사는 소유자만 하고 이름 규칙을 어기면 아무것도 만들지 않는다")
    void onlyOwnerCopies() throws Exception {
        db.sql(
                        """
                        INSERT INTO server_member_roles (server_id, user_id, role_id)
                        VALUES ('s_1', 'u_2', 'admin')
                        """)
                .update();
        var servers = count("servers");
        // 비공개 채널의 이름이 드러나지 않게 관리자도 복사하지 못한다.
        for (var user : List.of("u_2", "u_3")) {
            create(user, "/s_1/clone", contract("clone.request"))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        }
        create("u_1", "/s_absent/clone", contract("clone.request"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        for (var body :
                List.of("{}", "{\"name\":\"  \"}", "{\"name\":\"" + "가".repeat(27) + "\"}")) {
            create("u_1", "/s_1/clone", body)
                    .andExpect(status().isUnprocessableContent())
                    .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        }
        assertThat(count("servers")).isEqualTo(servers);
    }

    @Test
    @DisplayName("서버, 카테고리, 채널을 만들면 예시와 같은 형식으로 응답한다")
    void createResponsesMatchContracts() throws Exception {
        var server = create("u_1", "", contract("create.request")).andExpect(status().isCreated());
        matches(read(server), "server_id", "create.response");
        var category =
                create("u_1", "/s_1/categories", contract("category.request"))
                        .andExpect(status().isCreated());
        matches(read(category), "category_id", "category.response");
        var channel =
                create("u_1", "/s_1/channels", contract("channel.request"))
                        .andExpect(status().isCreated());
        matches(read(channel), "channel_id", "channel.response");
    }

    @Test
    @DisplayName("가입한 서버만 목록에 나오고 멤버는 전체 구성을 본다")
    void listsAndReads() throws Exception {
        // 시각이 같으면 ID 순서로 보인다.
        db.sql(
                        """
                        INSERT INTO channels (channel_id, server_id, category_id, name, type)
                        VALUES ('c_1', 's_1', 'cat_1', '모집', 'text'),
                               ('c_2', 's_1', 'cat_1', '음성 1', 'voice'),
                               ('c_3', 's_1', NULL, '공지', 'announcement')
                        """)
                .update();
        db.sql("UPDATE servers SET rules = ?, rules_version = 2 WHERE server_id = 's_1'")
                .param("팀원을 존중하고 개인 정보를 공유하지 마세요.")
                .update();
        db.sql("UPDATE server_members SET seen_rules_version = 2 WHERE server_id = 's_1'").update();
        db.sql(
                        "UPDATE servers SET welcome_channel_id = 'c_1', welcome_text = ? WHERE server_id = 's_1'")
                .param("편하게 인사하고 파티를 찾아 보세요!")
                .update();
        for (var user : List.of("u_1", "u_2")) {
            var list = mvc.perform(get(SERVERS).session(login(user))).andExpect(status().isOk());
            assertThat(read(list)).isEqualTo(json.readTree(contract("list.response")));
            var expected = (ObjectNode) json.readTree(contract("detail.response"));
            expected.put("can_create_channel", user.equals("u_1"));
            expected.put("can_manage_channels", user.equals("u_1"));
            if (user.equals("u_2")) {
                ((ObjectNode) expected.get("onboarding"))
                        .put("can_edit", false)
                        .putNull("welcome_channel_id")
                        .putNull("welcome_text");
            }
            assertThat(detail(user, "s_1")).isEqualTo(expected);
        }
    }

    @Test
    @DisplayName("로그인하지 않았거나 서버 밖에 있으면 거절하고 없는 서버도 똑같이 답한다")
    void hidesFromOutsiders() throws Exception {
        for (var path : List.of("", "/s_1")) {
            mvc.perform(get(SERVERS + path))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("LOGIN_REQUIRED"));
        }
        for (var path : List.of("/s_1", "/s_absent")) {
            mvc.perform(get(SERVERS + path).session(login("u_3")))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        }
    }

    @Test
    @DisplayName("관리자와 서버 밖의 사람은 카테고리와 채널을 만들지 못한다")
    void onlyOwnerCreates() throws Exception {
        db.sql(
                        """
                        INSERT INTO server_member_roles (server_id, user_id, role_id)
                        VALUES ('s_1', 'u_2', 'admin')
                        """)
                .update();
        var categories = count("channel_categories");
        var channels = count("channels");
        for (var user : List.of("u_2", "u_3")) {
            create(user, "/s_1/categories", contract("category.request"))
                    .andExpect(status().isForbidden());
            create(user, "/s_1/channels", contract("channel.request"))
                    .andExpect(status().isForbidden());
        }
        assertThat(count("channel_categories")).isEqualTo(categories);
        assertThat(count("channels")).isEqualTo(channels);
    }

    @ParameterizedTest
    @ValueSource(strings = {"cat_2", "cat_absent"})
    @DisplayName("다른 서버의 카테고리나 없는 카테고리에는 채널을 넣지 못한다")
    void rejectsForeignCategory(String category) throws Exception {
        create(
                        "u_1",
                        "/s_1/channels",
                        "{\"name\":\"모집\",\"type\":\"text\",\"category_id\":\"" + category + "\"}")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    @DisplayName("비었거나 26자를 넘는 이름, 모르는 템플릿과 채널 종류는 만들지 않는다")
    void rejectsInvalidInput() throws Exception {
        var servers = count("servers");
        var longest = "가".repeat(26);
        for (var name : List.of("", "   ", longest + "가")) {
            create("u_1", "", "{\"name\":\"" + name + "\"}")
                    .andExpect(status().isUnprocessableContent())
                    .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
            create("u_1", "/s_1/categories", "{\"name\":\"" + name + "\"}")
                    .andExpect(status().isUnprocessableContent());
            create("u_1", "/s_1/channels", "{\"name\":\"" + name + "\",\"type\":\"text\"}")
                    .andExpect(status().isUnprocessableContent());
        }
        create("u_1", "", "{\"name\":\"서버\",\"template\":\"guild\"}")
                .andExpect(status().isUnprocessableContent());
        create("u_1", "/s_1/channels", "{\"name\":\"채널\"}")
                .andExpect(status().isUnprocessableContent());
        // DM은 서버 채널로 만들 수 없다.
        create("u_1", "/s_1/channels", "{\"name\":\"채널\",\"type\":\"direct\"}")
                .andExpect(status().isUnprocessableContent());
        assertThat(count("servers")).isEqualTo(servers);
        create("u_1", "", "{\"name\":\"" + longest + "\"}").andExpect(status().isCreated());
    }
}
