-- 대상·발생 위치는 접수 당시의 식별자다. 방이나 대상이 지워져도 접수 기록은 만료까지 남긴다.
CREATE TABLE reports (
    report_id text PRIMARY KEY DEFAULT 'rpt_' || replace(gen_random_uuid()::text, '-', ''),
    reporter_id text REFERENCES users (user_id) ON DELETE SET NULL,
    target_type text NOT NULL,
    target_user_id text,
    target_message_id text,
    target_server_id text,
    reason_code text NOT NULL,
    description text CHECK (char_length(description) <= 500),
    context_type text NOT NULL,
    context_server_id text,
    context_channel_id text,
    context_room_id text,
    message_author_id text,
    message_snapshot text,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL,
    CHECK (num_nonnulls(target_user_id, target_message_id, target_server_id) = 1),
    CHECK ((target_type = 'USER' AND target_user_id IS NOT NULL)
        OR (target_type = 'MESSAGE' AND target_message_id IS NOT NULL)
        OR (target_type = 'SERVER' AND target_server_id IS NOT NULL)),
    CHECK (reporter_id <> target_user_id),
    CHECK ((target_type = 'USER' AND context_type IN ('PROFILE', 'PARTY_VOICE', 'SERVER_VOICE', 'SERVER_CHAT', 'DM'))
        OR (target_type = 'MESSAGE' AND context_type IN ('SERVER_CHAT', 'DM'))
        OR (target_type = 'SERVER' AND context_type = 'SERVER')),
    CHECK ((target_type = 'MESSAGE' AND message_author_id IS NOT NULL AND message_snapshot IS NOT NULL)
        OR (target_type <> 'MESSAGE' AND message_author_id IS NULL AND message_snapshot IS NULL)),
    CHECK (reason_code <> 'OTHER' OR (description IS NOT NULL AND description ~ '[^[:space:]]')),
    CHECK (expires_at = created_at + interval '2160 hours')
);

CREATE INDEX idx_reports_reporter_created ON reports (reporter_id, created_at);
CREATE UNIQUE INDEX uq_reports_reporter_message ON reports (reporter_id, target_message_id)
    WHERE target_message_id IS NOT NULL;
CREATE INDEX idx_reports_expires_at ON reports (expires_at);
