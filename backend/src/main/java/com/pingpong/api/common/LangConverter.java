package com.pingpong.api.common;

import java.util.Locale;
import org.springframework.core.convert.converter.Converter;
import org.springframework.stereotype.Component;

/** 쿼리의 lang=ko 를 읽는다. Spring 은 기본으로 enum 의 대문자 이름만 받는다. */
@Component
class LangConverter implements Converter<String, Lang> {

    @Override
    public Lang convert(String source) {
        return Lang.valueOf(source.toUpperCase(Locale.ROOT));
    }
}
