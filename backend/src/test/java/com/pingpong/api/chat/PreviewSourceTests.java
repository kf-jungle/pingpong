package com.pingpong.api.chat;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.InetAddress;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class PreviewSourceTests {
    private final PreviewSource source = new PreviewSource(JsonMapper.builder().build(), "");

    @Test
    void 공개_서비스의_ID만_남기고_코드와_비밀_주소는_제외한다() throws Exception {
        String video = "https://youtu.be/abcdefghijk?si=a123&t=20";
        var target = PreviewSource.first("한번 봐요 " + video).orElseThrow();
        assertThat(target.url()).isEqualTo("https://www.youtube.com/watch?v=abcdefghijk");
        assertThat(source.fetch(target)).isEmpty();
        assertThat(
                        PreviewSource.first(
                                "https://store.steampowered.com/app/620/Portal_2/?l=koreana"))
                .contains(new PreviewSource.Target("620", false));
        assertThat(PreviewSource.first("https://youtube.com/shorts/abcdefghijk")).contains(target);
        for (String skipped :
                List.of(
                        "`" + video + "`",
                        "\u0060\u0060\u0060\n" + video + "\n\u0060\u0060\u0060",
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
    void 공개_영상만_표시하고_트래킹_이미지는_무시한다() {
        var video = new PreviewSource.Target("abcdefghijk", true);
        String data =
                """
                {"items":[{"status":{"privacyStatus":"public"},"snippet":{"title":"경기","description":"연습"}}]}
                """;
        assertThat(source.parse(video, data).orElseThrow().title()).isEqualTo("경기");
        for (String status : List.of("private", "unlisted", "other"))
            assertThat(source.parse(video, data.replace("public", status))).isEmpty();
        assertThat(source.parse(video, "{}")).isEmpty();
        var game = new PreviewSource.Target("620", false);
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
        assertThat(source.fetch(new PreviewSource.Target("620", false)).orElseThrow().title())
                .contains("Portal 2");
    }
}
