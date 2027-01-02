package com.pingpong.api.chat;

import com.pingpong.api.file.FileResponse;
import com.pingpong.api.file.FileStatus;
import java.util.List;
import java.util.Locale;
import org.jspecify.annotations.Nullable;

/** 서버가 관리하는 내장 자료만 허용한다. 사용자가 경로나 MIME 형식을 지정하지 않는다. */
final class ChatMedia {
    private record Item(String id, String name, long size, String keywords) {
        FileResponse response() {
            String type =
                    name.endsWith(".gif")
                            ? "image/gif"
                            : name.endsWith(".png") ? "image/png" : "image/svg+xml";
            return new FileResponse(id, name, type, size, FileStatus.READY);
        }
    }

    private static final List<Item> ITEMS =
            List.of(
                    new Item("gif_clap", "박수.gif", 194400, "clap 최고 응원 짝짝 굿"),
                    new Item("gif_laugh", "웃음.gif", 1176505, "laugh ㅋㅋ ㅎㅎ 재밌 웃겨"),
                    new Item("gif_party", "축하.gif", 395755, "party 폭죽 생일 승리"),
                    new Item("gif_fire", "불꽃.gif", 475239, "fire 열정 화이팅"),
                    new Item("gif_cry", "눈물.gif", 1243939, "cry 슬퍼 슬픔 ㅠㅠ 울음"),
                    new Item("gif_shock", "깜짝.gif", 1521173, "shock 놀람 헉"),
                    new Item("sticker_cat", "고양이.png", 37653, "cat 야옹"),
                    new Item("sticker_ghost", "유령.png", 33215, "ghost 귀신"),
                    new Item("sticker_trophy", "우승.png", 31910, "trophy 승리 최고"),
                    new Item("sticker_dog", "강아지.png", 43188, "dog 멍멍"),
                    new Item("sticker_party", "축하.png", 42512, "party 폭죽 생일"),
                    new Item("sticker_pad", "게임.png", 31507, "game 패드 게임기"));

    static List<FileResponse> search(String prefix, String q) {
        String term = q.strip().toLowerCase(Locale.ROOT);
        return ITEMS.stream()
                .filter(i -> i.id.startsWith(prefix) && (i.name + " " + i.keywords).contains(term))
                .map(Item::response)
                .toList();
    }

    static @Nullable FileResponse file(String id) {
        // 이전에 예약·전송한 내장 자료도 같은 ID로 조회한다.
        return switch (id) {
            case "gif_bounce" -> new Item(id, "통통.gif", 13734, "").response();
            case "sticker_nice" -> new Item(id, "최고.svg", 610, "").response();
            default ->
                    ITEMS.stream()
                            .filter(i -> i.id.equals(id))
                            .findFirst()
                            .map(Item::response)
                            .orElse(null);
        };
    }
}
