package com.pingpong.api.auth;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** 이메일마다 연속으로 틀린 횟수. 한도를 채우면 비밀번호를 새로 정할 때까지 비밀번호 로그인을 막는다. */
@Component
class LoginFailures {
    static final int LIMIT = 5;

    private final JdbcClient db;

    LoginFailures(JdbcClient db) {
        this.db = db;
    }

    /** 비밀번호를 확인하기 전에 먼저 센다. 나중에 세면 동시에 보낸 요청이 한도를 넘겨 시도한다. */
    int count(String email) {
        return db.sql(
                        """
                        INSERT INTO login_failures (email_hash, failures, last_failed_at)
                        VALUES (?, 1, clock_timestamp())
                        ON CONFLICT (email_hash) DO UPDATE SET
                            failures = LEAST(login_failures.failures, ?) + 1,
                            last_failed_at = clock_timestamp()
                        RETURNING failures
                        """)
                .params(EmailAddress.hash(email), LIMIT)
                .query(Integer.class)
                .single();
    }

    void clear(String email) {
        db.sql("DELETE FROM login_failures WHERE email_hash = ?")
                .param(EmailAddress.hash(email))
                .update();
    }

    /** 회원의 잠금은 시간이 지나도 풀지 않는다. 가입하지 않은 이메일의 기록만 지운다. */
    @Scheduled(fixedDelayString = "1d", initialDelayString = "10m")
    void removeUnknown() {
        db.sql(
                        """
                        DELETE FROM login_failures f
                        WHERE last_failed_at < clock_timestamp() - interval '30 days'
                          AND NOT EXISTS (
                              SELECT 1 FROM users
                              WHERE encode(sha256(convert_to(email, 'UTF8')), 'hex') = f.email_hash)
                        """)
                .update();
    }
}
