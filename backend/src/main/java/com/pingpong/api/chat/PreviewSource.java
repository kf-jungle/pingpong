package com.pingpong.api.chat;

import com.pingpong.api.chat.MessageResponse.LinkPreview;
import java.io.IOException;
import java.net.InetAddress;
import java.net.Proxy;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import okhttp3.Dns;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import org.jsoup.Jsoup;
import org.springframework.stereotype.Component;

@Component
class PreviewSource {
    private static final int LIMIT = 256 * 1024;
    private static final Pattern TOKEN = Pattern.compile("(?i)(?:^|\\s)(https://[^\\s<>]+)");
    private static final Pattern STEAM =
            Pattern.compile(
                    "https://store\\.steampowered\\.com/app/([1-9][0-9]{0,9})(?:/[\\w%.-]*)?/?(?:\\?(?:l|snr|utm_source)=[\\w.-]+)?");

    // 사용자 URL 대신 앱 ID로 고정된 Steam 상점 주소를 만든다.
    record Target(String id) {
        String url() {
            return "https://store.steampowered.com/app/" + id + "/";
        }
    }

    static Optional<Target> first(String text) {
        var matcher = TOKEN.matcher(text.replaceAll("`[^`]*(?:`|$)", " "));
        while (matcher.find()) {
            String candidate = matcher.group(1).replaceFirst("[.,!)]++$", "");
            var steam = STEAM.matcher(candidate);
            if (steam.matches()) return Optional.of(new Target(steam.group(1)));
        }
        return Optional.empty();
    }

    private final OkHttpClient http =
            new OkHttpClient.Builder()
                    .proxy(Proxy.NO_PROXY)
                    .dns(PreviewSource::resolve)
                    .followRedirects(false)
                    .followSslRedirects(false)
                    .retryOnConnectionFailure(false)
                    .callTimeout(Duration.ofSeconds(4))
                    .connectTimeout(Duration.ofSeconds(2))
                    .readTimeout(Duration.ofSeconds(2))
                    .build();

    private static List<InetAddress> resolve(String host) throws UnknownHostException {
        if (!host.equals("store.steampowered.com")) throw new UnknownHostException();
        // 연결에 사용하는 DNS 응답에서 직접 고른 IPv4만 돌려준다.
        var addresses =
                Dns.SYSTEM.lookup(host).stream().filter(PreviewSource::publicAddress).toList();
        if (addresses.isEmpty()) throw new UnknownHostException();
        return addresses;
    }

    static boolean publicAddress(InetAddress address) {
        byte[] raw = address.getAddress();
        if (raw.length != 4
                || address.isSiteLocalAddress()
                || address.isLinkLocalAddress()
                || address.isLoopbackAddress()) return false;
        int a = raw[0] & 255, b = raw[1] & 255, c = raw[2] & 255;
        return a > 0
                && a < 224
                && !(a == 100 && b >= 64 && b <= 127)
                && !(a == 192 && (b == 0 || b == 88 && c == 99))
                && !(a == 198 && (b == 18 || b == 19 || b == 51 && c == 100))
                && !(a == 203 && b == 0 && c == 113);
    }

    Optional<LinkPreview> fetch(Target target) throws IOException {
        var request = new Request.Builder().url(target.url() + "?l=koreana").build();
        try (var response = http.newCall(request).execute()) {
            if (response.code() != 200 || response.body() == null) return Optional.empty();
            var body = response.body();
            if (!response.header("Content-Type", "")
                    .split(";", 2)[0]
                    .strip()
                    .equalsIgnoreCase("text/html")) return Optional.empty();
            // Steam 전체 페이지 대신 앞부분의 메타데이터만 읽는다.
            byte[] bytes = body.byteStream().readNBytes(LIMIT);
            return parse(target, new String(bytes, StandardCharsets.UTF_8));
        }
    }

    Optional<LinkPreview> parse(Target target, String data) {
        var head = Jsoup.parse(data).head();
        String title = head.select("meta[property=og:title]").attr("content");
        String description = head.select("meta[property=og:description]").attr("content");
        if (title.isBlank()) return Optional.empty();
        return Optional.of(
                new LinkPreview(target.url(), shorten(title, 120), shorten(description, 180)));
    }

    private static String shorten(String text, int limit) {
        String value = text.replaceAll("[\\p{Cc}\\p{Cf}\\s]+", " ").strip();
        return value.codePointCount(0, value.length()) <= limit
                ? value
                : value.substring(0, value.offsetByCodePoints(0, limit - 1)) + "…";
    }
}
