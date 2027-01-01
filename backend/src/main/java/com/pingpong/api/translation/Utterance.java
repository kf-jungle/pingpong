package com.pingpong.api.translation;

import com.pingpong.api.common.Lang;
import java.time.Instant;
import java.util.Map;

/**
 * 잠깐 보관하는 말 한 번의 글.
 *
 * @param speakerId 말한 참여자
 * @param expiresAt 이 시각이 지나면 서버와 화자의 화면에서 지운다
 * @param translations 통역한 언어별 번역문
 * @param checks 이미 만든 확인 결과. 키는 청자가 들은 언어다
 */
record Utterance(
        String utteranceId,
        String speakerId,
        Lang sourceLang,
        String sourceText,
        Instant expiresAt,
        Map<Lang, String> translations,
        Map<Lang, UtteranceCheck> checks) {}
