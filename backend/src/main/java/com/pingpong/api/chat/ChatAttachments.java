package com.pingpong.api.chat;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.file.FileResponse;
import com.pingpong.api.file.FileStatus;
import com.pingpong.api.file.ReadyChatFile;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

@Component
class ChatAttachments {
    private final ObjectProvider<ReadyChatFile> files;

    ChatAttachments(ObjectProvider<ReadyChatFile> files) {
        this.files = files;
    }

    List<FileResponse> verify(String user, String channel, List<String> ids) {
        if (ids.size() > 10 || ids.stream().distinct().count() != ids.size()) throw invalid();
        if (ids.size() > 1 && ids.stream().anyMatch(id -> id != null && ChatMedia.file(id) != null))
            throw invalid();
        return ids.stream()
                .map(id -> {
                    if (id == null || id.isBlank() || id.length() > 128 || id.indexOf(0) >= 0)
                        throw invalid();
                    var asset = ChatMedia.file(id);
                    if (asset != null) return asset;
                    var provider = files.getIfAvailable();
                    if (provider == null) throw invalid();
                    var file = provider.requireReady(user, channel, id);
                    if (file == null
                            || !id.equals(file.fileId())
                            || file.status() != FileStatus.READY) throw invalid();
                    return file;
                })
                .toList();
    }

    private static ApiException invalid() {
        return new ApiException(ErrorCode.INVALID_REQUEST);
    }
}
