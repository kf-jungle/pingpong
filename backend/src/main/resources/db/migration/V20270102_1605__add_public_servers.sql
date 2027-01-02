-- 이미 만든 서버는 소유자가 공개로 바꿀 때까지 비공개다.
ALTER TABLE servers
    ADD COLUMN visibility text NOT NULL DEFAULT 'private'
        CHECK (visibility IN ('public', 'private')),
    -- 대표 게임 키. 게임 목록은 코드에 있어 여기서 값을 제한하지 않는다. 고르지 않았으면 NULL 이다.
    ADD COLUMN game text;

-- 서비스 운영자만 DB 에서 바꾼다. 'business' 인 소유자의 공개 서버에 공식 표시가 붙는다.
ALTER TABLE users
    ADD COLUMN account_type text NOT NULL DEFAULT 'personal'
        CHECK (account_type IN ('personal', 'business'));
