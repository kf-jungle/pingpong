package com.pingpong.api.friend;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.UserResponse;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
class FriendRepository {
    private final JdbcClient db;

    FriendRepository(JdbcClient db) {
        this.db = db;
    }

    record Pair(String low, String high) {}

    // DB 제약과 같은 정렬 규칙으로 요청 방향을 없앤다. 길이를 넣어 구분자가 든 ID도 구별한다.
    @Transactional(propagation = Propagation.MANDATORY)
    Pair lock(String actor, String target) {
        return db.sql(
                        """
                        SELECT lo, hi, pg_advisory_xact_lock(hashtextextended(
                            'friend:' || length(lo) || ':' || lo || hi, 0))
                        FROM (SELECT LEAST(a, b) AS lo, GREATEST(a, b) AS hi
                              FROM (VALUES (?::text COLLATE "C", ?::text COLLATE "C")) ids(a,b)) pair
                        """)
                .params(actor, target)
                .query((rs, i) -> new Pair(rs.getString("lo"), rs.getString("hi")))
                .single();
    }

    boolean areFriends(Pair pair) {
        return db.sql(
                        "SELECT EXISTS (SELECT 1 FROM friendships WHERE user_low_id = ? AND user_high_id = ?)")
                .params(pair.low(), pair.high())
                .query(Boolean.class)
                .single();
    }

    void add(Pair pair) {
        db.sql("INSERT INTO friendships (user_low_id,user_high_id) VALUES (?,?)")
                .params(pair.low(), pair.high())
                .update();
    }

    boolean remove(Pair pair) {
        return db.sql("DELETE FROM friendships WHERE user_low_id = ? AND user_high_id = ?")
                        .params(pair.low(), pair.high())
                        .update()
                == 1;
    }

    String target(String nickname, String tag) {
        return db.sql("SELECT user_id FROM users WHERE nickname = ? AND tag = ?")
                .params(nickname, tag)
                .query(String.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.USER_NOT_FOUND));
    }

    UserResponse user(String userId) {
        return db.sql("SELECT user_id, nickname, tag FROM users WHERE user_id = ?")
                .param(userId)
                .query((rs, i) -> user(rs, 1))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.USER_NOT_FOUND));
    }

    List<UserResponse> friends(String actor) {
        return db.sql(
                        """
                        SELECT u.user_id, u.nickname, u.tag
                        FROM friendships f
                        JOIN users u ON u.user_id = CASE WHEN f.user_low_id = :actor
                                                          THEN f.user_high_id ELSE f.user_low_id END
                        WHERE f.user_low_id = :actor OR f.user_high_id = :actor
                        ORDER BY u.nickname, u.tag
                        """)
                .param("actor", actor)
                .query((rs, i) -> user(rs, 1))
                .list();
    }

    static UserResponse user(ResultSet rs, int start) throws SQLException {
        return new UserResponse(
                rs.getString(start),
                rs.getString(start + 1),
                rs.getString(start + 2),
                null,
                null,
                null);
    }

    private static final String REQUESTS =
            """
            SELECT r.request_id, r.created_at, s.user_id, s.nickname, s.tag,
                   t.user_id, t.nickname, t.tag
            FROM friend_requests r
            JOIN users s ON s.user_id = r.sender_id
            JOIN users t ON t.user_id = r.receiver_id
            """;

    private static FriendRequestResponse request(ResultSet rs, int index) throws SQLException {
        return new FriendRequestResponse(
                rs.getString("request_id"),
                user(rs, 3),
                user(rs, 6),
                rs.getTimestamp("created_at").toInstant());
    }

    List<FriendRequestResponse> requests(String actor) {
        return db.sql(
                        REQUESTS
                                + """
                                WHERE r.sender_id = ? OR r.receiver_id = ?
                                ORDER BY r.created_at DESC, r.request_id
                                """)
                .params(actor, actor)
                .query(FriendRepository::request)
                .list();
    }

    Optional<FriendRequestResponse> pending(Pair pair) {
        return db.sql(
                        REQUESTS
                                + """
                                WHERE LEAST(r.sender_id, r.receiver_id) = ?
                                  AND GREATEST(r.sender_id, r.receiver_id) = ?
                                """)
                .params(pair.low(), pair.high())
                .query(FriendRepository::request)
                .optional();
    }

    FriendRequestResponse create(String actor, String target) {
        String id = "fr_" + UUID.randomUUID();
        db.sql("INSERT INTO friend_requests (request_id,sender_id,receiver_id) VALUES (?,?,?)")
                .params(id, actor, target)
                .update();
        return db.sql(REQUESTS + "WHERE r.request_id = ?")
                .param(id)
                .query(FriendRepository::request)
                .single();
    }

    // 어느 쪽이 보냈든 응답을 기다리는 요청을 지운다.
    void removePending(Pair pair) {
        db.sql(
                        """
                        DELETE FROM friend_requests
                        WHERE LEAST(sender_id, receiver_id) = ?
                          AND GREATEST(sender_id, receiver_id) = ?
                        """)
                .params(pair.low(), pair.high())
                .update();
    }

    String sender(String id, String receiver) {
        return db.sql(
                        "SELECT sender_id FROM friend_requests WHERE request_id = ? AND receiver_id = ?")
                .params(id, receiver)
                .query(String.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    // 잠금을 기다리는 동안 요청이 처리되거나 새 요청으로 교체될 수 있다.
    String consume(String id, String receiver) {
        return db.sql(
                        "DELETE FROM friend_requests WHERE request_id = ? AND receiver_id = ? RETURNING sender_id")
                .params(id, receiver)
                .query(String.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }
}
