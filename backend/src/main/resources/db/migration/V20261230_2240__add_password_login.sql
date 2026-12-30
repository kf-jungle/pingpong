ALTER TABLE users
    -- Google 로만 가입한 회원은 NULL 이다. 알고리즘과 계산 설정이 값 안에 함께 들어 있다.
    ADD COLUMN password_hash text,
    -- 비밀번호가 바뀔 때마다 올린다. 로그인할 때 기억한 번호와 다르면 끝난 로그인이다.
    ADD COLUMN login_version integer NOT NULL DEFAULT 0,
    -- 설정에서 비밀번호를 바꾼 기기. 번호가 달라도 이 기기의 로그인은 유지한다.
    ADD COLUMN kept_session_ref uuid;

-- 연속으로 틀린 횟수다. 가입하지 않은 이메일도 똑같이 세야 잠기는지로 가입 여부를 알아낼 수 없다.
CREATE TABLE login_failures (
    -- 가입하지 않은 사람의 이메일 주소를 모으지 않도록 해시만 저장한다.
    email_hash text PRIMARY KEY,
    failures integer NOT NULL,
    last_failed_at timestamptz NOT NULL
);
