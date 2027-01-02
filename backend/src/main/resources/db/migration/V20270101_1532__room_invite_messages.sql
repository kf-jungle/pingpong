-- 방이 종료돼도 DM에는 보낼 당시의 방 이름과 상태만 남는다. 입장 코드는 저장하지 않는다.
ALTER TABLE messages
    ADD COLUMN message_type text NOT NULL DEFAULT 'TEXT',
    ADD COLUMN invite_id text,
    ADD COLUMN invite_room_id text,
    ADD COLUMN invite_room_name text,
    ADD COLUMN invite_status text,
    ADD CONSTRAINT messages_invite_fields CHECK (
        (message_type = 'TEXT' AND num_nonnulls(invite_id, invite_room_id, invite_room_name, invite_status) = 0)
        OR (message_type = 'ROOM_INVITE'
            AND num_nonnulls(invite_id, invite_room_id, invite_room_name, invite_status) = 4
            AND invite_status = 'ACTIVE')
    );

-- R104 재시도는 DM이 달라져도 같은 발신자에게 한 번만 허용한다.
CREATE UNIQUE INDEX messages_invite_request ON messages (author_id, client_message_id)
    WHERE message_type = 'ROOM_INVITE';
CREATE UNIQUE INDEX messages_invite_once ON messages (invite_id)
    WHERE message_type = 'ROOM_INVITE';
