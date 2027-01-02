package com.pingpong.api.dm;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import java.io.File;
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

/** 빌드한 웹을 실제 서버·DB·소켓에 붙여 여러 계정으로 PP-50 완료 기준을 확인한다. */
@EnabledIfEnvironmentVariable(named = "PP50_BROWSER", matches = "1")
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "spring.web.resources.static-locations=file:../frontend/dist/",
            "server.address=127.0.0.1",
            "spring.application.name=dm-browser-test"
        })
@Import(TestcontainersConfiguration.class)
class DmBrowserTests {
    @LocalServerPort int port;
    @Autowired SessionRepository<?> sessions;
    @Autowired JdbcClient db;

    private <S extends Session> String login(SessionRepository<S> store, String user) {
        var session = store.createSession();
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(
                        UsernamePasswordAuthenticationToken.authenticated(
                                user, null, List.of(new SimpleGrantedAuthority("ROLE_USER")))));
        session.setAttribute("id_changed_at", System.currentTimeMillis());
        store.save(session);
        return Base64.getEncoder().encodeToString(session.getId().getBytes(StandardCharsets.UTF_8));
    }

    @Test
    @DisplayName("여러 계정이 차단·1:1·그룹 대화를 쓰고 마지막 사람이 나간 그룹은 DB에서 사라진다")
    void conversations() throws Exception {
        db.sql(
                        """
                        INSERT INTO users(user_id,nickname,tag) VALUES
                        ('u_a','민수','0427'), ('u_b','Emma','1183'), ('u_c','지우','2210'), ('u_d','서아','3001')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO friendships(user_low_id,user_high_id) VALUES
                        ('u_a','u_b'), ('u_a','u_c'), ('u_a','u_d'), ('u_b','u_c')
                        """)
                .update();
        var command =
                new ProcessBuilder("node", "integration/dm.mjs")
                        .directory(new File("../frontend"))
                        .redirectErrorStream(true);
        command.environment().put("TEST_PORT", String.valueOf(port));
        command.environment().put("TEST_A", login(sessions, "u_a"));
        command.environment().put("TEST_B", login(sessions, "u_b"));
        command.environment().put("TEST_C", login(sessions, "u_c"));
        command.environment().put("TEST_D", login(sessions, "u_d"));
        var output = File.createTempFile("dm-browser", ".log");
        var proc = command.redirectOutput(output).start();
        try {
            boolean finished = proc.waitFor(150, TimeUnit.SECONDS);
            String log = java.nio.file.Files.readString(output.toPath());
            assertThat(finished).as(log).isTrue();
            assertThat(proc.exitValue()).as(log).isZero();
        } finally {
            proc.destroyForcibly();
        }
        // 화면 시험이 그룹 하나를 마지막 사람까지 나가게 한다. 1:1 대화와 글은 남는다.
        assertThat(
                        db.sql("SELECT count(*) FROM channels WHERE type='group'")
                                .query(Integer.class)
                                .single())
                .isZero();
        assertThat(
                        db.sql(
                                        """
                                        SELECT count(*) FROM messages m LEFT JOIN channels c USING (channel_id)
                                        WHERE c.type IS DISTINCT FROM 'direct'
                                        """)
                                .query(Integer.class)
                                .single())
                .isZero();
    }
}
