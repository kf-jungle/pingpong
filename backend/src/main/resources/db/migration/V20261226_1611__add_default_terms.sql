-- 한 줄이 한국어→영어와 영어→한국어에 모두 쓰인다. 일본어와 중국어는 PP-39에서 더한다.
-- 워커는 소리가 비슷한 용어도 최대 3개까지 힌트로 쓴다.
--   - "푸시"는 "무시해"에, "밀타"·"밀파"는 "밀다가"에, "에드"는 "애들"에, "아드"는 "카드"·"아들"에 붙어 오역을 유발하므로 넣지 않는다.
--   - "밀타 발전소"는 길이가 길어 "밀다가"와 겹치지 않으므로 풀네임으로 둔다.
-- "베이팅"의 영어를 bait로 두면 "Don't take the bait"가 어색해져서 baiting으로 둔다.
-- "엄호"(cover)는 "Get behind cover!"를 "엄호 뒤로 가"로 바꿔서 넣지 않는다. 없어도 "cover me"는 제대로 번역된다.
INSERT INTO glossary_packs (pack_id, layer) VALUES
    ('common', 'COMMON'),
    ('fps_core', 'GENRE'),
    ('br_survival', 'MECHANIC'),
    ('pubg', 'GAME'),
    ('pubg_erangel', 'MAP');

INSERT INTO game_pack_links (game, map, pack_id) VALUES
    ('pubg', NULL, 'common'),
    ('pubg', NULL, 'fps_core'),
    ('pubg', NULL, 'br_survival'),
    ('pubg', NULL, 'pubg'),
    ('pubg', 'erangel', 'pubg_erangel');

INSERT INTO glossary_terms (term_id, pack_id, source_text, source_lang, meaning, translations) VALUES
    -- COMMON: 게임 공통 교전·체력 표현
    ('d_common_one_shot', 'common', '개피', 'ko', '체력이 거의 없음', '{"en": "one shot"}'),
    ('d_common_low_hp', 'common', '딸피', 'ko', '체력이 거의 없음', '{"en": "one shot"}'),
    ('d_common_half_health', 'common', '반피', 'ko', '체력이 절반쯤 남음', '{"en": "half health"}'),
    ('d_common_full_health', 'common', '풀피', 'ko', '체력이 가득 참', '{"en": "full health"}'),
    ('d_common_backup', 'common', '백업', 'ko', '도와주러 감', '{"en": "backup"}'),
    ('d_common_fall_back', 'common', '후퇴', 'ko', NULL, '{"en": "fall back"}'),
    ('d_common_trap', 'common', '함정', 'ko', NULL, '{"en": "trap"}'),
    ('d_common_baiting', 'common', '베이팅', 'ko', '미끼로 적을 끌어냄', '{"en": "baiting"}'),
    ('d_common_aggro', 'common', '어그로', 'ko', '적의 시선이나 공격을 끔', '{"en": "aggro"}'),
    ('d_common_flank_behind', 'common', '뒷치기', 'ko', '적의 뒤로 돌아 기습함', '{"en": "flank from behind"}'),

    -- GENRE (fps_core): FPS 공통 사격·투척·포지션
    ('d_fps_core_headshot', 'fps_core', '헤드샷', 'ko', NULL, '{"en": "headshot"}'),
    ('d_fps_core_peek', 'fps_core', '피킹', 'ko', '엄폐물 밖으로 잠깐 내다봄', '{"en": "peek"}'),
    ('d_fps_core_footsteps', 'fps_core', '사플', 'ko', '소리를 듣고 적의 위치를 파악함', '{"en": "listen for footsteps"}'),
    ('d_fps_core_smoke', 'fps_core', '연막', 'ko', NULL, '{"en": "smoke"}'),
    ('d_fps_core_flash', 'fps_core', '섬광', 'ko', NULL, '{"en": "flash"}'),
    ('d_fps_core_molotov', 'fps_core', '화염병', 'ko', '불을 붙이는 투척 무기', '{"en": "molotov"}'),
    ('d_fps_core_off_angle', 'fps_core', '역각', 'ko', '적이 예상하지 못한 각도', '{"en": "off-angle"}'),
    ('d_fps_core_clutch', 'fps_core', '클러치', 'ko', '불리한 상황에서 혼자 살아남아 이김', '{"en": "clutch"}'),
    ('d_fps_core_compensator', 'fps_core', '보정기', 'ko', '총기 반동을 줄이는 부착물', '{"en": "compensator"}'),

    -- MECHANIC (br_survival): 배틀로얄 공통 생존·파밍·자기장
    ('d_br_survival_knocked', 'br_survival', '기절', 'ko', '쓰러졌지만 아직 살릴 수 있음', '{"en": "knocked"}'),
    ('d_br_survival_confirm', 'br_survival', '확킬', 'ko', '기절한 적을 완전히 처치함', '{"en": "confirm the kill"}'),
    ('d_br_survival_revive', 'br_survival', '살려', 'ko', '기절한 팀원을 일으킴', '{"en": "revive"}'),
    ('d_br_survival_zone', 'br_survival', '자기장', 'ko', '줄어드는 안전 구역의 경계', '{"en": "zone"}'),
    ('d_br_survival_loot', 'br_survival', '파밍', 'ko', '장비를 주워 모음', '{"en": "loot"}'),
    ('d_br_survival_airdrop', 'br_survival', '보급', 'ko', '비행기가 떨어뜨리는 상자', '{"en": "airdrop"}'),
    ('d_br_survival_helmet', 'br_survival', '뚝배기', 'ko', '머리에 쓰는 방어구', '{"en": "helmet"}'),
    ('d_br_survival_camp', 'br_survival', '존버', 'ko', '한곳에 숨어서 버팀', '{"en": "camp"}'),
    ('d_br_survival_ridge', 'br_survival', '능선', 'ko', '언덕이나 산의 솟은 줄기', '{"en": "ridge"}'),
    ('d_br_survival_third_party', 'br_survival', '서드파티', 'ko', '교전 중인 팀에 다른 팀이 끼어듦', '{"en": "third party"}'),

    -- GAME (pubg): 배틀그라운드 장비·회복·탄약·배율·총기·시스템
    ('d_pubg_level_2_helmet', 'pubg', '2뚝', 'ko', '2등급 뚝배기', '{"en": "level 2 helmet"}'),
    ('d_pubg_level_2_armor', 'pubg', '2갑', 'ko', '2등급 조끼', '{"en": "level 2 vest"}'),
    ('d_pubg_level_2_vest', 'pubg', '2조끼', 'ko', '2등급 조끼', '{"en": "level 2 vest"}'),
    ('d_pubg_level_2_backpack', 'pubg', '2가방', 'ko', '2등급 배낭', '{"en": "level 2 backpack"}'),
    ('d_pubg_level_3', 'pubg', '3렙', 'ko', '가장 좋은 등급의 장비', '{"en": "level 3"}'),
    ('d_pubg_level_3_vest', 'pubg', '3조끼', 'ko', '가장 좋은 등급의 조끼', '{"en": "level 3 vest"}'),
    ('d_pubg_level_3_armor', 'pubg', '3갑', 'ko', '가장 좋은 등급의 조끼', '{"en": "level 3 vest"}'),
    ('d_pubg_level_3_helmet', 'pubg', '3뚝', 'ko', '가장 좋은 등급의 뚝배기', '{"en": "level 3 helmet"}'),
    ('d_pubg_level_3_backpack', 'pubg', '3가방', 'ko', '가장 큰 등급의 배낭', '{"en": "level 3 backpack"}'),
    ('d_pubg_first_aid', 'pubg', '구상', 'ko', '구급상자', '{"en": "first aid"}'),
    ('d_pubg_med_kit', 'pubg', '의키', 'ko', '체력을 전부 채우는 의료용 키트', '{"en": "med kit"}'),
    ('d_pubg_boost', 'pubg', '도핑', 'ko', '에너지 드링크나 진통제를 먹음', '{"en": "boost"}'),
    ('d_pubg_energy_drink', 'pubg', '드링크', 'ko', '에너지 드링크', '{"en": "energy drink"}'),
    ('d_pubg_adrenaline', 'pubg', '주사기', 'ko', '아드레날린 주사기', '{"en": "adrenaline syringe"}'),
    ('d_pubg_self_aed', 'pubg', '자가제세', 'ko', '스스로 기절에서 일어나는 자가제세동기', '{"en": "self-AED"}'),
    ('d_pubg_red_zone', 'pubg', '레드존', 'ko', '폭격이 떨어지는 구역', '{"en": "red zone"}'),
    ('d_pubg_ammo_556', 'pubg', '5탄', 'ko', '5.56mm 탄약', '{"en": "5.56 ammo"}'),
    ('d_pubg_ammo_762', 'pubg', '7탄', 'ko', '7.62mm 탄약', '{"en": "7.62 ammo"}'),
    ('d_pubg_ammo_9mm', 'pubg', '9탄', 'ko', '9mm 탄약', '{"en": "9mm ammo"}'),
    ('d_pubg_scope', 'pubg', '배율', 'ko', '멀리 보는 조준경', '{"en": "scope"}'),
    ('d_pubg_scope_3x', 'pubg', '3배', 'ko', '3배율 조준경', '{"en": "3x scope"}'),
    ('d_pubg_scope_4x', 'pubg', '4배', 'ko', '4배율 조준경', '{"en": "4x scope"}'),
    ('d_pubg_scope_6x', 'pubg', '6배', 'ko', '6배율 조준경', '{"en": "6x scope"}'),
    ('d_pubg_scope_8x', 'pubg', '8배', 'ko', '8배율 조준경', '{"en": "8x scope"}'),
    ('d_pubg_ext_mag', 'pubg', '대탄', 'ko', '대용량 탄창', '{"en": "extended mag"}'),
    ('d_pubg_ext_qd_mag', 'pubg', '대퀵', 'ko', '대용량 퀵드로우 탄창', '{"en": "extended quickdraw mag"}'),
    ('d_pubg_red_dot', 'pubg', '레돗', 'ko', '레드 도트 사이트', '{"en": "red dot"}'),
    ('d_pubg_awm', 'pubg', '에땁', 'ko', '보급 저격총 AWM', '{"en": "AWM"}'),
    ('d_pubg_kar98k', 'pubg', '카구팔', 'ko', '볼트액션 저격총 Kar98k', '{"en": "Kar98k"}'),
    ('d_pubg_m416', 'pubg', '엠포', 'ko', '돌격소총 M416', '{"en": "M416"}'),
    ('d_pubg_m24', 'pubg', '엠투포', 'ko', '볼트액션 저격총 M24', '{"en": "M24"}'),
    ('d_pubg_groza', 'pubg', '그로자', 'ko', '보급 돌격소총 Groza', '{"en": "Groza"}'),
    ('d_pubg_blue_chip', 'pubg', '블루칩', 'ko', '사망한 팀원을 부활시키는 칩', '{"en": "blue chip"}'),
    ('d_pubg_cooked_nade', 'pubg', '각폭', 'ko', '타이밍과 각도를 맞춰 던지는 수류탄', '{"en": "cooked grenade"}'),
    ('d_pubg_chicken_dinner', 'pubg', '치킨', 'ko', '최후의 1팀으로 우승함', '{"en": "chicken dinner"}'),
    ('d_pubg_uaz', 'pubg', '유아즈', 'ko', '사륜구동 차량 UAZ', '{"en": "UAZ"}'),

    -- MAP (pubg_erangel): 에란겔 주요 지명
    ('d_pubg_erangel_pochinki', 'pubg_erangel', '포친키', 'ko', NULL, '{"en": "Pochinki"}'),
    ('d_pubg_erangel_military_base', 'pubg_erangel', '밀베', 'ko', '밀리터리 베이스', '{"en": "Military Base"}'),
    ('d_pubg_erangel_mylta_power', 'pubg_erangel', '밀타 발전소', 'ko', '밀타 발전소', '{"en": "Mylta Power"}'),
    ('d_pubg_erangel_novo', 'pubg_erangel', '노보', 'ko', '노보레프노예', '{"en": "Novo"}'),
    ('d_pubg_erangel_georgopol', 'pubg_erangel', '지폴', 'ko', '게오르고폴', '{"en": "Georgopol"}'),
    ('d_pubg_erangel_rozhok', 'pubg_erangel', '로족', 'ko', NULL, '{"en": "Rozhok"}'),
    ('d_pubg_erangel_yasnaya', 'pubg_erangel', '야스나야', 'ko', NULL, '{"en": "Yasnaya"}'),
    ('d_pubg_erangel_gatka', 'pubg_erangel', '갓카', 'ko', NULL, '{"en": "Gatka"}'),
    ('d_pubg_erangel_primorsk', 'pubg_erangel', '프리모스크', 'ko', NULL, '{"en": "Primorsk"}'),
    ('d_pubg_erangel_stalber', 'pubg_erangel', '스탈버', 'ko', NULL, '{"en": "Stalber"}'),
    ('d_pubg_erangel_lipovka', 'pubg_erangel', '리포브카', 'ko', NULL, '{"en": "Lipovka"}'),
    ('d_pubg_erangel_severny', 'pubg_erangel', '세베르니', 'ko', NULL, '{"en": "Severny"}'),
    ('d_pubg_erangel_sosnovka', 'pubg_erangel', '소스노브카', 'ko', NULL, '{"en": "Sosnovka"}'),
    ('d_pubg_erangel_ferry_pier', 'pubg_erangel', '페리피어', 'ko', NULL, '{"en": "Ferry Pier"}'),
    ('d_pubg_erangel_quarry', 'pubg_erangel', '쿼리', 'ko', NULL, '{"en": "Quarry"}');
