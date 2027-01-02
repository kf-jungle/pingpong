package com.pingpong.api.server;

import static com.pingpong.api.server.ChannelGrants.Action.CONNECT;
import static com.pingpong.api.server.ChannelGrants.Action.READ;
import static com.pingpong.api.server.ChannelGrants.Action.SPEAK;
import static com.pingpong.api.server.ChannelGrants.Action.WRITE;
import static com.pingpong.api.server.ChannelGrants.Audience.ADMIN;
import static com.pingpong.api.server.ChannelGrants.Audience.EVERYONE;
import static com.pingpong.api.server.ChannelGrants.Audience.ROLE;
import static com.pingpong.api.server.ChannelGrants.Audience.USER;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.member.ServerAccess;
import com.pingpong.api.server.ChannelGrants.Action;
import com.pingpong.api.server.ChannelGrants.Audience;
import com.pingpong.api.server.ChannelGrants.Grant;
import com.pingpong.api.server.ChannelGrants.Settings;
import java.time.Instant;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ChannelGrantsTests {
    @Autowired ChannelGrants grants;
    @Autowired ChannelAccess access;
    @Autowired JdbcClient db;
    @Autowired TransactionTemplate transaction;

    // 저장 실패 이후 별도 요청으로 다시 읽기 위해 테스트 전체를 한 트랜잭션으로 감싸지 않는다.
    @BeforeEach
    void setup() {
        transaction.executeWithoutResult(status -> {
            db.sql(
                            """
                            INSERT INTO users (user_id, nickname, tag) VALUES
                            ('cg1','주인','9301'), ('cg2','멤버','9302'), ('cg3','이웃','9303')
                            """)
                    .update();
            db.sql(
                            """
                            INSERT INTO servers (server_id, name, owner_user_id)
                            VALUES ('cs1','첫 서버','cg1'), ('cs2','다른 서버','cg3')
                            """)
                    .update();
            db.sql(
                            """
                            INSERT INTO server_members (server_id, user_id)
                            VALUES ('cs1','cg1'), ('cs1','cg2'), ('cs2','cg3'), ('cs2','cg2')
                            """)
                    .update();
            db.sql(
                            """
                            INSERT INTO channels (server_id, channel_id, name, type)
                            VALUES ('cs1','cc1','연습','voice'), ('cs2','cc2','일반','text'),
                                   (NULL,'cc3',NULL,'direct'), (NULL,'cc4',NULL,'group')
                            """)
                    .update();
            db.sql(
                            """
                            INSERT INTO server_custom_roles (server_id, role_id, name, color, position)
                            VALUES ('cs1','cr1','개발자','#123456',1), ('cs1','cr2','운영진','#123456',2),
                                   ('cs2','cr3','개발자','#123456',1)
                            """)
                    .update();
        });
    }

    @AfterEach
    void cleanup() {
        transaction.executeWithoutResult(status -> {
            db.sql("DELETE FROM channels WHERE channel_id IN ('cc1','cc2','cc3','cc4','cc5')")
                    .update();
            db.sql("DELETE FROM server_members WHERE server_id IN ('cs1','cs2')").update();
            db.sql("DELETE FROM servers WHERE server_id IN ('cs1','cs2')").update();
            db.sql("DELETE FROM users WHERE user_id IN ('cg1','cg2','cg3')").update();
        });
    }

    private Settings current() {
        var member = grants.membership("cc1", "cg2").orElseThrow();
        assertThat(member.serverId()).isEqualTo("cs1");
        return member.settings();
    }

    @ParameterizedTest
    @EnumSource(Action.class)
    @DisplayName("멤버 전체 허용은 지정한 동작에만 적용하고 빈 설정도 미설정과 구분한다")
    void independentActions(Action action) {
        assertThat(current()).isEqualTo(new Settings(false, false, Set.of()));
        var everyone = new Grant(action, EVERYONE, null, true);
        grants.replace("cg1", "cs1", "cc1", false, Set.of(everyone));
        assertThat(current()).isEqualTo(new Settings(true, false, Set.of(everyone)));
        var other = grants.membership("cc2", "cg2").orElseThrow();
        assertThat(other.serverId()).isEqualTo("cs2");
        assertThat(other.settings().configured()).isFalse();
        grants.replace("cg1", "cs1", "cc1", false, Set.of());
        assertThat(current()).isEqualTo(new Settings(true, false, Set.of()));
    }

    @Test
    @DisplayName("겸임한 역할의 허용만 모으고 배정 회수와 마지막 역할 삭제 후에도 설정은 유지한다")
    void roleChanges() {
        var first = new Grant(READ, ROLE, "cr1", true);
        var second = new Grant(WRITE, ROLE, "cr2", true);
        grants.replace("cg1", "cs1", "cc1", false, Set.of(first, second));
        assertThat(current()).isEqualTo(new Settings(true, false, Set.of()));
        db.sql(
                        """
                        INSERT INTO server_custom_role_assignments (server_id, user_id, role_id)
                        VALUES ('cs1','cg2','cr1'), ('cs1','cg2','cr2')
                        """)
                .update();
        assertThat(current().grants()).containsExactlyInAnyOrder(first, second);
        db.sql("DELETE FROM server_custom_role_assignments WHERE server_id='cs1' AND role_id='cr1'")
                .update();
        assertThat(current().grants()).containsExactly(second);
        db.sql("DELETE FROM server_custom_roles WHERE server_id='cs1'").update();
        assertThat(current()).isEqualTo(new Settings(true, false, Set.of()));
    }

    @Test
    @DisplayName("전체·개인 허용의 출처를 구분하고 탈퇴한 멤버의 개인 설정을 재가입 시 복원하지 않는다")
    void rejoining() {
        var all = new Grant(CONNECT, EVERYONE, null, true);
        var personal = new Grant(SPEAK, USER, "cg2", true);
        grants.replace("cg1", "cs1", "cc1", false, Set.of(all, personal));
        assertThat(current().grants()).containsExactlyInAnyOrder(all, personal);
        var owner = grants.membership("cc1", "cg1").orElseThrow();
        assertThat(owner.serverId()).isEqualTo("cs1");
        assertThat(owner.settings().grants()).containsExactly(all);
        db.sql("DELETE FROM server_members WHERE server_id='cs1' AND user_id='cg2'").update();
        assertThat(grants.membership("cc1", "cg2")).isEmpty();
        assertThatThrownBy(() -> access.require("cg2", "cc1", ChannelPermission.READ))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
        db.sql("INSERT INTO server_members (server_id,user_id) VALUES ('cs1','cg2')").update();
        assertThat(current().grants()).containsExactly(all);
    }

    @ParameterizedTest
    @ValueSource(strings = {"cc2", "cc3", "cc4", "missing"})
    @DisplayName("다른 서버 채널·개인 DM·그룹 DM·없는 채널은 설정과 조회 모두 거절한다")
    void invalidChannel(String channel) {
        rejectManagement("cg1", "cs1", channel);
        // cg2는 두 서버의 멤버지만 다른 서버와 DM에는 cs1의 권한이 적용되지 않는다.
        assertThat(grants.membership(channel, "cg2").filter(m -> "cs1".equals(m.serverId())))
                .isEmpty();
        assertThatThrownBy(() -> access.require("cg1", channel, ChannelPermission.READ))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    }

    @Test
    @DisplayName("다른 서버의 사용자나 역할로 교체가 실패하면 이전 설정이 남는다")
    void rollback() {
        var previous = new Grant(READ, USER, "cg2", true);
        grants.replace("cg1", "cs1", "cc1", false, Set.of(previous));
        for (var invalid :
                Set.of(new Grant(WRITE, ROLE, "cr3", true), new Grant(SPEAK, USER, "cg3", true))) {
            assertThatThrownBy(() -> grants.replace("cg1", "cs1", "cc1", false, Set.of(invalid)))
                    .isInstanceOf(DataIntegrityViolationException.class);
            assertThat(current().grants()).containsExactly(previous);
        }
    }

    @Test
    @DisplayName("누락한 개인·역할 ID나 잘못 지정한 전체 대상은 저장 전에 거절한다")
    void missingTarget() {
        assertThatThrownBy(() -> new Grant(READ, USER, null, true))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Grant(READ, ROLE, " ", true))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Grant(READ, EVERYONE, "cg2", true))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("같은 채널에 동시에 처음 저장해도 두 요청의 설정이 섞이지 않는다")
    void concurrentReplacement() throws Exception {
        var first =
                Set.of(new Grant(READ, EVERYONE, null, true), new Grant(WRITE, USER, "cg2", true));
        var second = Set.of(new Grant(SPEAK, USER, "cg2", true));
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var writes =
                    Set.of(first, second).stream()
                            .map(settings ->
                                    pool.submit(() -> {
                                        start.await();
                                        grants.replace("cg1", "cs1", "cc1", false, settings);
                                        return true;
                                    }))
                            .toList();
            start.countDown();
            for (var write : writes) write.get(10, TimeUnit.SECONDS);
        }
        assertThat(current().grants()).isIn(first, second);
    }

    @Test
    @DisplayName("같은 읽기 권한의 역할과 개인 출처를 보존하고 채널을 삭제하면 설정까지 지운다")
    void separateSources() {
        var role = new Grant(READ, ROLE, "cr1", true);
        var user = new Grant(READ, USER, "cg2", true);
        db.sql(
                        "INSERT INTO server_custom_role_assignments (server_id, user_id, role_id) VALUES ('cs1','cg2','cr1')")
                .update();
        grants.replace("cg1", "cs1", "cc1", false, Set.of(role, user));
        assertThat(current().grants()).containsExactlyInAnyOrder(role, user);
        db.sql("DELETE FROM channels WHERE channel_id='cc1'").update();
        db.sql(
                        "INSERT INTO channels (server_id, channel_id, name, type) VALUES ('cs1','cc1','대화','text')")
                .update();
        assertThat(current()).isEqualTo(new Settings(false, false, Set.of()));
    }

    private void waitForBlockedWriter() {
        // 다른 트랜잭션의 대기를 오인하지 않도록 이 연결이 막고 있는 요청만 센다.
        var deadline = Instant.now().plusSeconds(10);
        while (!db.sql(
                        """
                        SELECT EXISTS (
                            SELECT FROM pg_locks WHERE NOT granted
                            AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
                        )
                        """)
                .query(Boolean.class)
                .single()) {
            assertThat(Instant.now()).isBefore(deadline);
            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(20));
        }
    }

    @Test
    @DisplayName("서버 잠금을 잡은 역할 삭제가 끝나면 교착 없이 개인 허용으로 교체한다")
    void roleDeletionDuringReplacement() throws Exception {
        grants.replace("cg1", "cs1", "cc1", false, Set.of(new Grant(READ, ROLE, "cr1", true)));
        var personal = new Grant(WRITE, USER, "cg2", true);
        try (var pool = Executors.newSingleThreadExecutor()) {
            var write =
                    transaction.execute(status -> {
                        db.sql("SELECT 1 FROM servers WHERE server_id = 'cs1' FOR UPDATE")
                                .query(Integer.class)
                                .single();
                        var pending =
                                pool.submit(() ->
                                        grants.replace(
                                                "cg1", "cs1", "cc1", false, Set.of(personal)));
                        waitForBlockedWriter();
                        db.sql(
                                        "DELETE FROM server_custom_roles WHERE server_id='cs1' AND role_id='cr1'")
                                .update();
                        return pending;
                    });
            write.get(10, TimeUnit.SECONDS);
        }
        assertThat(current()).isEqualTo(new Settings(true, false, Set.of(personal)));
    }

    @Test
    @DisplayName("설정 교체를 커밋하기 전에도 다른 연결에서 채널을 외래 키로 참조할 수 있다")
    void replacementAllowsKeyShare() {
        try (var pool = Executors.newSingleThreadExecutor()) {
            transaction.executeWithoutResult(status -> {
                grants.replace(
                        "cg1", "cs1", "cc1", false, Set.of(new Grant(READ, USER, "cg2", true)));
                var key =
                        CompletableFuture.supplyAsync(
                                () ->
                                        db.sql(
                                                        "SELECT 1 FROM channels WHERE channel_id='cc1' FOR KEY SHARE NOWAIT")
                                                .query(Integer.class)
                                                .single(),
                                pool);
                assertThat(key.orTimeout(10, TimeUnit.SECONDS).join()).isEqualTo(1);
            });
        }
    }

    @Test
    @DisplayName("권한 조회가 실패하면 미설정으로 돌려주지 않고 DB 예외를 전파한다")
    void lookupFailure() {
        assertThatThrownBy(() ->
                        transaction.executeWithoutResult(status -> {
                            db.sql("SET LOCAL search_path TO pg_catalog").update();
                            current();
                        }))
                .isInstanceOf(DataAccessException.class);
        assertThat(current()).isEqualTo(new Settings(false, false, Set.of()));
    }

    private void rejectManagement(String actor, String server, String channel) {
        assertThatThrownBy(() -> grants.all(actor, server, channel))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
        assertThatThrownBy(() -> grants.replace(actor, server, channel, false, Set.of()))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
        assertThatThrownBy(() -> grants.reset(actor, server, channel))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    }

    @Test
    @DisplayName("채널과 설정의 서버가 다르면 양쪽 소유자 모두 조회·교체·초기화할 수 없다")
    void mismatchedServer() {
        db.sql(
                        "INSERT INTO channel_permission_settings (server_id, channel_id) VALUES ('cs2','cc1')")
                .update();
        rejectManagement("cg1", "cs1", "cc1");
        rejectManagement("cg1", "cs2", "cc1");
        rejectManagement("cg3", "cs2", "cc1");
        assertThat(
                        db.sql(
                                        "SELECT server_id FROM channel_permission_settings WHERE channel_id='cc1'")
                                .query(String.class)
                                .single())
                .isEqualTo("cs2");
    }

    @Test
    @DisplayName("전체 조회는 미배정 역할과 다른 사용자도 포함하고 초기화는 해당 채널만 미설정으로 바꾼다")
    void allAndReset() {
        var defaults = new Settings(false, false, Set.of());
        assertThat(grants.all("cg1", "cs1", "cc1")).isEqualTo(defaults);
        grants.replace("cg1", "cs1", "cc1", false, Set.of());
        assertThat(grants.all("cg1", "cs1", "cc1")).isEqualTo(new Settings(true, false, Set.of()));
        var shared = new Grant(READ, EVERYONE, null, true);
        var rules =
                Set.of(
                        shared,
                        new Grant(WRITE, ROLE, "cr1", true),
                        new Grant(CONNECT, USER, "cg1", true),
                        new Grant(SPEAK, USER, "cg1", true));
        grants.replace("cg1", "cs1", "cc1", false, rules);
        db.sql(
                        "INSERT INTO channels (server_id, channel_id, name, type) VALUES ('cs1','cc5','두번째','text')")
                .update();
        grants.replace("cg1", "cs1", "cc5", false, Set.of(shared));
        assertThat(grants.all("cg1", "cs1", "cc1")).isEqualTo(new Settings(true, false, rules));
        assertThat(current().grants()).containsExactly(shared);
        grants.reset("cg1", "cs1", "cc1");
        grants.reset("cg1", "cs1", "cc1");
        assertThat(grants.all("cg1", "cs1", "cc1")).isEqualTo(defaults);
        assertThat(current()).isEqualTo(defaults);
        assertThat(grants.all("cg1", "cs1", "cc5"))
                .isEqualTo(new Settings(true, false, Set.of(shared)));
        grants.replace("cg1", "cs1", "cc1", false, Set.of(shared));
        assertThat(grants.all("cg1", "cs1", "cc1"))
                .isEqualTo(new Settings(true, false, Set.of(shared)));
    }

    @Test
    @DisplayName("초기화를 롤백하면 기존 설정과 허용 대상이 모두 남는다")
    void resetRollback() {
        var rules = Set.of(new Grant(READ, USER, "cg2", true));
        grants.replace("cg1", "cs1", "cc1", false, rules);
        transaction.executeWithoutResult(status -> {
            grants.reset("cg1", "cs1", "cc1");
            assertThat(grants.all("cg1", "cs1", "cc1").configured()).isFalse();
            status.setRollbackOnly();
        });
        assertThat(grants.all("cg1", "cs1", "cc1")).isEqualTo(new Settings(true, false, rules));
    }

    @Test
    @DisplayName("교체가 커밋되기 전에는 이전 설정만 보이고 대기 중이던 초기화는 교체 후 실행된다")
    void resetDuringReplacement() throws Exception {
        var previous = Set.of(new Grant(READ, USER, "cg2", true));
        grants.replace("cg1", "cs1", "cc1", false, previous);
        try (var pool = Executors.newSingleThreadExecutor()) {
            var reset =
                    transaction.execute(status -> {
                        grants.replace(
                                "cg1",
                                "cs1",
                                "cc1",
                                false,
                                Set.of(new Grant(WRITE, ROLE, "cr1", true)));
                        var observed =
                                CompletableFuture.supplyAsync(
                                        () -> grants.all("cg1", "cs1", "cc1"), pool);
                        assertThat(observed.orTimeout(10, TimeUnit.SECONDS).join())
                                .isEqualTo(new Settings(true, false, previous));
                        var pending = pool.submit(() -> grants.reset("cg1", "cs1", "cc1"));
                        waitForBlockedWriter();
                        return pending;
                    });
            reset.get(10, TimeUnit.SECONDS);
        }
        assertThat(grants.all("cg1", "cs1", "cc1")).isEqualTo(new Settings(false, false, Set.of()));
    }

    @Test
    @DisplayName("전체 조회에 실패하면 빈 설정으로 처리하지 않고 DB 예외를 전파한다")
    void allLookupFailure() {
        assertThatThrownBy(() ->
                        transaction.executeWithoutResult(status -> {
                            db.sql("SET LOCAL search_path TO pg_catalog").update();
                            grants.all("cg1", "cs1", "cc1");
                        }))
                .isInstanceOf(DataAccessException.class);
        assertThat(grants.all("cg1", "cs1", "cc1")).isEqualTo(new Settings(false, false, Set.of()));
    }

    private void assignBothRoles() {
        db.sql(
                        """
                        INSERT INTO server_custom_role_assignments (server_id,user_id,role_id)
                        VALUES ('cs1','cg2','cr1'), ('cs1','cg2','cr2')
                        """)
                .update();
    }

    @ParameterizedTest
    @EnumSource(Action.class)
    @DisplayName("겸임은 허용 우선이며 개인 설정이 허용과 거부 양쪽을 뒤집는다")
    void precedence(Action action) {
        assignBothRoles();
        var allow = new Grant(action, ROLE, "cr1", true);
        var deny = new Grant(action, ROLE, "cr2", false);
        var personal = new Grant(action, USER, "cg2", false);
        // 쓰기 우선순위만 검사할 때에는 다른 역할로 읽기 조건을 충족한다.
        var read = new Grant(READ, ROLE, "cr2", true);
        grants.replace(
                "cg1",
                "cs1",
                "cc1",
                true,
                action == WRITE ? Set.of(read, allow, deny) : Set.of(allow, deny));
        assertThat(grants.membership("cc1", "cg2").orElseThrow().allows(action)).isTrue();
        grants.replace(
                "cg1",
                "cs1",
                "cc1",
                true,
                action == WRITE
                        ? Set.of(read, allow, deny, personal)
                        : Set.of(allow, deny, personal));
        assertThat(grants.membership("cc1", "cg2").orElseThrow().allows(action)).isFalse();
        var personalAllow = new Grant(action, USER, "cg2", true);
        grants.replace(
                "cg1",
                "cs1",
                "cc1",
                true,
                action == WRITE ? Set.of(read, deny, personalAllow) : Set.of(deny, personalAllow));
        assertThat(grants.membership("cc1", "cg2").orElseThrow().allows(action)).isTrue();
        var everyone = new Grant(action, EVERYONE, null, true);
        grants.replace(
                "cg1",
                "cs1",
                "cc1",
                false,
                action == WRITE ? Set.of(read, deny, everyone) : Set.of(deny, everyone));
        assertThat(grants.membership("cc1", "cg2").orElseThrow().allows(action)).isFalse();
    }

    @Test
    @DisplayName("관리자는 별도 허용해야 읽을 수 있고 설정 조회와 변경은 소유자만 가능하다")
    void administrator() {
        db.sql(
                        "INSERT INTO server_member_roles(server_id,user_id,role_id) VALUES ('cs1','cg2','admin')")
                .update();
        grants.replace("cg1", "cs1", "cc1", true, Set.of(new Grant(READ, USER, "cg1", false)));
        assertThat(access.can("cg1", "cc1", ChannelPermission.READ)).isTrue();
        assertThat(access.can("cg2", "cc1", ChannelPermission.READ)).isFalse();
        assertThatThrownBy(() -> grants.all("cg2", "cs1", "cc1")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> grants.replace("cg2", "cs1", "cc1", false, Set.of()))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> grants.reset("cg2", "cs1", "cc1"))
                .isInstanceOf(ApiException.class);
        var rule = new Grant(READ, ADMIN, null, true);
        grants.replace("cg1", "cs1", "cc1", true, Set.of(rule));
        access.require("cg2", "cc1", ChannelPermission.READ);
        assertThat(access.can("cg2", "cc1", ChannelPermission.WRITE)).isFalse();
        db.sql("DELETE FROM server_member_roles WHERE server_id='cs1' AND user_id='cg2'").update();
        assertThatThrownBy(() -> access.require("cg2", "cc1", ChannelPermission.READ))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
        assertThat(grants.all("cg1", "cs1", "cc1"))
                .isEqualTo(new Settings(true, true, Set.of(rule)));
    }

    @ParameterizedTest
    @CsvSource({"true, ROLE, false, true", "false, ROLE, true, true", "true, USER, false, false"})
    @DisplayName("관리자도 겸임 역할 중 허용을 우선하고 개인 거부는 단건과 서버 목록에서 모두 우선한다")
    void administratorPrecedence(
            boolean adminAllowed, Audience other, boolean otherAllowed, boolean expected) {
        db.sql(
                        "INSERT INTO server_member_roles(server_id,user_id,role_id) VALUES ('cs1','cg2','admin')")
                .update();
        assignBothRoles();
        var target = other == USER ? "cg2" : "cr1";
        grants.replace(
                "cg1",
                "cs1",
                "cc1",
                true,
                Set.of(
                        new Grant(READ, ADMIN, null, adminAllowed),
                        new Grant(WRITE, ADMIN, null, adminAllowed),
                        new Grant(READ, other, target, otherAllowed),
                        new Grant(WRITE, other, target, otherAllowed)));
        assertThat(access.can("cg2", "cc1", ChannelPermission.READ)).isEqualTo(expected);
        assertThat(access.can("cg2", "cc1", ChannelPermission.WRITE)).isEqualTo(expected);
        var channels = access.readableChannels("cg2", "cs1");
        if (expected) {
            assertThat(channels).containsEntry("cc1", true);
        } else {
            assertThat(channels).doesNotContainKey("cc1");
        }
    }

    @Test
    @DisplayName("비공개 전환을 기다린 초기화는 공개하지 않고 소유자만 남긴다")
    void privateResetDuringReplacement() throws Exception {
        try (var pool = Executors.newSingleThreadExecutor()) {
            var pending =
                    transaction.execute(status -> {
                        grants.replace(
                                "cg1",
                                "cs1",
                                "cc1",
                                true,
                                Set.of(new Grant(READ, USER, "cg2", true)));
                        var reset = pool.submit(() -> grants.reset("cg1", "cs1", "cc1"));
                        waitForBlockedWriter();
                        return reset;
                    });
            pending.get(10, TimeUnit.SECONDS);
        }
        grants.reset("cg1", "cs1", "cc1");
        assertThat(current()).isEqualTo(new Settings(true, true, Set.of()));
        assertThat(access.can("cg2", "cc1", ChannelPermission.READ)).isFalse();
        assertThat(access.can("cg1", "cc1", ChannelPermission.READ)).isTrue();
    }

    @Test
    @DisplayName("모순된 규칙과 비공개 전체 허용은 기존 권한을 바꾸지 않는다")
    void contradictoryRules() {
        grants.replace("cg1", "cs1", "cc1", true, Set.of());
        assertThatThrownBy(() ->
                        grants.replace(
                                "cg1",
                                "cs1",
                                "cc1",
                                true,
                                Set.of(new Grant(READ, EVERYONE, null, true))))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.INVALID_REQUEST));
        assertThatThrownBy(() ->
                        grants.replace(
                                "cg1",
                                "cs1",
                                "cc1",
                                false,
                                Set.of(
                                        new Grant(WRITE, USER, "cg2", true),
                                        new Grant(WRITE, USER, "cg2", false))))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(current()).isEqualTo(new Settings(true, true, Set.of()));
    }

    @Test
    @DisplayName("문자 채널에서 허용 역할을 회수하면 이전 사용자의 쓰기 재요청을 거절한다")
    void revokeWrite() {
        db.sql(
                        "INSERT INTO channels (server_id,channel_id,name,type) VALUES ('cs1','cc5','문자','text')")
                .update();
        assignBothRoles();
        grants.replace(
                "cg1",
                "cs1",
                "cc5",
                true,
                Set.of(
                        new Grant(READ, USER, "cg2", true),
                        new Grant(WRITE, ROLE, "cr1", true),
                        new Grant(WRITE, ROLE, "cr2", false)));
        access.require("cg2", "cc5", ChannelPermission.WRITE);
        db.sql(
                        "DELETE FROM server_custom_role_assignments WHERE server_id='cs1' AND user_id='cg2' AND role_id='cr1'")
                .update();
        assertThatThrownBy(() -> access.require("cg2", "cc5", ChannelPermission.WRITE))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
        access.require("cg2", "cc5", ChannelPermission.READ);
    }

    @Test
    @DisplayName("서버별 일괄 조회는 개인·겸임 권한을 단건과 같이 판정하고 다른 서버와 DM을 제외한다")
    void readableByServer() {
        db.sql(
                        "INSERT INTO channels (server_id, channel_id, name, type) VALUES ('cs1','cc5','공지','announcement')")
                .update();
        assignBothRoles();
        grants.replace(
                "cg1",
                "cs1",
                "cc1",
                true,
                Set.of(
                        new Grant(READ, ROLE, "cr1", true),
                        new Grant(READ, ROLE, "cr2", false),
                        new Grant(WRITE, USER, "cg2", false)));
        grants.replace(
                "cg1",
                "cs1",
                "cc5",
                true,
                Set.of(new Grant(READ, USER, "cg2", true), new Grant(WRITE, ROLE, "cr1", true)));
        var results = access.readableChannels("cg2", "cs1");
        assertThat(results).containsOnlyKeys("cc1", "cc5");
        for (var id : results.keySet()) {
            assertThat(access.can("cg2", id, ChannelPermission.READ)).isTrue();
            assertThat(results.get(id)).isEqualTo(access.can("cg2", id, ChannelPermission.WRITE));
        }
        assertThat(access.readableChannels("cg3", "cs1")).isEmpty();
        assertThat(access.readableChannels("cg2", "missing")).isEmpty();
        assertThat(access.readableTextChannels("cg2")).containsOnlyKeys("cc2", "cc5");
        grants.replace(
                "cg1",
                "cs1",
                "cc5",
                true,
                Set.of(
                        new Grant(READ, ROLE, "cr1", true),
                        new Grant(READ, USER, "cg2", false),
                        new Grant(WRITE, USER, "cg2", true)));
        assertThat(access.readableChannels("cg2", "cs1")).containsOnlyKeys("cc1");
        assertThat(access.readableChannels("cg1", "cs1")).containsEntry("cc5", true);
        db.sql("DELETE FROM server_custom_role_assignments WHERE server_id='cs1' AND role_id='cr1'")
                .update();
        assertThat(access.readableChannels("cg2", "cs1")).isEmpty();
    }

    @Test
    @DisplayName("채널이 백 개 늘어도 서버별 조회와 전체 문자 조회는 각각 SQL 한 번으로 끝난다")
    void queryCount(@Autowired ServerAccess serverAccess, @Autowired DirectMessageAccess direct) {
        var counted = spy(db);
        var batch = new ChannelAccess(new ChannelGrants(counted, serverAccess), direct);
        assertThat(batch.readableChannels("cg2", "cs1")).hasSize(1);
        assertThat(batch.readableTextChannels("cg2")).hasSize(1);
        verify(counted, times(2)).sql(anyString());
        clearInvocations(counted);
        transaction.executeWithoutResult(status -> {
            db.sql(
                            """
                            INSERT INTO channels(server_id,channel_id,name,type)
                            SELECT 'cs1','batch_'||n,'채널'||n,'text' FROM generate_series(1,100) n
                            """)
                    .update();
            assertThat(batch.readableChannels("cg2", "cs1")).hasSize(101);
            verify(counted).sql(anyString());
            clearInvocations(counted);
            assertThat(batch.readableTextChannels("cg2")).hasSize(101);
            verify(counted).sql(anyString());
            status.setRollbackOnly();
        });
    }

    @Test
    @DisplayName("쓰기만으로는 전송할 수 없고 다른 역할의 읽기를 받으면 허용하며 개인 거부 시 다시 차단한다")
    void writeRequiresRead() {
        assignBothRoles();
        db.sql(
                        "INSERT INTO channels (server_id,channel_id,name,type) VALUES ('cs1','cc5','문자','text')")
                .update();
        var write = new Grant(WRITE, ROLE, "cr1", true);
        var read = new Grant(READ, ROLE, "cr2", true);
        grants.replace("cg1", "cs1", "cc5", true, Set.of(write));
        assertThat(access.can("cg2", "cc5", ChannelPermission.WRITE)).isFalse();
        grants.replace("cg1", "cs1", "cc5", true, Set.of(read, write));
        access.require("cg2", "cc5", ChannelPermission.WRITE);
        assertThat(access.readableChannels("cg2", "cs1")).containsEntry("cc5", true);
        grants.replace(
                "cg1",
                "cs1",
                "cc5",
                true,
                Set.of(read, write, new Grant(READ, USER, "cg2", false)));
        assertThatThrownBy(() -> access.require("cg2", "cc5", ChannelPermission.WRITE))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
        assertThat(access.readableChannels("cg2", "cs1")).doesNotContainKey("cc5");
        assertThat(access.readableTextChannels("cg2")).doesNotContainKey("cc5");
    }
}
