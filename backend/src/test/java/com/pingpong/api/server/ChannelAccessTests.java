package com.pingpong.api.server;

import static com.pingpong.api.server.ChannelPermission.READ;
import static com.pingpong.api.server.ChannelPermission.WRITE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.List;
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
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

/** 민수가 만든 서버에 Emma가 들어와 있고 지우는 들어오지 않았다. 테스트가 끝나면 모두 되돌린다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@Transactional
class ChannelAccessTests {
    private static final String MINSU = "u_minsu";
    private static final String EMMA = "u_emma";
    private static final String JIWOO = "u_jiwoo";

    @Autowired ChannelAccess access;
    @Autowired JdbcClient db;
    private String server;

    @BeforeEach
    void openServer() {
        for (var user : List.of(MINSU, EMMA, JIWOO)) {
            db.sql("INSERT INTO users (user_id, nickname, tag) VALUES (?, ?, '0001')")
                    .params(user, user)
                    .update();
        }
        server = newServer("새벽 스쿼드");
        join(server, MINSU);
        join(server, EMMA);
    }

    private String newServer(String name) {
        return db.sql("INSERT INTO servers (name, owner_user_id) VALUES (?, ?) RETURNING server_id")
                .params(name, MINSU)
                .query(String.class)
                .single();
    }

    private void join(String server, String user) {
        db.sql("INSERT INTO server_members (server_id, user_id) VALUES (?, ?)")
                .params(server, user)
                .update();
    }

    private String newChannel(String type) {
        return db.sql(
                        """
                        INSERT INTO channels (server_id, name, type) VALUES (?, '모집', ?)
                        RETURNING channel_id
                        """)
                .params(server, type)
                .query(String.class)
                .single();
    }

    @ParameterizedTest
    @ValueSource(strings = {"text", "voice"})
    @DisplayName("서버 멤버는 읽고 쓰며 멤버가 아니면 둘 다 거절한다")
    void onlyMembersReadAndWrite(String type) {
        var channel = newChannel(type);

        assertThat(access.can(EMMA, channel, READ)).isTrue();
        assertThat(access.can(EMMA, channel, WRITE)).isTrue();
        assertThat(access.can(JIWOO, channel, READ)).isFalse();
        assertThat(access.can(JIWOO, channel, WRITE)).isFalse();
    }

    /** 권한이나 서버 채널의 종류를 더하면 여기서도 함께 확인한다. */
    @ParameterizedTest
    @EnumSource(ChannelPermission.class)
    @DisplayName("서버 주인은 모든 채널에서 모든 권한을 가진다")
    void ownerHasEveryPermission(ChannelPermission permission) {
        assertThat(List.of("text", "voice", "announcement"))
                .allMatch(type -> access.can(MINSU, newChannel(type), permission));
    }

    @Test
    @DisplayName("공지는 멤버 모두 읽지만 주인이 아닌 멤버는 쓰지 못한다")
    void membersOnlyReadAnnouncement() {
        var channel = newChannel("announcement");

        assertThat(access.can(EMMA, channel, READ)).isTrue();
        assertThat(access.can(EMMA, channel, WRITE)).isFalse();
        assertThat(access.can(JIWOO, channel, READ)).isFalse();
    }

    @Test
    @DisplayName("서버 명단에서 한 줄을 지우면 그 서버의 모든 채널을 읽지 못한다")
    void leavingServerClosesEveryChannel() {
        var channels = List.of(newChannel("text"), newChannel("announcement"));

        db.sql("DELETE FROM server_members WHERE server_id = ? AND user_id = ?")
                .params(server, EMMA)
                .update();

        assertThat(channels).noneMatch(channel -> access.can(EMMA, channel, READ));
    }

    @Test
    @DisplayName("서버 주인은 명단에서 뺄 수 없다")
    void keepsOwnerInMemberList() {
        db.sql("DELETE FROM server_members WHERE server_id = ? AND user_id = ?")
                .params(server, MINSU)
                .update();

        // 원래는 커밋할 때 검사한다. 이 테스트는 커밋하지 않으므로 지금 검사하게 한다.
        assertThatThrownBy(() -> db.sql("SET CONSTRAINTS ALL IMMEDIATE").update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("없는 채널과 참여자를 확인할 수 없는 DM은 거절한다")
    void deniesUnknownChannelAndDirectMessage() {
        var dm =
                db.sql("INSERT INTO channels (type) VALUES ('direct') RETURNING channel_id")
                        .query(String.class)
                        .single();

        assertThat(access.can(MINSU, dm, READ)).isFalse();
        assertThatThrownBy(() -> access.require(MINSU, "c_none", READ))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> assertThat(ex.errorCode()).isEqualTo(ErrorCode.FORBIDDEN));
    }

    /** 메시지 테이블(PP-41)이 붙는 방법을 보이는 예제다. 실제 테이블이 생기면 그 테스트로 바꾸고 지운다. */
    @Test
    @DisplayName("예제: 메시지는 channel_id 를 가리키고 읽고 쓰기 전에 권한을 확인한다")
    void messageExample() {
        db.sql(
                        """
                        CREATE TABLE example_messages (
                            message_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                            channel_id text NOT NULL REFERENCES channels (channel_id),
                            author_user_id text NOT NULL REFERENCES users (user_id),
                            text text NOT NULL
                        )
                        """)
                .update();
        var recruit = newChannel("text");
        var other = newChannel("text");

        access.require(MINSU, recruit, WRITE);
        db.sql("INSERT INTO example_messages (channel_id, author_user_id, text) VALUES (?, ?, ?)")
                .params(recruit, MINSU, "9시에 모여요")
                .update();

        access.require(EMMA, recruit, READ);
        assertThat(messages(recruit)).containsExactly("9시에 모여요");
        assertThat(messages(other)).isEmpty();
        assertThatThrownBy(() -> access.require(JIWOO, recruit, READ))
                .isInstanceOf(ApiException.class);
    }

    private List<String> messages(String channel) {
        return db.sql("SELECT text FROM example_messages WHERE channel_id = ? ORDER BY message_id")
                .param(channel)
                .query(String.class)
                .list();
    }

    @ParameterizedTest
    @CsvSource({
        "서버 없는 텍스트 채널, false, 모집, text",
        "서버에 속한 DM, true, 모집, direct",
        "이름 없는 서버 채널, true, , text",
        "빈칸뿐인 이름, true, ' ', text",
        "모르는 종류, true, 모집, unknown"
    })
    @DisplayName("종류에 맞지 않는 채널은 저장하지 않는다")
    void rejectsInvalidChannel(String reason, boolean inServer, String name, String type) {
        assertThatThrownBy(() ->
                        db.sql("INSERT INTO channels (server_id, name, type) VALUES (?, ?, ?)")
                                .params(inServer ? server : null, name, type)
                                .update())
                .as(reason)
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("다른 서버의 카테고리에는 채널을 넣을 수 없다")
    void rejectsCategoryOfAnotherServer() {
        var otherServer = newServer("다른 서버");
        join(otherServer, MINSU);
        var category =
                db.sql(
                                """
                                INSERT INTO channel_categories (server_id, name) VALUES (?, '배틀그라운드')
                                RETURNING category_id
                                """)
                        .param(otherServer)
                        .query(String.class)
                        .single();

        assertThatThrownBy(() ->
                        db.sql(
                                        """
                                        INSERT INTO channels (server_id, category_id, name, type)
                                        VALUES (?, ?, '모집', 'text')
                                        """)
                                .params(server, category)
                                .update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
