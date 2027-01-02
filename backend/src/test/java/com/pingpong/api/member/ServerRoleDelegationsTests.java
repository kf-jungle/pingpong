package com.pingpong.api.member;

import static com.pingpong.api.member.ServerRoleDelegations.Action.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.member.ServerRoleDelegations.Action;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import java.time.Instant;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ServerRoleDelegationsTests {
    private static final String OWNER = "op_owner";
    private static final String SERVER = "op_server";
    private static final String USER = "op_member";
    @Autowired ServerRoleDelegations delegations;
    @Autowired ServerRoleService roles;
    @Autowired ServerMemberService members;
    @Autowired ChannelAccess channels;
    @Autowired ServerAccess access;
    @Autowired JdbcClient db;
    @Autowired TransactionTemplate tx;
    private String first;
    private String second;

    @BeforeEach
    void setup() {
        tx.executeWithoutResult(status -> {
            db.sql(
                            """
                            INSERT INTO users(user_id,nickname,tag) VALUES ('op_owner','소유자','8101'),
                            ('op_member','멤버','8102'), ('op_admin','관리자','8103'), ('op_other','이웃','8104')
                            """)
                    .update();
            db.sql(
                            """
                            INSERT INTO servers(server_id,name,owner_user_id)
                            VALUES ('op_server','연습','op_owner'), ('op_neighbor','이웃','op_other')
                            """)
                    .update();
            db.sql(
                            """
                            INSERT INTO server_members(server_id,user_id)
                            VALUES ('op_server','op_owner'), ('op_server','op_member'), ('op_server','op_admin'),
                            ('op_neighbor','op_other'),('op_neighbor','op_member')
                            """)
                    .update();
            db.sql(
                            "INSERT INTO channels(channel_id,server_id,type,name) VALUES ('op_channel','op_server','announcement','공지')")
                    .update();
        });
        first =
                roles.create(
                                OWNER,
                                SERVER,
                                new CreateServerRoleRequest(
                                        "첫 역할", "#123456", false, false, false, false, false,
                                        false))
                        .roleId();
        second =
                roles.create(
                                OWNER,
                                SERVER,
                                new CreateServerRoleRequest(
                                        "둘째 역할", "#654321", true, true, true, false, false, false))
                        .roleId();
        members.setRole(OWNER, SERVER, "op_admin", "admin", true);
        members.setRole(OWNER, SERVER, USER, first, true);
    }

    @AfterEach
    void cleanup() {
        tx.executeWithoutResult(status -> {
            db.sql("DELETE FROM channels WHERE channel_id='op_channel'").update();
            db.sql("DELETE FROM server_members WHERE server_id IN ('op_server','op_neighbor')")
                    .update();
            db.sql("DELETE FROM servers WHERE server_id IN ('op_server','op_neighbor')").update();
            db.sql(
                            "DELETE FROM users WHERE user_id IN ('op_owner','op_member','op_admin','op_other')")
                    .update();
        });
    }

    private void rejected(Runnable request, ErrorCode expected) {
        assertThatThrownBy(request::run)
                .isInstanceOfSatisfying(
                        ApiException.class, e -> assertThat(e.errorCode()).isEqualTo(expected));
    }

    @ParameterizedTest
    @EnumSource(Action.class)
    @DisplayName("세 위임은 각각 독립적이고 기존 관리·초대·공지 작성 권한은 그대로다")
    void independent(Action action) {
        var old = roles.list(USER, SERVER);
        assertThat(delegations.forRole(OWNER, SERVER, first)).isEmpty();
        assertThat(delegations.delegatedTo(USER, SERVER)).isEmpty();
        delegations.replace(OWNER, SERVER, first, Set.of(action));
        delegations.replace(OWNER, SERVER, first, Set.of(action));
        assertThat(delegations.delegatedTo(USER, SERVER)).containsExactly(action);
        assertThat(delegations.forRole(OWNER, SERVER, first)).containsExactly(action);
        assertThat(roles.list(USER, SERVER)).isEqualTo(old);
        // 멤버의 초대를 막은 서버에서 위임만으로 초대 권한이 생기지 않는지 본다.
        db.sql("UPDATE servers SET members_can_invite = false WHERE server_id = ?")
                .param(SERVER)
                .update();
        assertThat(access.canInvite(USER, SERVER)).isFalse();
        rejected(() -> access.requireManageChannel(USER, "op_channel"), ErrorCode.FORBIDDEN);
        assertThat(channels.can(USER, "op_channel", ChannelPermission.WRITE)).isFalse();
        rejected(() -> members.setRole(USER, SERVER, "op_admin", first, true), ErrorCode.FORBIDDEN);
        delegations.replace(OWNER, SERVER, first, Set.of());
        assertThat(delegations.delegatedTo(USER, SERVER)).isEmpty();
    }

    @Test
    @DisplayName("기존 관리자와 모든 기존 관리 권한이 있는 역할도 자동으로 위임받지 않는다")
    void noImplicitGrants() {
        members.setRole(OWNER, SERVER, USER, second, true);
        for (var user : Set.of(USER, "op_admin", OWNER)) {
            assertThat(delegations.delegatedTo(user, SERVER)).isEmpty();
            assertThat(access.canInvite(user, SERVER)).isTrue();
            access.requireManageChannel(user, "op_channel");
        }
        assertThat(channels.can(OWNER, "op_channel", ChannelPermission.WRITE)).isTrue();
    }

    @Test
    @DisplayName("소유자만 자기 서버의 실제 사용자 정의 역할을 조회·교체·회수한다")
    void ownerOnly() {
        delegations.replace(OWNER, SERVER, first, Set.of(MANAGE_SERVER));
        for (String actor : Set.of(USER, "op_admin", "op_other")) {
            rejected(() -> delegations.forRole(actor, SERVER, first), ErrorCode.FORBIDDEN);
            rejected(
                    () -> delegations.replace(actor, SERVER, first, Set.of()), ErrorCode.FORBIDDEN);
            rejected(
                    () -> delegations.replace(actor, SERVER, first, Set.of(MODERATE_MEMBERS)),
                    ErrorCode.FORBIDDEN);
        }
        rejected(
                () -> delegations.replace("op_other", "op_neighbor", first, Set.of()),
                ErrorCode.NOT_FOUND);
        rejected(
                () -> delegations.replace(OWNER, SERVER, "admin", Set.of(MANAGE_MESSAGES)),
                ErrorCode.NOT_FOUND);
        assertThat(delegations.delegatedTo(USER, SERVER)).containsExactly(MANAGE_SERVER);
    }

    @Test
    @DisplayName("역할 ID가 같은 별도 서버와 섞이지 않고 겸임 해제·역할 삭제·재가입을 즉시 반영한다")
    void lifecycle() {
        db.sql(
                        """
                        INSERT INTO server_custom_roles(server_id,role_id,name,color,position)
                        VALUES ('op_neighbor',?,'다른 역할','#123456',1)
                        """)
                .param(first)
                .update();
        members.setRole("op_other", "op_neighbor", USER, first, true);
        delegations.replace("op_other", "op_neighbor", first, Set.of(MANAGE_SERVER));
        delegations.replace(OWNER, SERVER, first, Set.of(MANAGE_MESSAGES));
        delegations.replace(OWNER, SERVER, second, Set.of(MANAGE_MESSAGES, MODERATE_MEMBERS));
        members.setRole(OWNER, SERVER, USER, second, true);
        assertThat(delegations.delegatedTo(USER, SERVER))
                .containsExactlyInAnyOrder(MANAGE_MESSAGES, MODERATE_MEMBERS);
        members.setRole(OWNER, SERVER, USER, second, false);
        assertThat(delegations.delegatedTo(USER, SERVER)).containsExactly(MANAGE_MESSAGES);
        roles.delete(OWNER, SERVER, first);
        assertThat(delegations.delegatedTo(USER, SERVER)).isEmpty();
        assertThat(delegations.delegatedTo(USER, "op_neighbor")).containsExactly(MANAGE_SERVER);
        members.setRole(OWNER, SERVER, USER, second, true);
        db.sql("DELETE FROM server_members WHERE server_id=? AND user_id=?")
                .params(SERVER, USER)
                .update();
        assertThat(delegations.delegatedTo(USER, SERVER)).isEmpty();
        db.sql("INSERT INTO server_members(server_id,user_id) VALUES (?,?)")
                .params(SERVER, USER)
                .update();
        assertThat(delegations.delegatedTo(USER, SERVER)).isEmpty();
        assertThat(delegations.forRole(OWNER, SERVER, second))
                .containsExactlyInAnyOrder(MANAGE_MESSAGES, MODERATE_MEMBERS);
    }

    @Test
    @DisplayName("잘못된 동작이 포함된 트랜잭션은 이전 위임을 복구하고 다른 서버 역할 연결도 거부한다")
    void rollback() {
        delegations.replace(OWNER, SERVER, first, Set.of(MANAGE_MESSAGES));
        assertThatThrownBy(() ->
                        tx.executeWithoutResult(status -> {
                            delegations.replace(OWNER, SERVER, first, Set.of(MODERATE_MEMBERS));
                            db.sql(
                                            "INSERT INTO server_role_delegations(server_id,role_id,action) VALUES (?,?,'unknown')")
                                    .params(SERVER, first)
                                    .update();
                        }))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(delegations.delegatedTo(USER, SERVER)).containsExactly(MANAGE_MESSAGES);
        assertThatThrownBy(() ->
                        db.sql(
                                        "INSERT INTO server_role_delegations(server_id,role_id,action) VALUES ('op_neighbor',?,'manage_server')")
                                .param(first)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private void waitForBlockedWriter() {
        var deadline = Instant.now().plusSeconds(10);
        while (!db.sql(
                        "SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid)))")
                .query(Boolean.class)
                .single()) {
            assertThat(Instant.now()).isBefore(deadline);
            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(20));
        }
    }

    @Test
    @DisplayName("같은 역할의 위임을 동시에 교체하면 대기하던 요청의 집합만 남는다")
    void concurrentReplacements() throws Exception {
        var latest = Set.of(MODERATE_MEMBERS, MANAGE_SERVER);
        try (var pool = Executors.newSingleThreadExecutor()) {
            var result =
                    tx.execute(status -> {
                        delegations.replace(OWNER, SERVER, first, Set.of(MANAGE_MESSAGES));
                        var pending =
                                pool.submit(
                                        () -> delegations.replace(OWNER, SERVER, first, latest));
                        waitForBlockedWriter();
                        return pending;
                    });
            result.get(10, TimeUnit.SECONDS);
        }
        assertThat(delegations.forRole(OWNER, SERVER, first)).isEqualTo(latest);
        assertThat(delegations.delegatedTo(USER, SERVER)).isEqualTo(latest);
    }

    @Test
    @DisplayName("위임 교체 중인 역할 삭제는 커밋까지 기다린 뒤 해당 위임도 모두 지운다")
    void deleteWaitsForReplacement() throws Exception {
        try (var pool = Executors.newSingleThreadExecutor()) {
            var result =
                    tx.execute(status -> {
                        delegations.replace(
                                OWNER, SERVER, first, Set.of(MANAGE_MESSAGES, MANAGE_SERVER));
                        var pending = pool.submit(() -> roles.delete(OWNER, SERVER, first));
                        waitForBlockedWriter();
                        return pending;
                    });
            result.get(10, TimeUnit.SECONDS);
        }
        rejected(() -> delegations.forRole(OWNER, SERVER, first), ErrorCode.NOT_FOUND);
        assertThat(
                        db.sql(
                                        "SELECT count(*) FROM server_role_delegations WHERE server_id=? AND role_id=?")
                                .params(SERVER, first)
                                .query(Long.class)
                                .single())
                .isZero();
        assertThat(delegations.delegatedTo(USER, SERVER)).isEmpty();
    }

    @Test
    @DisplayName("역할 삭제 중의 교체는 기다린 뒤 삭제된 역할을 되살리지 않는다")
    void waitsForDelete() throws Exception {
        delegations.replace(OWNER, SERVER, first, Set.of(MANAGE_SERVER));
        try (var pool = Executors.newSingleThreadExecutor()) {
            var result =
                    tx.execute(status -> {
                        roles.delete(OWNER, SERVER, first);
                        var pending =
                                pool.submit(() -> {
                                    rejected(
                                            () ->
                                                    delegations.replace(
                                                            OWNER,
                                                            SERVER,
                                                            first,
                                                            Set.of(MANAGE_MESSAGES)),
                                            ErrorCode.NOT_FOUND);
                                });
                        waitForBlockedWriter();
                        return pending;
                    });
            result.get(10, TimeUnit.SECONDS);
        }
        assertThat(delegations.delegatedTo(USER, SERVER)).isEmpty();
    }
}
