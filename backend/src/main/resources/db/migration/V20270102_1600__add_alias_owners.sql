-- 팀원을 부르는 별명은 그 사람의 닉네임으로 통역하고, 음성 명령에서 그 사람을 찾는 데 쓴다.
-- 회원이 탈퇴하면 그 사람을 부르던 말도 남기지 않는다.
ALTER TABLE room_terms
    ADD COLUMN alias_nickname text,
    ADD COLUMN alias_user_id text REFERENCES users (user_id) ON DELETE CASCADE,
    ADD CHECK (alias_user_id IS NULL OR alias_nickname IS NOT NULL);
CREATE INDEX room_terms_by_alias_user ON room_terms (alias_user_id);

ALTER TABLE glossary_set_terms
    ADD COLUMN alias_nickname text,
    ADD COLUMN alias_user_id text REFERENCES users (user_id) ON DELETE CASCADE,
    ADD CHECK (alias_user_id IS NULL OR alias_nickname IS NOT NULL);
CREATE INDEX glossary_set_terms_by_alias_user ON glossary_set_terms (alias_user_id);
