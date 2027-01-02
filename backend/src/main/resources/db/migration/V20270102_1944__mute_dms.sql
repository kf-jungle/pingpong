-- DM은 서버에 속하지 않아 notification_overrides에 넣을 수 없다. 명단에 두면 그룹에서 나갈 때 함께 지워진다.
ALTER TABLE dm_members ADD COLUMN muted boolean NOT NULL DEFAULT false;
