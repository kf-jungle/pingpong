-- 참여자가 삭제되어도 지연된 재시도가 새 방이나 참여자를 만들지 않게 요청 ID는 남긴다.
CREATE TABLE room_entry_requests (
    request_id uuid PRIMARY KEY,
    participant_id text UNIQUE REFERENCES participants (participant_id) ON DELETE SET NULL,
    fingerprint bytea NOT NULL CHECK (octet_length(fingerprint) = 32)
);
