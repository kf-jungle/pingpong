package com.pingpong.api.member;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.transaction.support.TransactionTemplate;

/** 빌드된 웹을 임시 서버에 연결한다. 회원과 세션은 이 시험의 PostgreSQL·Redis에만 있다. */
@EnabledIfEnvironmentVariable(named = "PP120_BROWSER", matches = "1")
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "spring.web.resources.static-locations=file:../frontend/dist/",
            "server.address=127.0.0.1",
            "spring.application.name=moderation-browser-test"
        })
@Import(TestcontainersConfiguration.class)
class ModerationBrowserTests {
    @LocalServerPort int port;
    @Autowired SessionRepository<?> sessions;
    @Autowired JdbcClient db;
    @Autowired TransactionTemplate transaction;

    private <S extends Session> String login(SessionRepository<S> store, String userId) {
        var session = store.createSession();
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(
                        UsernamePasswordAuthenticationToken.authenticated(
                                userId, null, List.of(new SimpleGrantedAuthority("ROLE_USER")))));
        session.setAttribute("id_changed_at", System.currentTimeMillis());
        store.save(session);
        return Base64.getEncoder().encodeToString(session.getId().getBytes(StandardCharsets.UTF_8));
    }

    @Test
    @DisplayName("멤버 관리에서 제재와 해제·탈퇴를 수행하고 권한 없는 조회와 계정 변경을 거부한다")
    void moderateFromWeb() throws Exception {
        transaction.executeWithoutResult(tx -> {
            db.sql(
                            """
                            INSERT INTO users(user_id,nickname,tag)
                            VALUES ('u_1','여름','0001'),('u_2','하늘','0002'),
                                   ('u_3','구름','0003'),('u_4','바다','0004')
                            """)
                    .update();
            db.sql(
                            "INSERT INTO servers(server_id,name,owner_user_id,visibility) VALUES ('s_1','주말 파티','u_1','public')")
                    .update();
            db.sql(
                            """
                            INSERT INTO server_members(server_id,user_id)
                            VALUES ('s_1','u_1'),('s_1','u_2'),('s_1','u_3'),('s_1','u_4')
                            """)
                    .update();
            db.sql(
                            "INSERT INTO server_invites(code,server_id,created_by) VALUES ('testOnly','s_1','u_1')")
                    .update();
            // 교체한 계정도 하늘을 제재할 수 있어야 단순 권한 부족과 계정 불일치를 구별할 수 있다.
            db.sql(
                            """
                            INSERT INTO server_custom_roles(server_id,role_id,name,color,position)
                            VALUES ('s_1','r_1','운영진','#123456',1), ('s_1','r_2','팀원','#abcdef',2)
                            """)
                    .update();
            db.sql(
                            """
                            INSERT INTO server_custom_role_assignments(server_id,user_id,role_id)
                            VALUES ('s_1','u_3','r_1'), ('s_1','u_4','r_2')
                            """)
                    .update();
            db.sql(
                            """
                            INSERT INTO server_role_delegations(server_id,role_id,action)
                            VALUES ('s_1','r_1','moderate_members')
                            """)
                    .update();
        });
        var command =
                new ProcessBuilder("node", "integration/moderation.mjs")
                        .directory(new java.io.File("../frontend"))
                        .redirectErrorStream(true);
        command.environment().put("TEST_PORT", String.valueOf(port));
        command.environment().put("TEST_OWNER", login(sessions, "u_1"));
        command.environment().put("TEST_MEMBER", login(sessions, "u_2"));
        command.environment().put("TEST_KICKED", login(sessions, "u_4"));
        command.environment().put("TEST_MODERATOR", login(sessions, "u_3"));
        var proc = command.start();
        try {
            assertThat(proc.waitFor(90, TimeUnit.SECONDS)).isTrue();
            assertThat(proc.exitValue())
                    .as(new String(proc.getInputStream().readAllBytes(), StandardCharsets.UTF_8))
                    .isZero();
        } finally {
            proc.destroyForcibly();
        }
        assertThat(
                        db.sql("SELECT user_id FROM server_members WHERE server_id='s_1'")
                                .query(String.class)
                                .list())
                .containsExactlyInAnyOrder("u_1", "u_2", "u_4");
        assertThat(
                        db.sql(
                                        "SELECT count(*) FROM server_custom_role_assignments WHERE server_id='s_1'")
                                .query(Integer.class)
                                .single())
                .isZero();
        assertThat(
                        db.sql("SELECT action FROM server_moderation_actions WHERE server_id='s_1'")
                                .query(String.class)
                                .list())
                .containsExactlyInAnyOrder(
                        "timeout", "clear_timeout", "ban", "unban", "kick", "leave");
    }
}
