package com.pingpong.api.common.error;

import org.springframework.http.HttpStatus;

/** 메인 API 명세서({@code docs/api/overview.md}) 5장의 오류 코드. 화면은 message 가 아니라 code 로 분기한다. */
public enum ErrorCode {
    // 공통
    INVALID_REQUEST(HttpStatus.UNPROCESSABLE_CONTENT, "요청 값이 올바르지 않습니다."),
    LOGIN_REQUIRED(HttpStatus.UNAUTHORIZED, "로그인이 필요합니다."),
    FORBIDDEN(HttpStatus.FORBIDDEN, "권한이 없습니다."),
    NOT_FOUND(HttpStatus.NOT_FOUND, "대상을 찾을 수 없습니다."),
    TOO_MANY_REQUESTS(HttpStatus.TOO_MANY_REQUESTS, "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요."),
    INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "서버에 문제가 생겼습니다."),

    // 계정
    LOGIN_FAILED(HttpStatus.UNAUTHORIZED, "로그인하지 못했습니다."),
    PASSWORD_RESET_REQUIRED(HttpStatus.FORBIDDEN, "비밀번호를 여러 번 틀렸습니다. 비밀번호 찾기로 새 비밀번호를 정해 주세요."),
    PASSWORD_NOT_ALLOWED(
            HttpStatus.UNPROCESSABLE_CONTENT, "너무 짧거나 길거나 흔한 비밀번호입니다. 다른 비밀번호를 정해 주세요."),
    CODE_INVALID(HttpStatus.UNPROCESSABLE_CONTENT, "인증번호가 맞지 않거나 만료되었습니다."),
    EMAIL_TAKEN(HttpStatus.CONFLICT, "이미 가입한 이메일입니다."),
    NICKNAME_TAKEN(HttpStatus.CONFLICT, "다른 닉네임을 골라 주세요."),
    LEAVE_ROOM_FIRST(HttpStatus.CONFLICT, "방에서 나온 뒤 로그인해 주세요."),

    CHANNEL_PERMISSIONS_CHANGED(HttpStatus.CONFLICT, "채널 권한이 변경되었습니다. 다시 조회해 주세요."),

    // 방, 통화
    ROOM_TOKEN_INVALID(HttpStatus.UNAUTHORIZED, "방 입장 정보가 유효하지 않습니다. 다시 입장해 주세요."),
    INVITE_NOT_FOUND(HttpStatus.NOT_FOUND, "초대 코드를 찾을 수 없습니다."),
    INVITE_EXPIRED(HttpStatus.GONE, "만료된 초대입니다."),
    ROOM_SESSION_CHANGED(HttpStatus.CONFLICT, "참여 상태가 바뀌었습니다. 다시 확인해 주세요."),
    ROOM_SESSION_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "연결 상태를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요."),
    IN_ROOM_ON_OTHER_DEVICE(HttpStatus.CONFLICT, "다른 기기에서 이 계정으로 방에 참여 중입니다."),
    PIN_LIMIT_REACHED(HttpStatus.CONFLICT, "고정된 메시지가 10개입니다."),
    ROOM_FULL(HttpStatus.CONFLICT, "방 정원이 찼습니다."),
    ROOM_REENTRY_DENIED(HttpStatus.FORBIDDEN, "방장이 내보낸 계정은 이 방이 끝날 때까지 다시 입장할 수 없습니다."),
    SERVER_BANNED(HttpStatus.FORBIDDEN, "이 서버에서 차단되어 들어갈 수 없습니다."),
    SERVER_RULES_NOT_AGREED(HttpStatus.CONFLICT, "서버 규칙을 확인하고 동의해 주세요."),
    CONSENT_REQUIRED(HttpStatus.UNPROCESSABLE_CONTENT, "필수 동의가 필요합니다."),
    CALL_ENDED(HttpStatus.GONE, "이미 끝난 통화입니다."),

    // 통역, 용어
    VOICE_SAMPLE_INVALID(HttpStatus.UNPROCESSABLE_CONTENT, "녹음이 너무 짧거나 시끄럽습니다."),
    VOICE_CLONE_UNAVAILABLE(HttpStatus.CONFLICT, "목소리 복제를 사용할 수 없습니다."),
    TERM_CONFLICT(HttpStatus.CONFLICT, "다른 사람이 같은 용어를 먼저 바꿨습니다."),
    ROOM_GAME_CHANGED(HttpStatus.CONFLICT, "방의 게임이 바뀌었습니다. 다시 확인해 주세요."),
    UTTERANCE_EXPIRED(HttpStatus.GONE, "통역 확인을 요청할 수 없는 발화입니다."),
    AI_LIMIT_REACHED(HttpStatus.TOO_MANY_REQUESTS, "오늘 쓸 수 있는 AI 횟수를 다 썼습니다."),
    AI_FAILED(HttpStatus.BAD_GATEWAY, "AI 응답을 받지 못했습니다."),

    // 친구, 파일
    USER_NOT_FOUND(HttpStatus.NOT_FOUND, "사용자를 찾을 수 없습니다."),
    ALREADY_FRIENDS(HttpStatus.CONFLICT, "이미 친구입니다."),
    CANNOT_MESSAGE(HttpStatus.FORBIDDEN, "연락할 수 없는 상대입니다."),
    FILE_TOO_LARGE(HttpStatus.CONTENT_TOO_LARGE, "파일이 너무 큽니다."),

    // 신고
    MODERATION_CONFLICT(HttpStatus.CONFLICT, "이미 처리했거나 대상의 상태가 바뀌었습니다. 목록을 다시 확인해 주세요."),
    REPORT_DUPLICATE(HttpStatus.CONFLICT, "이미 접수한 신고입니다."),

    // 에이전트
    COMMAND_NOT_FOUND(HttpStatus.NOT_FOUND, "맞는 명령이 없습니다."),
    TARGET_AMBIGUOUS(HttpStatus.CONFLICT, "이름이 같은 대상이 여러 개입니다."),
    CONFIRM_EXPIRED(HttpStatus.GONE, "확인 시간이 지났습니다."),
    CLIENT_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, "명령을 실행할 화면이 연결되어 있지 않습니다."),
    RESULT_UNKNOWN(HttpStatus.GATEWAY_TIMEOUT, "실행 결과를 받지 못했습니다.");

    private final HttpStatus status;
    private final String message;

    ErrorCode(HttpStatus status, String message) {
        this.status = status;
        this.message = message;
    }

    public HttpStatus status() {
        return status;
    }

    public String message() {
        return message;
    }
}
