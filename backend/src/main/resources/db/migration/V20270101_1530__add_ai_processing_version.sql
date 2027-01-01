-- 필수 동의의 내용이 바뀌면, 예전 안내를 보고 한 동의와 구분해야 한다.
-- 예전 동의는 지우지 않고 버전만 비워 둔다. 서버를 이전 버전으로 되돌려도 회원이 다시 동의하지 않고 쓸 수 있다.
ALTER TABLE users ADD COLUMN ai_processing_version text;
