-- 채널을 지우면 환영 글도 그만 올린다.
ALTER TABLE servers
    ADD COLUMN welcome_channel_id text REFERENCES channels (channel_id) ON DELETE SET NULL,
    ADD COLUMN welcome_text text CHECK (welcome_text ~ '[^[:space:]]');

-- 환영 글은 들어온 멤버가 작성자인 채널 메시지다. 파티 초대처럼 종류로 구분한다.
ALTER TABLE messages
    DROP CONSTRAINT messages_invite_fields,
    ADD CONSTRAINT messages_invite_fields CHECK (
        (message_type IN ('TEXT', 'MEMBER_JOINED')
            AND num_nonnulls(invite_id, invite_room_id, invite_room_name, invite_status) = 0)
        OR (message_type = 'ROOM_INVITE'
            AND num_nonnulls(invite_id, invite_room_id, invite_room_name, invite_status) = 4
            AND invite_status = 'ACTIVE')
    );
