package com.pingpong.api.profile;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.notification.PersonalSocket;
import java.time.Duration;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class PresenceTests {
    @Autowired JdbcClient db;

    @Autowired TransactionTemplate tx;

    // 상태는 별도 스레드에서 읽으므로 시험 자료를 커밋한다.
    @BeforeEach
    void setup() {
        tx.executeWithoutResult(status -> {
            db.sql(
                            "INSERT INTO users(user_id,nickname,tag) VALUES ('p_1','접속시험','7001'),('p_2','접속시험','7002')")
                    .update();
            db.sql("INSERT INTO servers(server_id,name,owner_user_id) VALUES ('p_s','연습','p_1')")
                    .update();
            db.sql(
                            "INSERT INTO server_members(server_id,user_id) VALUES ('p_s','p_1'),('p_s','p_2')")
                    .update();
        });
    }

    @AfterEach
    void cleanup() {
        tx.executeWithoutResult(status -> {
            db.sql("DELETE FROM server_members WHERE server_id='p_s'").update();
            db.sql("DELETE FROM servers WHERE server_id='p_s'").update();
            db.sql("DELETE FROM users WHERE user_id IN ('p_1','p_2')").update();
        });
    }

    @ParameterizedTest(name = "차단={0}이면 각자 {1}명의 상태를 받는다")
    @DisplayName("서버에서 차단된 회원과 남은 멤버는 서로의 접속 상태를 받지 않는다")
    @CsvSource({"false,2", "true,1"})
    void bannedMemberSeesOnlySelf(boolean banned, int received) {
        if (banned)
            db.sql(
                            "INSERT INTO server_moderation(server_id,user_id,banned_at) VALUES ('p_s','p_2',now())")
                    .update();
        var socket = mock(PersonalSocket.class);
        when(socket.connected()).thenReturn(Set.of("p_1", "p_2"));
        var presence = new Presence(socket, db, Duration.ZERO);
        try {
            presence.choiceSaved("p_1");
            // 더 오는 전송이 없는지도 보려고 정해진 시간을 모두 기다린다.
            verify(socket, after(2000).times(received))
                    .send(eq("p_1"), eq("presence.updated"), any());
            verify(socket, times(received)).send(eq("p_2"), eq("presence.updated"), any());
        } finally {
            presence.stop();
        }
    }
}
