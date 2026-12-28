package com.pingpong.api.glossary;

import java.util.Map;
import org.jspecify.annotations.Nullable;

/** 방에서 등록하거나 고친 용어. 번역은 그 방에서 입력한 언어만 담는다. */
record RoomTerm(
        String termId,
        String sourceText,
        String sourceLang,
        @Nullable String meaning,
        Map<String, String> translations,
        String createdBy) {}
