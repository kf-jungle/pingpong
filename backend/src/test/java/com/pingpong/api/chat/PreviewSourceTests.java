package com.pingpong.api.chat;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.InetAddress;
import java.util.List;
import org.junit.jupiter.api.Test;

class PreviewSourceTests {
    private final PreviewSource source = new PreviewSource();

    @Test
    void 유튜브는_조회하지_않고_함께_보낸_스팀_링크만_선택한다() {
        String steam = "https://store.steampowered.com/app/620/Portal_2/?l=koreana";
        for (String video :
                List.of(
                        "https://www.youtube.com/watch?v=abcdefghijk",
                        "https://m.youtube.com/watch?v=abcdefghijk",
                        "https://youtu.be/abcdefghijk?si=a123&t=20",
                        "https://youtube.com/shorts/abcdefghijk")) {
            assertThat(PreviewSource.first(video)).isEmpty();
            assertThat(PreviewSource.first(video + " " + steam))
                    .contains(new PreviewSource.Target("620"));
        }
    }

    @Test
    void 코드와_비밀_주소는_제외한다() throws Exception {
        String steam = "https://store.steampowered.com/app/620/";
        for (String skipped :
                List.of(
                        "`" + steam + "`",
                        "```\n" + steam + "\n```",
                        "https://www.youtube.com.evil.test/watch?v=abcdefghijk",
                        "http://youtu.be/abcdefghijk",
                        "https://youtu.be/abcdefghijk?token=secret",
                        "https://store.steampowered.com/app/10/?key=x",
                        "https://example.org/",
                        "https://127.0.0.1/")) assertThat(PreviewSource.first(skipped)).isEmpty();
        for (String ip :
                List.of(
                        "127.0.0.1",
                        "10.0.0.1",
                        "169.254.169.254",
                        "100.64.0.1",
                        "192.168.0.1",
                        "::1"))
            assertThat(PreviewSource.publicAddress(InetAddress.getByName(ip))).isFalse();
    }

    @Test
    void 스팀_상점의_제목과_설명만_읽고_트래킹_이미지는_무시한다() {
        var game = new PreviewSource.Target("620");
        assertThat(source.parse(game, "<title>로그인</title>")).isEmpty();
        var card =
                source.parse(
                                game,
                                "<meta property='og:title' content='A &amp; B'><meta property='og:image' content='https://example.org'><meta property='og:description' content='설명'>")
                        .orElseThrow();
        assertThat(card.title()).isEqualTo("A & B");
        assertThat(card.description()).isEqualTo("설명");
    }

    @Test
    @org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(
            named = "PP112_LIVE",
            matches = "1")
    void 실제_상점_공개_메타데이터를_확인한다() throws Exception {
        assertThat(source.fetch(new PreviewSource.Target("620")).orElseThrow().title())
                .contains("Portal 2");
    }
}
