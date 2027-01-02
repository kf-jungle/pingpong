ALTER TABLE server_role_delegations
    DROP CONSTRAINT server_role_delegations_action_check,
    ADD CONSTRAINT server_role_delegations_action_check
    CHECK (action IN ('manage_messages','moderate_members','manage_server','pin_messages'));

CREATE TABLE message_reactions (
    message_id text NOT NULL REFERENCES messages ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
    emoji text NOT NULL CHECK (emoji IN ('👍','👎','❤️','😂','😢','✅')),
    reaction_id bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
    display_order bigint NOT NULL,
    PRIMARY KEY (message_id, emoji, user_id)
);
CREATE INDEX reaction_people ON message_reactions(message_id,emoji,reaction_id);

-- 고정할 때마다 새 알림 한 건을 남기고 아직 해제되지 않은 알림만 현재 고정으로 본다.
ALTER TABLE messages
    ADD COLUMN pin_target text REFERENCES messages(message_id) ON DELETE CASCADE,
    ADD COLUMN unpinned_at timestamptz,
    ADD COLUMN reaction_version bigint NOT NULL DEFAULT 0,
    DROP CONSTRAINT messages_invite_fields,
    ADD CONSTRAINT messages_invite_fields CHECK (
        (message_type IN ('TEXT','MEMBER_JOINED','PIN_NOTICE') AND num_nonnulls(invite_id,invite_room_id,invite_room_name,invite_status)=0)
        OR (message_type='ROOM_INVITE' AND num_nonnulls(invite_id,invite_room_id,invite_room_name,invite_status)=4 AND invite_status='ACTIVE')
    ),
    ADD CONSTRAINT pin_notice_fields CHECK ((message_type='PIN_NOTICE')=(pin_target IS NOT NULL));
CREATE UNIQUE INDEX active_message_pin ON messages(pin_target)
    WHERE pin_target IS NOT NULL AND unpinned_at IS NULL AND deleted_at IS NULL;
CREATE INDEX channel_pins ON messages(channel_id,channel_seq DESC)
    WHERE pin_target IS NOT NULL AND unpinned_at IS NULL AND deleted_at IS NULL;
CREATE INDEX pin_history ON messages(pin_target) WHERE pin_target IS NOT NULL;

-- 원문을 지우는 모든 경로에서 같은 트랜잭션으로 알림과 반응도 정리한다.
CREATE FUNCTION clear_message_activity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM message_reactions WHERE message_id=NEW.message_id;
    IF NEW.pin_target IS NULL THEN
        UPDATE messages SET deleted_at=NEW.deleted_at,body=NULL
            WHERE pin_target=NEW.message_id AND deleted_at IS NULL;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER clear_message_activity AFTER UPDATE OF deleted_at ON messages
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION clear_message_activity();
