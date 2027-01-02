package com.pingpong.api.glossary;

import java.util.Map;
import org.jspecify.annotations.Nullable;

/**
 * 방과 저장한 용어집 사이를 오가는 용어의 내용.
 *
 * @param game 이 용어를 쓰는 게임. null 이면 어느 게임에서나 쓴다.
 */
record TermEntry(
        @Nullable String game,
        String sourceText,
        String sourceLang,
        @Nullable String meaning,
        Map<String, String> translations) {}
