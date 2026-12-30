-- 뜻이 비어 있던 기본 용어를 채운다. 방 용어집 화면이 뜻을 함께 보여 주고 뜻으로도 찾는다.
UPDATE glossary_terms t
SET meaning = v.meaning
FROM (VALUES
    ('d_common_fall_back', '싸우던 곳에서 뒤로 빠짐'),
    ('d_common_trap', '적이 걸려들게 꾸민 상황'),
    ('d_fps_core_headshot', '머리를 맞힘'),
    ('d_fps_core_smoke', '연기로 시야를 가리는 투척 무기'),
    ('d_fps_core_flash', '적의 눈을 잠깐 멀게 하는 투척 무기'),
    ('d_pubg_erangel_pochinki', '에란겔 지명'),
    ('d_pubg_erangel_rozhok', '에란겔 지명'),
    ('d_pubg_erangel_yasnaya', '에란겔 지명'),
    ('d_pubg_erangel_gatka', '에란겔 지명'),
    ('d_pubg_erangel_primorsk', '에란겔 지명'),
    ('d_pubg_erangel_stalber', '에란겔 지명'),
    ('d_pubg_erangel_lipovka', '에란겔 지명'),
    ('d_pubg_erangel_severny', '에란겔 지명'),
    ('d_pubg_erangel_sosnovka', '에란겔 지명'),
    ('d_pubg_erangel_ferry_pier', '에란겔 지명'),
    ('d_pubg_erangel_quarry', '에란겔 지명')
) AS v (term_id, meaning)
WHERE t.term_id = v.term_id
    AND t.meaning IS NULL;
