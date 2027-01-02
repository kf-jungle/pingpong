-- 규칙이 없으면 NULL 이다. 번호는 규칙을 새로 쓰거나 고칠 때마다 오른다.
ALTER TABLE servers
    ADD COLUMN rules text CHECK (rules ~ '[^[:space:]]'),
    ADD COLUMN rules_version integer NOT NULL DEFAULT 0;

-- 동의는 들어올 때 한 번만 받는다. 규칙이 생기기 전에 들어온 멤버는 비어 있다.
-- 읽은 번호가 서버의 번호보다 작으면 화면에 빨간 점을 보인다.
ALTER TABLE server_members
    ADD COLUMN agreed_rules_version integer,
    ADD COLUMN agreed_rules_at timestamptz,
    ADD COLUMN seen_rules_version integer NOT NULL DEFAULT 0,
    ADD CONSTRAINT server_members_agreement
        CHECK ((agreed_rules_version IS NULL) = (agreed_rules_at IS NULL));
