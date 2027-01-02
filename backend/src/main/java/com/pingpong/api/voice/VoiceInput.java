package com.pingpong.api.voice;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

// 동의와 녹음 길이는 JSON 타입이 정확히 일치해야 한다. 다른 API의 변환 규칙은 바꾸지 않는다.
public final class VoiceInput {
    private VoiceInput() {}

    public static final class Flag extends ValueDeserializer<Boolean> {
        @Override
        public Boolean deserialize(JsonParser parser, DeserializationContext context) {
            return parser.getBooleanValue();
        }
    }

    static final class Samples extends ValueDeserializer<Integer> {
        @Override
        public Integer deserialize(JsonParser parser, DeserializationContext context) {
            if (!parser.hasToken(JsonToken.VALUE_NUMBER_INT))
                return context.reportInputMismatch(this, "Expected integer sample count");
            return parser.getIntValue();
        }
    }

    static final class Bytes extends ValueDeserializer<Long> {
        @Override
        public Long deserialize(JsonParser parser, DeserializationContext context) {
            if (!parser.hasToken(JsonToken.VALUE_NUMBER_INT))
                return context.reportInputMismatch(this, "Expected integer byte count");
            return parser.getLongValue();
        }
    }
}
