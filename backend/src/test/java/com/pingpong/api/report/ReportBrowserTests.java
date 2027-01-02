package com.pingpong.api.report;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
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
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.transaction.support.TransactionTemplate;

/** 빌드된 웹을 임시 서버에 연결한다. 회원과 세션은 이 시험의 PostgreSQL·Redis에만 있다. */
@EnabledIfEnvironmentVariable(named = "PP119_BROWSER", matches = "1")
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "spring.web.resources.static-locations=file:../frontend/dist/",
            "server.address=127.0.0.1",
            "spring.application.name=report-browser-test"
        })
@Import(TestcontainersConfiguration.class)
class ReportBrowserTests {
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
    @DisplayName("웹에서 글과 작성자·서버·DM을 신고하고 중복·계정 전환을 거절한 뒤 새 계정으로 다시 신고한다")
    void submitFromWeb() throws Exception {
        var password = UUID.randomUUID().toString();
        var hash = Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8().encode(password);
        transaction.executeWithoutResult(tx -> {
            db.sql(
                            "INSERT INTO users(user_id,nickname,tag) VALUES ('u_1','여름','0123'), ('u_2','하늘','0456')")
                    .update();
            // 두 번째 탭의 회원도 같은 채널을 읽을 수 있어 접근 거절과 계정 불일치를 구분할 수 있다.
            db.sql(
                            "INSERT INTO users(user_id,nickname,tag,email,password_hash) VALUES ('u_3','구름','0789','other@example.com',?)")
                    .param(hash)
                    .update();
            db.sql("INSERT INTO friendships(user_low_id,user_high_id) VALUES ('u_1','u_2')")
                    .update();
            db.sql("INSERT INTO servers(server_id,name,owner_user_id) VALUES ('s_1','주말 파티','u_2')")
                    .update();
            db.sql(
                            "INSERT INTO server_members(server_id,user_id) VALUES ('s_1','u_1'), ('s_1','u_2'), ('s_1','u_3')")
                    .update();
            db.sql(
                            "INSERT INTO channels(channel_id,server_id,name,type) VALUES ('c_1','s_1','일반','text'), ('dm_1',null,null,'direct')")
                    .update();
            db.sql(
                            "INSERT INTO dm_members(channel_id,user_id) VALUES ('dm_1','u_1'), ('dm_1','u_2')")
                    .update();
            db.sql("INSERT INTO dm_pairs VALUES ('dm_1','u_1','u_2')").update();
            db.sql(
                            "INSERT INTO channel_message_heads(channel_id,last_seq) VALUES ('c_1',1),('dm_1',2)")
                    .update();
            db.sql(
                            """
                            INSERT INTO messages(message_id,channel_id,channel_seq,author_id,client_message_id,body,lang)
                            VALUES ('m_1','c_1',1,'u_2','one','채널 신고 테스트 메시지','ko'),
                                   ('m_2','dm_1',1,'u_2','two','개인 대화 신고 테스트 메시지','ko')
                            """)
                    .update();
            db.sql(
                            """
                            INSERT INTO messages(message_id,channel_id,channel_seq,author_id,client_message_id,body,lang,
                                                message_type,invite_id,invite_room_id,invite_room_name,invite_status)
                            VALUES ('m_3','dm_1',2,'u_2','three','파티에 초대했어요.','ko',
                                    'ROOM_INVITE','inv_1','room_1','초대 시험방','ACTIVE')
                            """)
                    .update();
        });
        var command =
                new ProcessBuilder("node", "integration/report.mjs")
                        .directory(new java.io.File("../frontend"))
                        .redirectErrorStream(true);
        command.environment().put("TEST_PORT", String.valueOf(port));
        command.environment().put("TEST_REPORTER", login(sessions, "u_1"));
        command.environment().put("TEST_OWNER", login(sessions, "u_2"));
        command.environment().put("TEST_OTHER_PASSWORD", password);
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
                        db.sql("SELECT count(*) FROM reports WHERE reason_code='THREAT'")
                                .query(Integer.class)
                                .single())
                .isZero();
        assertThat(
                        db.sql(
                                        "SELECT count(*) FROM reports WHERE target_message_id='m_1' AND reason_code='ABUSIVE_LANGUAGE' AND reason_codes=ARRAY['ABUSIVE_LANGUAGE','SPAM']::text[]")
                                .query(Integer.class)
                                .single())
                .isOne();
        assertThat(db.sql("SELECT count(*) FROM reports").query(Integer.class).single())
                .isEqualTo(6);
        assertThat(
                        db.sql(
                                        "SELECT message_snapshot FROM reports WHERE target_type='MESSAGE' ORDER BY target_message_id")
                                .query(String.class)
                                .list())
                .containsExactly("채널 신고 테스트 메시지", "개인 대화 신고 테스트 메시지", "파티에 초대했어요.");
        assertThat(
                        db.sql(
                                        "SELECT reporter_id FROM reports WHERE context_type='SERVER_CHAT' AND target_user_id='u_2' AND reason_code='HARASSMENT' AND description IS NULL")
                                .query(String.class)
                                .list())
                .containsExactlyInAnyOrder("u_1", "u_3");
        assertThat(
                        db.sql("SELECT target_server_id FROM reports WHERE target_type='SERVER'")
                                .query(String.class)
                                .single())
                .isEqualTo("s_1");
    }
}
