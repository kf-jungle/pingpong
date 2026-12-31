package com.pingpong.api.profile;

import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.security.SecureRandom;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class MemberAccounts {
    private static final int TAG_ATTEMPTS = 32;
    private static final String PROFILE =
            "user_id, nickname, tag, email, speak_lang, listen_lang, ai_processing_consent";
    private final SecureRandom random = new SecureRandom();
    private final JdbcClient db;

    MemberAccounts(JdbcClient db) {
        this.db = db;
    }

    /** 이메일은 바뀔 수 있어 Google 이 계정마다 주는 고정 값(sub)으로만 찾는다. */
    public Optional<String> findByGoogle(String sub) {
        return db.sql("SELECT user_id FROM users WHERE google_sub = ?")
                .param(sub)
                .query(String.class)
                .optional();
    }

    public boolean emailTaken(String email) {
        return db.sql("SELECT EXISTS (SELECT 1 FROM users WHERE email = ?)")
                .param(email)
                .query(Boolean.class)
                .single();
    }

    /** 같은 가입 요청이 겹치면 먼저 만든 계정을 돌려준다. 약관과 AI 처리에 동의했는지는 부르는 쪽이 확인한다. */
    public String createFromGoogle(
            String sub,
            String email,
            String nickname,
            Lang speakLang,
            Lang listenLang,
            String termsVersion) {
        for (int i = 0; i < TAG_ATTEMPTS; i++) {
            var userId = "u_" + UUID.randomUUID();
            int created =
                    db.sql(
                                    """
                                    INSERT INTO users (user_id, nickname, tag, google_sub, email,
                                        speak_lang, listen_lang, terms_accepted_at, terms_version,
                                        ai_processing_consent, ai_processing_changed_at)
                                    VALUES (?, ?, ?, ?, ?, ?, ?, clock_timestamp(), ?, true,
                                        clock_timestamp())
                                    ON CONFLICT DO NOTHING
                                    """)
                            .params(
                                    userId,
                                    nickname,
                                    String.format(Locale.ROOT, "%04d", random.nextInt(10_000)),
                                    sub,
                                    email,
                                    key(speakLang),
                                    key(listenLang),
                                    termsVersion)
                            .update();
            if (created == 1) return userId;
            var existing = findByGoogle(sub);
            if (existing.isPresent()) return existing.get();
            if (emailTaken(email)) throw new ApiException(ErrorCode.EMAIL_TAKEN);
        }
        throw new ApiException(ErrorCode.NICKNAME_TAKEN);
    }

    Optional<MyProfileResponse> find(String userId) {
        return db.sql("SELECT " + PROFILE + " FROM users WHERE user_id = ?")
                .param(userId)
                .query(MemberAccounts::profile)
                .optional();
    }

    public MyProfileResponse get(String userId) {
        return find(userId).orElseThrow(() -> new ApiException(ErrorCode.LOGIN_REQUIRED));
    }

    MyProfileResponse update(
            String userId,
            @Nullable String nickname,
            @Nullable Lang speakLang,
            @Nullable Lang listenLang,
            @Nullable Boolean aiProcessing) {
        try {
            return db.sql(
                            """
                            UPDATE users SET
                                nickname = COALESCE(CAST(:nickname AS text), nickname),
                                speak_lang = COALESCE(CAST(:speak AS text), speak_lang),
                                listen_lang = COALESCE(CAST(:listen AS text), listen_lang),
                                ai_processing_changed_at =
                                    CASE WHEN CAST(:ai AS boolean) IS NULL
                                           OR CAST(:ai AS boolean) IS NOT DISTINCT FROM ai_processing_consent
                                         THEN ai_processing_changed_at ELSE clock_timestamp() END,
                                ai_processing_consent =
                                    COALESCE(CAST(:ai AS boolean), ai_processing_consent)
                            WHERE user_id = :id RETURNING
                            """
                                    + PROFILE)
                    .param("nickname", nickname)
                    .param("speak", speakLang == null ? null : key(speakLang))
                    .param("listen", listenLang == null ? null : key(listenLang))
                    .param("ai", aiProcessing)
                    .param("id", userId)
                    .query(MemberAccounts::profile)
                    .optional()
                    .orElseThrow(() -> new ApiException(ErrorCode.LOGIN_REQUIRED));
        } catch (DuplicateKeyException taken) {
            throw new ApiException(ErrorCode.NICKNAME_TAKEN);
        }
    }

    /**
     * 방에 들어갈 때 마지막 언어를 저장하고 계정 동의를 확인한다.
     *
     * <p>입장 트랜잭션 안에서 회원 행을 잠근다. 동의를 끄는 요청은 입장이 끝난 뒤 그 방까지 정리하거나, 먼저 끝나서 입장을 막는다.
     */
    public void enterRoom(String userId, Lang speakLang, Lang listenLang) {
        var consent =
                db.sql(
                                """
                                UPDATE users SET speak_lang = ?, listen_lang = ? WHERE user_id = ?
                                RETURNING ai_processing_consent IS NOT FALSE
                                """)
                        .params(key(speakLang), key(listenLang), userId)
                        .query(Boolean.class)
                        .optional()
                        .orElseThrow(() -> new ApiException(ErrorCode.LOGIN_REQUIRED));
        if (!consent) throw new ApiException(ErrorCode.CONSENT_REQUIRED);
    }

    /**
     * 적은 글을 외부 AI 로 보내기 전에 계정 동의를 확인한다.
     *
     * <p>방 입장과 달리 요청에 동의가 함께 오지 않으므로, 아직 묻지 않은 계정도 거절한다.
     */
    public void requireAiConsent(String userId) {
        var consent =
                db.sql("SELECT ai_processing_consent IS TRUE FROM users WHERE user_id = ?")
                        .param(userId)
                        .query(Boolean.class)
                        .optional()
                        .orElseThrow(() -> new ApiException(ErrorCode.LOGIN_REQUIRED));
        if (!consent) throw new ApiException(ErrorCode.CONSENT_REQUIRED);
    }

    private static MyProfileResponse profile(ResultSet rs, int row) throws SQLException {
        return new MyProfileResponse(
                rs.getString("user_id"),
                rs.getString("nickname"),
                rs.getString("tag"),
                null,
                false,
                rs.getString("email"),
                lang(rs.getString("speak_lang")),
                lang(rs.getString("listen_lang")),
                (Boolean) rs.getObject("ai_processing_consent"));
    }

    private static String key(Lang lang) {
        return lang.name().toLowerCase(Locale.ROOT);
    }

    private static @Nullable Lang lang(@Nullable String key) {
        return key == null ? null : Lang.valueOf(key.toUpperCase(Locale.ROOT));
    }
}
