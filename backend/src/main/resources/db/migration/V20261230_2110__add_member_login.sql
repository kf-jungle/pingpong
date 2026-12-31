-- 이메일로 가입한 회원에게는 google_sub 가 없고, 이 파일 전에 만든 회원에게는 모든 값이 없으므로 NULL 을 허용한다.
ALTER TABLE users
    ADD COLUMN google_sub text UNIQUE,
    -- 소문자로만 저장해야 대소문자만 다른 같은 주소가 두 계정이 되지 않는다.
    ADD COLUMN email text UNIQUE CHECK (email = lower(email)),
    ADD COLUMN speak_lang text CHECK (speak_lang IN ('ko', 'en', 'ja', 'zh')),
    ADD COLUMN listen_lang text CHECK (listen_lang IN ('ko', 'en', 'ja', 'zh')),
    ADD COLUMN terms_accepted_at timestamptz,
    ADD COLUMN terms_version text,
    -- NULL 은 계정 동의를 받은 적이 없다는 뜻이다. 거절(false)과 구분한다.
    ADD COLUMN ai_processing_consent boolean,
    ADD COLUMN ai_processing_changed_at timestamptz;
