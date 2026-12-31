CREATE TABLE notification_defaults (
    user_id text PRIMARY KEY REFERENCES users ON DELETE CASCADE,
    mode text NOT NULL DEFAULT 'ALL' CHECK (mode IN ('ALL','MENTIONS','MUTE')),
    mentions boolean NOT NULL DEFAULT true,
    allow_mentions_when_muted boolean NOT NULL DEFAULT false
);

CREATE TABLE notification_overrides (
    user_id text NOT NULL,
    server_id text NOT NULL,
    channel_id text REFERENCES channels ON DELETE CASCADE,
    mode text NOT NULL CHECK (mode IN ('ALL','MENTIONS','MUTE')),
    FOREIGN KEY (server_id,user_id) REFERENCES server_members ON DELETE CASCADE,
    UNIQUE NULLS NOT DISTINCT (user_id,server_id,channel_id)
);
