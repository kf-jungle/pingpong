-- 필수 동의에 통화 중 받아쓴 글과 번역문의 30분 보관, 통역 확인 때의 OpenAI 전송을 더했다.
-- 전에 동의한 회원은 이 내용을 본 적이 없으므로 아직 묻지 않은 상태(NULL)로 되돌려 다음 입장에서 다시 묻는다.
-- 동의를 끈 회원(false)은 그대로 둔다.
UPDATE users SET ai_processing_consent = NULL, ai_processing_changed_at = NULL
WHERE ai_processing_consent;
