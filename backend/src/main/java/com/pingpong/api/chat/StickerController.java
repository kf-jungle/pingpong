package com.pingpong.api.chat;

import com.pingpong.api.file.FileResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "GIF와 스티커")
@RestController
@SecurityRequirement(name = "session")
@RequestMapping("/api/v1")
class StickerController {
    @Operation(summary = "내장 GIF 검색")
    @GetMapping("/gifs/search")
    List<FileResponse> searchGifs(@RequestParam(defaultValue = "") String q) {
        return ChatMedia.search("gif_", q);
    }

    @Operation(summary = "내장 스티커 목록")
    @GetMapping("/stickers")
    List<FileResponse> listStickers(@RequestParam(defaultValue = "") String q) {
        return ChatMedia.search("sticker_", q);
    }
}
