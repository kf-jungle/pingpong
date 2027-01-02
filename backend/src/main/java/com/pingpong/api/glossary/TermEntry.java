package com.pingpong.api.glossary;

import java.util.Map;
import org.jspecify.annotations.Nullable;

/**
 * 방과 저장한 용어집 사이를 오가는 용어의 내용.
 *
 * @param game 이 용어를 쓰는 게임. null 이면 어느 게임에서나 쓴다.
 * @param aliasOf 팀원을 부르는 별명이면 그 사람. 이때 번역은 모두 그 사람의 닉네임이다.
 */
record TermEntry(
        @Nullable String game,
        String sourceText,
        String sourceLang,
        @Nullable String meaning,
        Map<String, String> translations,
        @Nullable AliasOwner aliasOf) {

    /**
     * 별명의 주인
     *
     * @param nickname 닉네임. 방에 있는 사람이면 지금 쓰는 닉네임으로 바꿔 쓴다.
     * @param userId 회원 ID. 게스트는 방을 나가면 다시 알아볼 수 없어 null 이고 닉네임으로만 찾는다. 화면이나 AI 로 보내지 않는다.
     */
    record AliasOwner(String nickname, @Nullable String userId) {}
}
