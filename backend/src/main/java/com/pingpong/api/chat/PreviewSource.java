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
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

@Component
class PreviewSource {
    private static final int LIMIT = 256 * 1024;
    private static final Pattern TOKEN = Pattern.compile("(?i)(?:^|\\s)(https://[^\\s<>]+)");
    private static final Pattern STEAM =
            Pattern.compile(
                    "https://store\\.steampowered\\.com/app/([1-9][0-9]{0,9})(?:/[\\w%.-]*)?/?(?:\\?(?:l|snr|utm_source)=[\\w.-]+)?");
    private static final Pattern YOUTUBE =
            Pattern.compile(
                    "https://(?:(?:www\\.|m\\.)?youtube\\.com/(?:watch\\?v=|shorts/)|youtu\\.be/)([\\w-]{11})([?&].*)?");
    private static final Pattern PARAMS =
            Pattern.compile("(?:si|t|start|feature)=[\\w-]+(?:&(?:si|t|start|feature)=[\\w-]+)*");

    // URL을 그대로 요청하지 않는다. 경로에서 ID만 추출해 고정된 서비스 주소를 만든다.
    record Target(String id, boolean video) {
        String url() {
            return video
                    ? "https://www.youtube.com/watch?v=" + id
                    : "https://store.steampowered.com/app/" + id + "/";
        }
    }

    static Optional<Target> first(String text) {
        var matcher = TOKEN.matcher(text.replaceAll("`[^`]*(?:`|$)", " "));
        while (matcher.find()) {
            String candidate = matcher.group(1).replaceFirst("[.,!)]++$", "");
            var steam = STEAM.matcher(candidate);
            if (steam.matches()) return Optional.of(new Target(steam.group(1), false));
            var youtube = YOUTUBE.matcher(candidate);
            if (candidate.length() <= 256 && youtube.matches()) {
                String params = youtube.group(2);
                if (params == null
                        || (params.startsWith(candidate.contains("watch?v=") ? "&" : "?")
                                && PARAMS.matcher(params.substring(1)).matches()))
                    return Optional.of(new Target(youtube.group(1), true));
            }
        }
        return Optional.empty();
    }

    private final JsonMapper json;
    private final String key;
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

    PreviewSource(JsonMapper json, @Value("${YOUTUBE_API_KEY:}") String key) {
        this.json = json;
        this.key = key;
    }

    private static List<InetAddress> resolve(String host) throws UnknownHostException {
        if (!host.equals("store.steampowered.com") && !host.equals("www.googleapis.com"))
            throw new UnknownHostException();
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
        var request = new Request.Builder();
        if (target.video()) {
            if (key.isBlank()) return Optional.empty();
            request.url(
                            "https://www.googleapis.com/youtube/v3/videos?part=status,snippet&fields=items(status(privacyStatus),snippet(title,description))&id="
                                    + target.id())
                    .header("X-Goog-Api-Key", key);
        } else request.url(target.url() + "?l=koreana");
        try (var response = http.newCall(request.build()).execute()) {
            if (response.code() != 200 || response.body() == null) return Optional.empty();
            var body = response.body();
            String expected = target.video() ? "application/json" : "text/html";
            if (!response.header("Content-Type", "")
                    .split(";", 2)[0]
                    .strip()
                    .equalsIgnoreCase(expected)) return Optional.empty();
            // Steam 전체 페이지 대신 앞부분의 메타데이터만 읽는다.
            byte[] bytes = body.byteStream().readNBytes(LIMIT);
            return parse(target, new String(bytes, StandardCharsets.UTF_8));
        }
    }

    Optional<LinkPreview> parse(Target target, String data) {
        String title, description;
        if (target.video()) {
            var item = json.readTree(data).path("items").path(0);
            if (!"public".equals(item.path("status").path("privacyStatus").asString("")))
                return Optional.empty();
            title = item.path("snippet").path("title").asString("");
            description = item.path("snippet").path("description").asString("");
        } else {
            var head = Jsoup.parse(data).head();
            title = head.select("meta[property=og:title]").attr("content");
            description = head.select("meta[property=og:description]").attr("content");
        }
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
