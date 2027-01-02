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
    /** 가입 화면과 설정에서 보여 주는 약관과 AI 처리 안내의 버전. 문구가 바뀌면 함께 올린다. */
    public static final String NOTICE_VERSION = "account-v5";

    private static final int TAG_ATTEMPTS = 32;

    // 예전 안내에 한 동의는 아직 묻지 않은 것(null)으로 알려 다시 묻게 한다.
    private static final String PROFILE =
            """
            user_id, nickname, tag, email, speak_lang, listen_lang, status, bio, status_message,
            password_hash IS NOT NULL AS has_password,
            CASE WHEN ai_processing_consent AND ai_processing_version IS DISTINCT FROM '%s' THEN NULL
                 ELSE ai_processing_consent END AS ai_processing
            """
                    .formatted(NOTICE_VERSION);

    private static final String PASSWORD_LOGIN =
            "SELECT user_id, email, password_hash, login_version FROM users WHERE email IS NOT NULL AND ";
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

    /**
     * 비밀번호로 로그인하는 데 필요한 값.
     *
     * @param passwordHash Google 로만 가입했으면 null
     */
    public record PasswordLogin(
            String userId, String email, @Nullable String passwordHash, int loginVersion) {
        public boolean hasPassword() {
            return passwordHash != null;
        }

        // 로그에 찍혀도 이메일과 해시가 남지 않게 한다.
        @Override
        public String toString() {
            return "PasswordLogin[userId=" + userId + "]";
        }
    }

    public Optional<PasswordLogin> findByEmail(String email) {
        return passwordLogin("email = ?", email);
    }

    public Optional<PasswordLogin> findPasswordLogin(String userId) {
        return passwordLogin("user_id = ?", userId);
    }

    private Optional<PasswordLogin> passwordLogin(String condition, String value) {
        return db.sql(PASSWORD_LOGIN + condition)
                .param(value)
                .query((rs, row) ->
                        new PasswordLogin(
                                rs.getString("user_id"),
                                rs.getString("email"),
                                rs.getString("password_hash"),
                                rs.getInt("login_version")))
                .optional();
    }

    public int loginVersion(String userId) {
        return db.sql("SELECT login_version FROM users WHERE user_id = ?")
                .param(userId)
                .query(Integer.class)
                .single();
    }

    /** 로그인한 뒤 비밀번호가 바뀌지 않았거나, 비밀번호를 직접 바꾼 기기인지. */
    public boolean isCurrentLogin(String userId, int loginVersion, UUID sessionRef) {
        return db.sql(
                        """
                        SELECT EXISTS (SELECT 1 FROM users
                            WHERE user_id = ? AND (login_version = ? OR kept_session_ref = ?))
                        """)
                .params(userId, loginVersion, sessionRef)
                .query(Boolean.class)
                .single();
    }

    /** 확인한 비밀번호가 그대로일 때만 바꾼다. keptSession 만 로그인을 유지한다. */
    public boolean changePassword(PasswordLogin checked, String hash, UUID keptSession) {
        return db.sql(
                                """
                                UPDATE users SET password_hash = ?, login_version = login_version + 1,
                                    kept_session_ref = ?
                                WHERE user_id = ?
                                  AND password_hash IS NOT DISTINCT FROM CAST(? AS text)
                                """)
                        .params(hash, keptSession, checked.userId(), checked.passwordHash())
                        .update()
                == 1;
    }

    /** 이메일로 본인을 확인한 뒤 바꾼다. 로그인을 유지하는 기기가 없다. */
    public void resetPassword(String userId, String hash) {
        db.sql(
                        """
                        UPDATE users SET password_hash = ?, login_version = login_version + 1,
                            kept_session_ref = NULL
                        WHERE user_id = ?
                        """)
                .params(hash, userId)
                .update();
    }

    /** 같은 가입 요청이 겹치면 먼저 만든 계정을 돌려준다. 약관과 AI 처리에 동의했는지는 부르는 쪽이 확인한다. */
    public String createFromGoogle(
            String sub,
            String email,
            String nickname,
            Lang speakLang,
            Lang listenLang,
            String termsVersion,
            boolean autoVoice) {
        return create(sub, null, email, nickname, speakLang, listenLang, termsVersion, autoVoice);
    }

    /** 이메일 주인인지와 약관·AI 처리 동의는 부르는 쪽이 확인한다. */
    public String createFromEmail(
            String email,
            String passwordHash,
            String nickname,
            Lang speakLang,
            Lang listenLang,
            String termsVersion,
            boolean autoVoice) {
        return create(
                null,
                passwordHash,
                email,
                nickname,
                speakLang,
                listenLang,
                termsVersion,
                autoVoice);
    }

    private String create(
            @Nullable String sub,
            @Nullable String passwordHash,
            String email,
            String nickname,
            Lang speakLang,
            Lang listenLang,
            String termsVersion,
            boolean autoVoice) {
        for (int i = 0; i < TAG_ATTEMPTS; i++) {
            var userId = "u_" + UUID.randomUUID();
            int created =
                    db.sql(
                                    """
                                    INSERT INTO users (user_id, nickname, tag, google_sub,
                                        password_hash, email, speak_lang, listen_lang,
                                        terms_accepted_at, terms_version,
                                        ai_processing_consent, ai_processing_changed_at,
                                        ai_processing_version, auto_voice_consent_at)
                                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, clock_timestamp(), ?, true,
                                        clock_timestamp(), ?, CASE WHEN ? THEN clock_timestamp() END)
                                    ON CONFLICT DO NOTHING
                                    """)
                            .params(
                                    userId,
                                    nickname,
                                    String.format(Locale.ROOT, "%04d", random.nextInt(10_000)),
                                    sub,
                                    passwordHash,
                                    email,
                                    key(speakLang),
                                    key(listenLang),
                                    termsVersion,
                                    NOTICE_VERSION,
                                    autoVoice)
                            .update();
            if (created == 1) return userId;
            var existing = sub == null ? Optional.<String>empty() : findByGoogle(sub);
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

    /** null이면 그대로 둔다. 자기소개와 상태 메시지는 빈 문자열이면 지운다. */
    MyProfileResponse update(
            String userId,
            @Nullable String nickname,
            @Nullable Lang speakLang,
            @Nullable Lang listenLang,
            @Nullable Boolean aiProcessing,
            @Nullable String status,
            @Nullable String bio,
            @Nullable String statusMessage) {
        try {
            return db.sql(
                            """
                            UPDATE users SET
                                nickname = COALESCE(CAST(:nickname AS text), nickname),
                                speak_lang = COALESCE(CAST(:speak AS text), speak_lang),
                                listen_lang = COALESCE(CAST(:listen AS text), listen_lang),
                                status = COALESCE(CAST(:status AS text), status),
                                bio = CASE WHEN CAST(:bio AS text) IS NULL THEN bio
                                    ELSE nullif(:bio, '') END,
                                status_message = CASE WHEN CAST(:message AS text) IS NULL
                                    THEN status_message ELSE nullif(:message, '') END,
                                auto_voice_consent_at = CASE WHEN CAST(:ai AS boolean) IS FALSE
                                    THEN NULL ELSE auto_voice_consent_at END,
                                ai_processing_changed_at =
                                    CASE WHEN CAST(:ai AS boolean) IS NULL
                                           OR (CAST(:ai AS boolean) IS NOT DISTINCT FROM ai_processing_consent
                                               AND (NOT CAST(:ai AS boolean)
                                                    OR ai_processing_version IS NOT DISTINCT FROM :version))
                                         THEN ai_processing_changed_at ELSE clock_timestamp() END,
                                ai_processing_version =
                                    CASE WHEN CAST(:ai AS boolean) THEN :version
                                         ELSE ai_processing_version END,
                                ai_processing_consent =
                                    COALESCE(CAST(:ai AS boolean), ai_processing_consent)
                            WHERE user_id = :id RETURNING
                            """
                                    + PROFILE)
                    .param("nickname", nickname)
                    .param("speak", speakLang == null ? null : key(speakLang))
                    .param("listen", listenLang == null ? null : key(listenLang))
                    .param("ai", aiProcessing)
                    .param("status", status)
                    .param("bio", bio)
                    .param("message", statusMessage)
                    .param("version", NOTICE_VERSION)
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
     * <p>방 입장과 달리 요청에 동의가 함께 오지 않으므로, 아직 묻지 않았거나 예전 안내에 동의한 계정도 거절한다.
     */
    public void requireAiConsent(String userId) {
        var consent =
                db.sql(
                                """
                                SELECT ai_processing_consent IS TRUE
                                   AND ai_processing_version IS NOT DISTINCT FROM ?
                                FROM users WHERE user_id = ?
                                """)
                        .params(NOTICE_VERSION, userId)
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
                rs.getBoolean("has_password"),
                rs.getString("email"),
                lang(rs.getString("speak_lang")),
                lang(rs.getString("listen_lang")),
                (Boolean) rs.getObject("ai_processing"),
                rs.getString("status"),
                rs.getString("bio"),
                rs.getString("status_message"));
    }

    private static String key(Lang lang) {
        return lang.name().toLowerCase(Locale.ROOT);
    }

    private static @Nullable Lang lang(@Nullable String key) {
        return key == null ? null : Lang.valueOf(key.toUpperCase(Locale.ROOT));
    }
}
