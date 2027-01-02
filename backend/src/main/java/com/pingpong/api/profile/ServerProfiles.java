package com.pingpong.api.profile;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.sql.ResultSet;
import java.sql.SQLException;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** 본인이 서버마다 직접 정한 닉네임과 자기소개. 다른 사람에게 보일 값은 server_member_profiles 뷰에서 읽는다. */
@Repository
class ServerProfiles {
    private final JdbcClient db;

    ServerProfiles(JdbcClient db) {
        this.db = db;
    }

    ServerProfileResponse get(String userId, String serverId) {
        return db.sql(
                        """
                        SELECT m.server_id, p.nickname, p.bio
                        FROM server_members m
                        LEFT JOIN server_profiles p
                            ON p.server_id = m.server_id AND p.user_id = m.user_id
                        WHERE m.server_id = ? AND m.user_id = ?
                        """)
                .params(serverId, userId)
                .query(ServerProfiles::map)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }

    /** null이면 그대로 두고 빈 문자열이면 지운다. */
    @Transactional
    ServerProfileResponse update(
            String userId, String serverId, @Nullable String nickname, @Nullable String bio) {
        // 저장하는 동안 탈퇴하지 못하게 한다. 메시지를 저장할 때의 FOR SHARE와는 함께 잡을 수 있다.
        db.sql(
                        """
                        SELECT 1 FROM server_members WHERE server_id = ? AND user_id = ?
                        FOR KEY SHARE
                        """)
                .params(serverId, userId)
                .query(Integer.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        // 보낸 항목만 바꿔야 다른 기기에서 동시에 저장한 항목이 남는다.
        return db.sql(
                        """
                        INSERT INTO server_profiles AS p (server_id, user_id, nickname, bio)
                        VALUES (:server, :user, nullif(:nickname, ''), nullif(:bio, ''))
                        ON CONFLICT (server_id, user_id) DO UPDATE SET
                            nickname = CASE WHEN CAST(:nickname AS text) IS NULL
                                THEN p.nickname ELSE excluded.nickname END,
                            bio = CASE WHEN CAST(:bio AS text) IS NULL
                                THEN p.bio ELSE excluded.bio END
                        RETURNING server_id, nickname, bio
                        """)
                .param("server", serverId)
                .param("user", userId)
                .param("nickname", nickname)
                .param("bio", bio)
                .query(ServerProfiles::map)
                .single();
    }

    private static ServerProfileResponse map(ResultSet rs, int row) throws SQLException {
        return new ServerProfileResponse(
                rs.getString("server_id"), rs.getString("nickname"), rs.getString("bio"));
    }
}
