package com.pingpong.api.websocket;

import com.pingpong.api.glossary.TermResponse;

public record GlossaryUpdatedData(GlossaryAction action, TermResponse term) {}
