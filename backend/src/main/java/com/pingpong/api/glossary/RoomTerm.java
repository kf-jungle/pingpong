package com.pingpong.api.glossary;

import java.util.Map;
import org.jspecify.annotations.Nullable;

/** 방에서 등록하거나 고친 용어. 번역은 그 방에서 입력한 언어만 담는다. */
record RoomTerm(String termId, TermEntry entry, String createdBy) {

    @Nullable String game() {
        return entry.game();
    }

    String sourceText() {
        return entry.sourceText();
    }

    String sourceLang() {
        return entry.sourceLang();
    }

    @Nullable String meaning() {
        return entry.meaning();
    }

    Map<String, String> translations() {
        return entry.translations();
    }

    TermEntry.@Nullable AliasOwner aliasOf() {
        return entry.aliasOf();
    }
}
