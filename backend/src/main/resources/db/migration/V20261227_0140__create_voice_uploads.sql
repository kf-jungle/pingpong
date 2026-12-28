-- 입장 전 업로드만 관리한다. 소유자와 크기를 확인하기 전에는 복제에 쓰지 않는다.
CREATE TABLE voice_uploads (
    sample_id text PRIMARY KEY,
    owner_type text NOT NULL CHECK (owner_type IN ('MEMBER', 'GUEST')),
    owner_id text NOT NULL,
    content_type text NOT NULL,
    size_bytes bigint NOT NULL CHECK (size_bytes > 0),
    expires_at timestamptz NOT NULL,
    purge_at timestamptz NOT NULL,
    deleted boolean NOT NULL DEFAULT false
);
CREATE INDEX voice_uploads_purge ON voice_uploads (purge_at);
CREATE INDEX voice_uploads_owner ON voice_uploads (owner_type, owner_id);
