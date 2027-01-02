package com.pingpong.api.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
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

@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class NotificationTests {
    private static final String URL = "/api/v1/me/notification-settings";
    @Autowired JdbcClient db;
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
    void savesAndRestores() throws Exception {
        var session = login("u_1");
        mvc.perform(get(URL)).andExpect(status().isUnauthorized());
        mvc.perform(get(URL).session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mode").value("ALL"))
                .andExpect(jsonPath("$.targets.length()").value(2));
        for (String body :
                List.of(
"""
{"mode":"MENTIONS","allow_mentions_when_muted":true}
""",
"""
{"server_id":"s_1","mode":"MUTE"}
""",
"""
{"channel_id":"c_1","mode":"ALL"}
""",
"""
{"mentions":false}
"""))
            mvc.perform(patch(URL).session(session).contentType("application/json").content(body))
                    .andExpect(status().isOk());
        mvc.perform(get(URL).session(login("u_1")))
                .andExpect(jsonPath("$.targets[0].mode").value("MUTE"))
                .andExpect(jsonPath("$.targets[1].mode").value("ALL"))
                .andExpect(jsonPath("$.mentions").value(false))
                .andExpect(jsonPath("$.allow_mentions_when_muted").value(true))
                .andExpect(jsonPath("$.mode").value("MENTIONS"));
        mvc.perform(
                        patch(URL)
                                .session(session)
                                .contentType("application/json")
                                .content(
"""
{"channel_id":"c_1","mode":"INHERIT"}
"""))
                .andExpect(jsonPath("$.targets[1].mode").isEmpty());
        mvc.perform(get(URL).session(login("u_2")))
                .andExpect(jsonPath("$.mode").value("ALL"))
                .andExpect(jsonPath("$.targets[0].mode").isEmpty());
    }

    @Test
    void rejectsInvalidTargets() throws Exception {
        for (String body :
                List.of(
"""
{"channel_id":"c_2","mode":"ALL"}
""",
"""
{"server_id":"s_2","mode":"INHERIT"}
"""))
            mvc.perform(
                            patch(URL)
                                    .session(login("u_1"))
                                    .contentType("application/json")
                                    .content(body))
                    .andExpect(status().isForbidden());
        mvc.perform(
                        patch(URL)
                                .session(login("u_1"))
                                .contentType("application/json")
                                .content(
"""
{"mode":"INHERIT"}
"""))
                .andExpect(status().is(422));
    }

    @Test
    @DisplayName("조회와 수정 응답은 읽기 회수를 반영하고 채널별 작성 가능 여부와 빈 서버 행을 유지한다")
    void channelPermissions() throws Exception {
        var session = login("u_2");
        db.sql(
                        "INSERT INTO channels(channel_id,server_id,name,type) VALUES ('c_a','s_1','공지','announcement')")
                .update();
        db.sql(
                        """
                        INSERT INTO channel_permission_settings(server_id,channel_id,is_private)
                        VALUES ('s_1','c_1',true), ('s_1','c_a',true), ('s_2','c_2',true)
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO channel_permission_grants(server_id,channel_id,action,user_id,allowed,administrator)
                        VALUES ('s_1','c_1','read','u_2',true,false), ('s_1','c_a','read','u_2',true,false),
                               ('s_1','c_a','write','u_2',true,false), ('s_2','c_2','write','u_2',true,false)
                        """)
                .update();
        db.sql("INSERT INTO channel_message_heads(channel_id,last_seq) VALUES ('c_a',43210)")
                .update();
        mvc.perform(
                        patch(URL)
                                .session(session)
                                .contentType("application/json")
                                .content("{\"channel_id\":\"c_a\",\"mode\":\"MUTE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.targets.length()").value(4))
                .andExpect(
                        jsonPath("$.targets[?(@.channel_id == 'c_1')].can_write")
                                .value(org.hamcrest.Matchers.contains(false)))
                .andExpect(
                        jsonPath("$.targets[?(@.channel_id == 'c_a')].can_write")
                                .value(org.hamcrest.Matchers.contains(true)))
                .andExpect(
                        jsonPath("$.targets[?(@.channel_id == 'c_a')].mode")
                                .value(org.hamcrest.Matchers.contains("MUTE")))
                .andExpect(
                        jsonPath("$.targets[?(@.channel_id == 'c_a')].latest_seq")
                                .value(org.hamcrest.Matchers.contains("43210")))
                .andExpect(jsonPath("$.targets[?(@.channel_id == 'c_2')]").isEmpty());
        db.sql("DELETE FROM channel_permission_grants WHERE channel_id='c_a' AND action='read'")
                .update();
        for (var request :
                List.of(
                        get(URL),
                        patch(URL)
                                .contentType("application/json")
                                .content("{\"mentions\":false}"))) {
            var body =
                    mvc.perform(request.session(session))
                            .andExpect(status().isOk())
                            .andExpect(jsonPath("$.targets.length()").value(3))
                            .andExpect(jsonPath("$.targets[?(@.server_id == 's_2')]").isNotEmpty())
                            .andReturn()
                            .getResponse()
                            .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
            assertThat(body).doesNotContain("c_a", "공지", "43210", "MUTE", "c_2");
        }
        mvc.perform(
                        patch(URL)
                                .session(session)
                                .contentType("application/json")
                                .content("{\"channel_id\":\"c_a\",\"mode\":\"ALL\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void mentionSettings() throws Exception {
        var session = login("u_1");
        mvc.perform(
                        patch(URL)
                                .session(session)
                                .contentType("application/json")
                                .content(
"""
{"server_id":"s_1","mention_mask":5}
"""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.targets[0].mention_mask").value(5));
        String setting =
"""
{"server_id":"s_1","allow_everyone":false}
""";
        mvc.perform(
                        patch(URL)
                                .session(login("u_2"))
                                .contentType("application/json")
                                .content(setting))
                .andExpect(status().isForbidden());
        mvc.perform(patch(URL).session(session).contentType("application/json").content(setting))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.targets[0].allow_everyone").value(false));
    }
}
