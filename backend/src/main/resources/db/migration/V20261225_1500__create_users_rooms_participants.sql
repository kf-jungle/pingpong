CREATE TABLE users (
    user_id text PRIMARY KEY CHECK (user_id ~ '[^[:space:]]'),
    nickname text NOT NULL,
    tag text NOT NULL CHECK (tag ~ '^[0-9]{4}$'),
    UNIQUE (nickname, tag)
);

-- 방 토큰의 구분자(.)와 Redis 키의 구분자(:)를 ID에 허용하지 않는다.
CREATE TABLE rooms (
    room_id text PRIMARY KEY CHECK (room_id ~ '^[^.:[:space:]]+$'),
    name text NOT NULL,
    game text NOT NULL,
    map text,
    capacity integer NOT NULL CHECK (capacity > 0),
    visibility text NOT NULL CHECK (visibility IN ('public', 'private'))
);

CREATE TABLE participants (
    participant_id text PRIMARY KEY CHECK (participant_id ~ '^[^.:[:space:]]+$'),
    room_id text NOT NULL REFERENCES rooms (room_id),
    user_id text REFERENCES users (user_id),
    guest_id text CHECK (guest_id ~ '[^[:space:]]'),
    number integer NOT NULL CHECK (number > 0),
    nickname text NOT NULL,
    is_host boolean NOT NULL,
    joined_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    left_at timestamptz,
    speak_lang text NOT NULL CHECK (speak_lang IN ('ko', 'en', 'ja', 'zh')),
    listen_lang text NOT NULL CHECK (listen_lang IN ('ko', 'en', 'ja', 'zh')),
    interpretation_on boolean NOT NULL,
    voice_clone_on boolean NOT NULL,
    voice_sample_id text CHECK (voice_sample_id ~ '[^[:space:]]'),
    transcript_consent boolean NOT NULL,
    ai_processing_consent boolean NOT NULL,
    voice_sample_consent boolean NOT NULL,
    CHECK (num_nonnulls(user_id, guest_id) = 1),
    CHECK (left_at >= joined_at)
);

-- 퇴장 이력은 보존하되 같은 방에서 번호 재사용과 재입장을 허용한다.
CREATE UNIQUE INDEX participants_active_number ON participants (room_id, number)
    WHERE left_at IS NULL;
CREATE UNIQUE INDEX participants_active_user ON participants (room_id, user_id)
    WHERE left_at IS NULL AND user_id IS NOT NULL;
CREATE UNIQUE INDEX participants_active_guest ON participants (room_id, guest_id)
    WHERE left_at IS NULL AND guest_id IS NOT NULL;
CREATE UNIQUE INDEX participants_active_host ON participants (room_id)
    WHERE left_at IS NULL AND is_host;
