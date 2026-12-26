package com.pingpong.api.glossary;

import java.util.Map;

/** Redis 용어집의 용어 하나. 워커는 이 다섯 필드만 받으므로 필드를 늘리면 용어집을 읽지 못한다. */
record SnapshotTerm(
        String termId,
        String layer,
        String sourceText,
        String sourceLang,
        Map<String, String> translations) {}
