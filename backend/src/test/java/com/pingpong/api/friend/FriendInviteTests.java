package com.pingpong.api.friend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.friend.FriendInviteService.Status;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class FriendInviteTests {
    @LocalServerPort int port;
    @Autowired JdbcTemplate db;
    @Autowired FriendInviteService service;
    @Autowired FriendRepository friends;
    @Autowired FriendService relations;
    @Autowired BlockService blocks;
    @Autowired FriendInviteRepository invites;
    @Autowired RoomTokenService tokens;
    @Autowired TransactionTemplate transactions;
    @MockitoBean FriendInviteDelivery delivery;

    private final RoomParticipant caller = new RoomParticipant("r_friend", "p_sender");
    private final InviteFriendRequest request =
            new InviteFriendRequest("u_2", UUID.randomUUID().toString());

    @BeforeEach
    void setUp() {
        db.update(
                "INSERT INTO users(user_id, nickname, tag) VALUES ('u_1','테스트1','0001'), ('u_2','테스트2','0002')");
        addFriends();
        db.update(
                "INSERT INTO rooms(room_id,name,game,capacity,visibility) VALUES ('r_friend','테스트 방','game',2,'private')");
        join(caller.participantId());
        when(delivery.canSend("u_1", "u_2")).thenReturn(true);
    }

    private void addFriends() {
        db.update("INSERT INTO friendships(user_low_id,user_high_id) VALUES ('u_1','u_2')");
    }

    private void join(String id) {
        db.update(
                """
                INSERT INTO participants(participant_id,room_id,user_id,number,nickname,is_host,
                    speak_lang,listen_lang,interpretation_on,voice_clone_on,transcript_consent,
                    ai_processing_consent,voice_sample_consent)
                VALUES (?, 'r_friend','u_1',1,'테스트1',true,'ko','ko',false,false,false,false,false)
                """,
                id);
    }

    @AfterEach
    void cleanUp() {
        tokens.revoke(caller.roomId(), caller.participantId());
        closeRoom();
        db.update("DELETE FROM users WHERE user_id IN ('u_1','u_2')");
    }

    private void closeRoom() {
        db.update("DELETE FROM participants WHERE room_id='r_friend'");
        db.update("DELETE FROM rooms WHERE room_id='r_friend'");
    }

    private String inviteId() {
        return db.queryForObject(
                "SELECT invite_id FROM friend_invites WHERE sender_id='u_1'", String.class);
    }

    @Test
    @DisplayName("방 토큰으로 보낸 동일 초대는 한 번만 저장하고 수신자만 상태를 읽는다")
    void retry() throws Exception {
        var token = tokens.issueTokens(caller.roomId(), caller.participantId()).roomToken();
        var example = Files.readString(Path.of("../contracts/friend/invite.request.json"));
        try (var client = HttpClient.newHttpClient()) {
            var call =
                    HttpRequest.newBuilder(
                                    URI.create(
                                            "http://localhost:"
                                                    + port
                                                    + "/api/v1/rooms/r_friend/friend-invites"))
                            .header("Content-Type", "application/json")
                            .POST(HttpRequest.BodyPublishers.ofString(example));
            assertThat(
                            client.send(call.build(), HttpResponse.BodyHandlers.discarding())
                                    .statusCode())
                    .isEqualTo(401);
            var authorized = call.header("Authorization", "Bearer " + token).build();
            for (int i = 0; i < 2; i++) {
                assertThat(
                                client.send(authorized, HttpResponse.BodyHandlers.discarding())
                                        .statusCode())
                        .isEqualTo(204);
            }
        }
        String id = inviteId();
        verify(delivery)
                .saveMessage(eq("u_1"), eq("u_2"), any(), eq(id), eq("r_friend"), eq("테스트 방"));
        assertThat(service.status(id, "u_2")).isEqualTo(Status.ACTIVE);
        assertThat(assertThrows(ApiException.class, () -> service.status(id, "u_1")).errorCode())
                .isEqualTo(ErrorCode.NOT_FOUND);
        db.update("UPDATE rooms SET capacity = 1 WHERE room_id = 'r_friend'");
        assertThat(service.status(id, "u_2")).isEqualTo(Status.FULL);
        db.update("UPDATE rooms SET capacity = 2 WHERE room_id = 'r_friend'");
        assertThat(service.status(id, "u_2")).isEqualTo(Status.ACTIVE);
        closeRoom();
        assertThat(service.status(id, "u_2")).isEqualTo(Status.EXPIRED);
    }

    @Test
    @DisplayName("일시 단절은 초대를 유지하고 퇴장 후 재입장해도 기존 초대는 만료된다")
    void rejoin() {
        service.send(caller, request);
        String id = inviteId();
        db.update(
                "UPDATE participants SET reconnect_deadline_at = now() + interval '1 minute' WHERE participant_id = 'p_sender'");
        assertThat(service.status(id, "u_2")).isEqualTo(Status.ACTIVE);
        db.update("UPDATE participants SET left_at = now() WHERE participant_id = 'p_sender'");
        join("p_again");
        assertThat(service.status(id, "u_2")).isEqualTo(Status.EXPIRED);
        assertThat(
                        assertThrows(ApiException.class, () -> service.send(caller, request))
                                .errorCode())
                .isEqualTo(ErrorCode.FORBIDDEN);
        assertThat(
                        assertThrows(
                                        ApiException.class,
                                        () ->
                                                service.send(
                                                        new RoomParticipant("r_friend", "p_again"),
                                                        request))
                                .errorCode())
                .isEqualTo(ErrorCode.INVALID_REQUEST);
    }

    @Test
    @DisplayName("친구 관계를 끊고 다시 수락해도 기존 초대는 철회 상태다")
    void revoke() {
        service.send(caller, request);
        String id = inviteId();
        db.update("DELETE FROM friendships WHERE user_low_id='u_1'");
        assertThat(
                        assertThrows(ApiException.class, () -> service.send(caller, request))
                                .errorCode())
                .isEqualTo(ErrorCode.CANNOT_MESSAGE);
        addFriends();
        assertThat(service.status(id, "u_2")).isEqualTo(Status.REVOKED);
    }

    @Test
    @DisplayName("차단하면 보낸 초대를 철회하고 새 초대를 거절하며 해제해도 되살리지 않는다")
    void block() {
        service.send(caller, request);
        String id = inviteId();
        blocks.block("u_2", "u_1");
        var another = new InviteFriendRequest("u_2", UUID.randomUUID().toString());
        assertThat(
                        assertThrows(ApiException.class, () -> service.send(caller, another))
                                .errorCode())
                .isEqualTo(ErrorCode.CANNOT_MESSAGE);
        assertThat(service.status(id, "u_2")).isEqualTo(Status.REVOKED);
        blocks.unblock("u_2", "u_1");
        assertThat(service.status(id, "u_2")).isEqualTo(Status.REVOKED);
    }

    @Test
    @DisplayName("연동 부재, 차단, DM 저장 실패 시 초대를 남기지 않는다")
    void rollback() {
        var absent = new FriendInviteService(friends, invites, Optional.empty());
        var error =
                assertThrows(
                        ResponseStatusException.class,
                        () ->
                                transactions.executeWithoutResult(
                                        tx -> absent.send(caller, request)));
        assertThat(error.getStatusCode()).isEqualTo(HttpStatus.NOT_IMPLEMENTED);
        when(delivery.canSend("u_1", "u_2")).thenReturn(false);
        assertThat(
                        assertThrows(ApiException.class, () -> service.send(caller, request))
                                .errorCode())
                .isEqualTo(ErrorCode.CANNOT_MESSAGE);
        verify(delivery, never()).saveMessage(any(), any(), any(), any(), any(), any());
        when(delivery.canSend("u_1", "u_2")).thenReturn(true);
        doThrow(new IllegalStateException())
                .when(delivery)
                .saveMessage(any(), any(), any(), any(), any(), any());
        assertThrows(IllegalStateException.class, () -> service.send(caller, request));
        assertThat(db.queryForObject("SELECT count(*) FROM friend_invites", Integer.class))
                .isZero();
    }

    private int inviteResponse(String body) throws Exception {
        var token = tokens.issueTokens(caller.roomId(), caller.participantId()).roomToken();
        try (var client = HttpClient.newHttpClient()) {
            var call =
                    HttpRequest.newBuilder(
                                    URI.create(
                                            "http://localhost:"
                                                    + port
                                                    + "/api/v1/rooms/r_friend/friend-invites"))
                            .header("Authorization", "Bearer " + token)
                            .header("Content-Type", "application/json")
                            .POST(HttpRequest.BodyPublishers.ofString(body))
                            .build();
            return client.send(call, HttpResponse.BodyHandlers.discarding()).statusCode();
        }
    }

    @Test
    @DisplayName("초대 수신자 ID의 널 문자는 조회 전에 거절한다")
    void rejectNulUserId() throws Exception {
        assertThat(
                        inviteResponse(
                                "{\"user_id\":\"u_2\\u0000\",\"request_id\":\"00000000-0000-4000-8000-000000000001\"}"))
                .isEqualTo(422);
    }

    @Test
    @DisplayName("잘못된 요청 ID나 없는 회원, 친구가 아닌 회원은 DM 저장까지 진행하지 않는다")
    void invalidInvite() throws Exception {
        assertThat(inviteResponse("{\"user_id\":\"u_2\",\"request_id\":\"bad\"}")).isEqualTo(422);
        assertThat(inviteResponse("{\"user_id\":\"u_2\"}")).isEqualTo(422);
        assertThat(inviteResponse("{\"user_id\":\"u_2\",\"request_id\":null}")).isEqualTo(422);
        assertThat(
                        inviteResponse(
                                "{\"user_id\":\"missing\",\"request_id\":\"00000000-0000-4000-8000-000000000001\"}"))
                .isEqualTo(404);
        relations.delete("u_1", "u_2");
        assertThat(
                        inviteResponse(
                                "{\"user_id\":\"u_2\",\"request_id\":\"00000000-0000-4000-8000-000000000001\"}"))
                .isEqualTo(403);
        verifyNoInteractions(delivery);
    }

    @Test
    @DisplayName("방에 참여 중인 게스트는 친구 초대를 보낼 수 없다")
    void guestCannotInvite() throws Exception {
        db.update(
                "UPDATE participants SET user_id=NULL, guest_id='g_friend' WHERE participant_id='p_sender'");
        assertThat(
                        inviteResponse(
                                "{\"user_id\":\"u_2\",\"request_id\":\"00000000-0000-4000-8000-000000000001\"}"))
                .isEqualTo(403);
        verifyNoInteractions(delivery);
    }

    @Test
    @DisplayName("삭제와 초대가 겹치면 초대를 거절하거나 이미 저장한 초대를 철회한다")
    void concurrentDeleteAndInvite() throws Exception {
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var sent =
                    pool.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        try {
                            service.send(caller, request);
                            return true;
                        } catch (ApiException e) {
                            assertThat(e.errorCode()).isEqualTo(ErrorCode.CANNOT_MESSAGE);
                            return false;
                        }
                    });
            start.await(5, TimeUnit.SECONDS);
            relations.delete("u_2", "u_1");
            if (sent.get(10, TimeUnit.SECONDS)) {
                assertThat(service.status(inviteId(), "u_2")).isEqualTo(Status.REVOKED);
            } else {
                assertThat(db.queryForObject("SELECT count(*) FROM friend_invites", Integer.class))
                        .isZero();
                verifyNoInteractions(delivery);
            }
        }
        assertThat(relations.list("u_1")).isEmpty();
    }
}
