package com.pingpong.api.file;

/** PP-51에서 소유자·대상·검사 결과와 크기를 확인한 파일만 반환한다. 서명 주소는 저장하지 않는다. */
public interface ReadyChatFile {
    FileResponse requireReady(String userId, String channelId, String fileId);
}
