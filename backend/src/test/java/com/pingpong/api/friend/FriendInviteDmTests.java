package com.pingpong.api.friend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.friend.FriendInviteService.Status;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

/** 파티 초대가 실제 1:1 DM에 저장되는지 확인한다. 초대 발급 규칙은 FriendInviteTests에서 본다. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class FriendInviteDmTests {
    private static final RoomParticipant CALLER = new RoomParticipant("r_dm", "p_dm");

    @Autowired JdbcClient db;
    @Autowired FriendInviteService invites;
    @Autowired BlockService blocks;

    @BeforeEach
    void setup() {
        db.sql(
                        """
                        INSERT INTO users (user_id,nickname,tag) VALUES
                        ('u_1','민수','0427'), ('u_2','Emma','1183')
                        """)
                .update();
        db.sql("INSERT INTO friendships(user_low_id,user_high_id) VALUES ('u_1','u_2')").update();
        db.sql(
                        """
                        INSERT INTO rooms(room_id,name,game,capacity,visibility)
                        VALUES ('r_dm','저녁 파티','game',4,'private')
                        """)
                .update();
        db.sql(
                        """
                        INSERT INTO participants(participant_id,room_id,user_id,number,nickname,is_host,
                            speak_lang,listen_lang,interpretation_on,voice_clone_on,transcript_consent,
                            ai_processing_consent,voice_sample_consent)
                        VALUES ('p_dm','r_dm','u_1',1,'민수',true,'ko','ko',false,false,false,false,false)
                        """)
                .update();
    }

    @AfterEach
    void cleanup() {
        db.sql("DELETE FROM channels WHERE type='direct'").update();
        db.sql("DELETE FROM participants WHERE room_id='r_dm'").update();
        db.sql("DELETE FROM rooms WHERE room_id='r_dm'").update();
        db.sql("DELETE FROM users WHERE user_id IN ('u_1','u_2')").update();
    }

    private static InviteFriendRequest request() {
        return new InviteFriendRequest("u_2", UUID.randomUUID().toString());
    }

    private List<Map<String, Object>> cards() {
        return db.sql(
                        """
                        SELECT m.invite_id, m.author_id, m.invite_room_name, c.type
                        FROM messages m JOIN channels c USING (channel_id)
                        WHERE m.message_type = 'ROOM_INVITE'
                        """)
                .query()
                .listOfRows();
    }

    private int count(String table) {
        return db.sql("SELECT count(*) FROM " + table).query(Integer.class).single();
    }

    @Test
    @DisplayName("초대를 다시 보내도 DM에는 한 번만 남고 차단하면 철회되며 새로 보낼 수 없다")
    void savesCard() {
        var request = request();
        invites.send(CALLER, request);
        invites.send(CALLER, request);

        assertThat(cards()).hasSize(1);
        var card = cards().getFirst();
        assertThat(card)
                .containsEntry("author_id", "u_1")
                .containsEntry("invite_room_name", "저녁 파티")
                .containsEntry("type", "direct");
        String id = (String) card.get("invite_id");
        assertThat(invites.status(id, "u_2")).isEqualTo(Status.ACTIVE);

        blocks.block("u_2", "u_1");
        assertThat(invites.status(id, "u_2")).isEqualTo(Status.REVOKED);
        assertThatThrownBy(() -> invites.send(CALLER, request())).hasMessage("CANNOT_MESSAGE");
        assertThat(cards()).hasSize(1);
    }

    @Test
    @DisplayName("초대 글을 저장하지 못하면 발급한 초대도 남지 않는다")
    void rollsBack() {
        var request = request();
        // 같은 요청 번호의 일반 글이 먼저 있으면 초대 글을 저장할 수 없다.
        invites.send(CALLER, request());
        String channel = db.sql("SELECT channel_id FROM messages").query(String.class).single();
        db.sql(
                        """
                        INSERT INTO messages(channel_id,channel_seq,author_id,client_message_id,body,lang)
                        VALUES (?, 99, 'u_1', ?, '먼저 쓴 글', 'ko')
                        """)
                .params(channel, request.requestId())
                .update();
        assertThatThrownBy(() -> invites.send(CALLER, request)).hasMessage("INVALID_REQUEST");
        assertThat(count("friend_invites")).isOne();
        assertThat(cards()).hasSize(1);
    }
}
