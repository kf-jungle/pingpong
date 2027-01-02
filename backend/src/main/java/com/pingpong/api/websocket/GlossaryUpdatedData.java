package com.pingpong.api.websocket;

import com.pingpong.api.glossary.TermResponse;
import org.jspecify.annotations.Nullable;

/**
 * @param term 바뀐 용어. {@code reload} 면 하나로 정할 수 없어 null 이다.
 */
public record GlossaryUpdatedData(GlossaryAction action, @Nullable TermResponse term) {}
