package com.pingpong.api.member;

import static com.pingpong.api.member.ServerRoleDelegations.Action.*;
import static org.assertj.core.api.Assertions.*;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.time.Instant;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.transaction.TestTransaction;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class ServerModerationAccessTests {
    @Autowired ServerModerationAccess access;
    @Autowired ServerRoleDelegations delegations;
    @Autowired JdbcClient db;
    @Autowired TransactionTemplate tx;

    @BeforeEach
    void setup() {
        tx.executeWithoutResult(status -> insertFixtures());
    }

    private void insertFixtures() {
        db.sql(
                        """
                        INSERT INTO users(user_id,nickname,tag) VALUES ('mod_owner','소유자','8201'),
                        ('mod_actor','조치자','8202'), ('mod_admin','관리자','8203'), ('mod_peer','동료','8204'),
                        ('mod_low','하위','8205'), ('mod_high','상위','8206'), ('mod_basic','기본','8207')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO servers(server_id,name,owner_user_id)
                        VALUES ('mod_a','첫 서버','mod_owner'), ('mod_b','둘째 서버','mod_owner')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO server_members(server_id,user_id)
                        SELECT s.server_id,u.user_id FROM servers s CROSS JOIN users u
                        WHERE s.server_id IN ('mod_a','mod_b') AND u.user_id IN
                            ('mod_owner','mod_actor','mod_admin','mod_peer','mod_low','mod_high','mod_basic')
                        """)
                .update();
        db.sql("INSERT INTO server_member_roles VALUES ('mod_a','mod_admin','admin')").update();
        db.sql(
                        """
                        INSERT INTO server_custom_roles(server_id,role_id,name,color,position,manage_members)
                        VALUES ('mod_a','high','상위','#123456',1,false), ('mod_a','middle','중위','#123456',2,true),
                               ('mod_a','low','하위','#123456',3,false), ('mod_b','middle','중위','#123456',1,true)
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO server_custom_role_assignments(server_id,user_id,role_id)
                        VALUES ('mod_a','mod_actor','middle'), ('mod_a','mod_peer','middle'),
                               ('mod_a','mod_high','high'), ('mod_a','mod_low','low'), ('mod_b','mod_actor','middle')
                        """)
                .update();
    }

    private void denied(String actor, String server, String target) {
        assertThatThrownBy(() -> access.requireModerator(actor, server, target))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    }

    @Test
    @DisplayName("소유자는 관리자도 제재할 수 있지만 자신과 비회원은 제외한다")
    void owner() {
        access.requireModerator("mod_owner", "mod_a", "mod_admin");
        denied("mod_owner", "mod_a", "mod_owner");
        denied("mod_owner", "mod_a", "missing");
        denied("mod_admin", "mod_a", "mod_basic");
    }

    @Test
    @DisplayName("서버별 제재 위임만 하위 대상에 적용하며 회수 직후 거부한다")
    void delegated() {
        delegations.replace("mod_owner", "mod_a", "middle", Set.of(MANAGE_MESSAGES, MANAGE_SERVER));
        denied("mod_actor", "mod_a", "mod_basic");
        delegations.replace("mod_owner", "mod_a", "middle", Set.of(MODERATE_MEMBERS));
        access.requireModerator("mod_actor", "mod_a", "mod_basic");
        access.requireModerator("mod_actor", "mod_a", "mod_low");
        for (String target :
                Set.of("mod_actor", "mod_owner", "mod_admin", "mod_peer", "mod_high")) {
            denied("mod_actor", "mod_a", target);
        }
        denied("mod_actor", "mod_b", "mod_basic");
        delegations.replace("mod_owner", "mod_a", "middle", Set.of());
        denied("mod_actor", "mod_a", "mod_low");
    }

    @Test
    @DisplayName("위임받은 관리자도 다른 관리자를 제재할 수 없다")
    void delegatedAdmin() {
        db.sql("INSERT INTO server_member_roles VALUES ('mod_a','mod_actor','admin')").update();
        delegations.replace("mod_owner", "mod_a", "middle", Set.of(MODERATE_MEMBERS));
        access.requireModerator("mod_actor", "mod_a", "mod_basic");
        denied("mod_actor", "mod_a", "mod_admin");
    }

    @AfterEach
    void cleanupCommittedFixtures() {
        if (TestTransaction.isActive()) return;
        tx.executeWithoutResult(status -> {
            db.sql("DELETE FROM server_members WHERE server_id IN ('mod_a','mod_b')").update();
            db.sql("DELETE FROM servers WHERE server_id IN ('mod_a','mod_b')").update();
            db.sql(
                            "DELETE FROM users WHERE user_id IN ('mod_owner','mod_actor','mod_admin','mod_peer','mod_low','mod_high','mod_basic')")
                    .update();
        });
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName("집행 트랜잭션이 없으면 소유자라도 제재 권한을 판정하지 않는다")
    void requiresTransaction() {
        assertThatThrownBy(() -> access.requireModerator("mod_owner", "mod_a", "mod_admin"))
                .isInstanceOf(IllegalTransactionStateException.class);
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @DisplayName("제재 판정 트랜잭션 종료까지 회수가 대기하며 다음 요청부터 거절한다")
    void revocationWaits() throws Exception {
        delegations.replace("mod_owner", "mod_a", "middle", Set.of(MODERATE_MEMBERS));
        try (var pool = Executors.newSingleThreadExecutor()) {
            var result =
                    tx.execute(status -> {
                        access.requireModerator("mod_actor", "mod_a", "mod_basic");
                        var pending =
                                pool.submit(() ->
                                        delegations.replace(
                                                "mod_owner", "mod_a", "middle", Set.of()));
                        var deadline = Instant.now().plusSeconds(10);
                        while (!db.sql(
                                        "SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid)))")
                                .query(Boolean.class)
                                .single()) {
                            assertThat(Instant.now()).isBefore(deadline);
                            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(20));
                        }
                        return pending;
                    });
            result.get(10, TimeUnit.SECONDS);
        }
        assertThatThrownBy(() ->
                        tx.executeWithoutResult(status ->
                                access.requireModerator("mod_actor", "mod_a", "mod_basic")))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    }
}
