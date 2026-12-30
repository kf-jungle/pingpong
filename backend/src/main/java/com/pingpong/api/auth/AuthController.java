package com.pingpong.api.auth;

import com.pingpong.api.common.Names;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.MemberAccounts;
import com.pingpong.api.profile.MyProfileResponse;
import com.pingpong.api.profile.UserResponse;
import com.pingpong.api.room.MemberRooms;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "로그인")
@RestController
@RequestMapping("/api/v1")
class AuthController {
    /** 가입 화면의 약관과 AI 처리 안내 버전. 문구가 바뀌면 함께 올린다. */
    private static final String NOTICE_VERSION = "account-v1";

    private final GoogleLogin google;
    private final MemberAccounts accounts;
    private final MemberSessions sessions;
    private final MemberRooms rooms;

    AuthController(
            GoogleLogin google,
            MemberAccounts accounts,
            MemberSessions sessions,
            MemberRooms rooms) {
        this.google = google;
        this.accounts = accounts;
        this.sessions = sessions;
        this.rooms = rooms;
    }

    @Operation(
            summary = "Google 로그인 시작",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - `Location` 헤더에 Google 인증 주소를 담는다. 요청 위조를 막기 위해 `state` 값을 만들어 함께 보낸다.
                    - 브라우저 주소 이동으로 호출한다. `fetch`로 호출하지 않는다.\
                    """)
    @ApiResponse(
            responseCode = "302",
            description = "Google 로그인 화면으로 이동. 응답 본문 없음",
            headers =
                    @Header(
                            name = "Location",
                            description = "이동할 주소",
                            schema = @Schema(type = "string")))
    @GetMapping("/auth/google")
    ResponseEntity<Void> startGoogleLogin() {
        return googleUnavailable();
    }

    @Operation(
            summary = "Google 로그인 결과 처리. 신규 사용자는 가입 처리",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - 사용자가 취소했거나 `state`가 일치하지 않으면 로그인에 실패한 것이다. 화면 이동 중이라 JSON 오류를 보여 줄 수 없으므로, 이때도 302로 로그인 화면에 보내고 주소에 `error=LOGIN_FAILED`를 붙인다.
                    - 기존 회원은 `/screens/login`, 처음 온 사람은 `/screens/profile-setup`으로 보낸다. 같은 이메일의 다른 계정이 있으면 `error=EMAIL_TAKEN`, 방에 참여 중이면 `error=LEAVE_ROOM_FIRST`다.
                    - `code`, `state`, `error`는 Google이 정한 이름이다. [Google OAuth 2.0 문서](https://developers.google.com/identity/protocols/oauth2/web-server)\
                    """)
    @ApiResponse(
            responseCode = "302",
            description = "웹 앱으로 이동. `Set-Cookie`로 로그인 세션 발급. 응답 본문 없음",
            headers = {
                @Header(
                        name = "Location",
                        description = "이동할 주소",
                        schema = @Schema(type = "string")),
                @Header(
                        name = "Set-Cookie",
                        description = "로그인 세션 쿠키",
                        schema = @Schema(type = "string"))
            })
    @GetMapping("/auth/google/callback")
    ResponseEntity<Void> finishGoogleLogin(
            @Parameter(description = "Google이 보내는 인증 코드. 성공할 때만 있음 (제안)")
                    @RequestParam(required = false)
                    String code,
            @Parameter(description = "로그인 시작 때 만든 값. 일치하지 않으면 거부 (제안)")
                    @RequestParam(required = false)
                    String state,
            @Parameter(description = "Google이 보내는 실패 사유. 예: `access_denied` (제안)")
                    @RequestParam(required = false)
                    String error) {
        return googleUnavailable();
    }

    // 두 주소는 GoogleLogin 의 필터가 먼저 처리한다. 여기까지 왔으면 서버에 Google 키가 없는 것이다.
    private ResponseEntity<Void> googleUnavailable() {
        return ResponseEntity.status(HttpStatus.FOUND)
                .location(google.failed(ErrorCode.LOGIN_FAILED))
                .build();
    }

    @Operation(
            summary = "Google 가입 대기 확인",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - Google 인증을 마치고 가입하지 않은 사람인지 확인한다. 가입 화면을 새로 고쳐도 이어서 쓸 수 있다.\
                    """)
    @ApiResponse(responseCode = "200", description = "가입 대기 중", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "`LOGIN_FAILED`: 가입 대기가 없거나 30분이 지남")
    @GetMapping("/auth/google/signup")
    GoogleSignupStatus googleSignup(HttpServletRequest request) {
        var pending = PendingSignup.of(request);
        return new GoogleSignupStatus(pending.id(), pending.email());
    }

    @Operation(
            summary = "Google 가입 완료",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - 약관과 AI 처리 동의를 계정에 저장하고 바로 로그인한다. 같은 요청이 겹쳐도 계정은 하나만 만든다.
                    - `signup_id`가 지금의 가입 대기와 다르면 가입하지 않는다. 다른 탭에서 다른 Google 계정으로 가입을 시작한 경우다.\
                    """)
    @ApiResponse(
            responseCode = "201",
            description = "가입과 로그인 완료. `Set-Cookie`로 세션 교체",
            useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "401",
            description = "`LOGIN_FAILED`: 가입 대기가 없거나 30분이 지났거나 `signup_id`가 다름")
    @ApiResponse(
            responseCode = "409",
            description =
                    "`EMAIL_TAKEN`: 같은 이메일의 계정이 있음. `NICKNAME_TAKEN`: 남은 식별번호를 찾지 못함. `LEAVE_ROOM_FIRST`: 방에 참여 중")
    @ApiResponse(
            responseCode = "422",
            description = "`CONSENT_REQUIRED`: 필수 동의 거절. `INVALID_REQUEST`: 닉네임 규칙 위반 등")
    @PostMapping("/auth/google/signup")
    @ResponseStatus(HttpStatus.CREATED)
    MyProfileResponse finishGoogleSignup(
            @Valid @RequestBody GoogleSignupRequest request,
            HttpServletRequest http,
            HttpServletResponse response) {
        var pending = PendingSignup.of(http);
        // 다른 탭에서 다른 Google 계정으로 가입을 시작했다. 이 화면의 입력을 그 계정에 저장하지 않는다.
        if (!request.signupId().equals(pending.id())) {
            throw new ApiException(ErrorCode.LOGIN_FAILED);
        }
        if (!NOTICE_VERSION.equals(request.noticeVersion())) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        var nickname = Names.nickname(request.nickname());
        if (!request.termsAccepted() || !request.aiProcessing()) {
            throw new ApiException(ErrorCode.CONSENT_REQUIRED);
        }
        return rooms.changeSession(
                CurrentUser.sessionRef(http.getSession()),
                () -> {
                    // 기다리는 사이 다른 탭에서 로그인했으면 가입하지 않는다. 같은 가입을 겹쳐 보낸 것이면 그 계정으로 이어 간다.
                    if (sessions.ended(http.getSession())
                            && accounts.findByGoogle(pending.sub()).isEmpty()) {
                        throw new ApiException(ErrorCode.LOGIN_FAILED);
                    }
                    var userId =
                            accounts.createFromGoogle(
                                    pending.sub(),
                                    pending.email(),
                                    nickname,
                                    request.speakLang(),
                                    request.listenLang(),
                                    NOTICE_VERSION);
                    var profile = accounts.get(userId);
                    sessions.signIn(userId, http, response);
                    return profile;
                });
    }

    @Operation(
            summary = "인증번호 이메일 발송",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - 가입 여부와 관계없이 같은 응답을 보낸다. 다른 사람의 가입 여부를 알아낼 수 없게 하기 위해서다.\
                    """)
    @ApiResponse(responseCode = "202", description = "발송 요청 접수", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 이메일 형식이 잘못됨")
    @ApiResponse(responseCode = "429", description = "`TOO_MANY_REQUESTS`: 짧은 시간에 여러 번 요청함")
    @PostMapping("/auth/email/code")
    @ResponseStatus(HttpStatus.ACCEPTED)
    SendEmailCodeResponse sendEmailCode(@Valid @RequestBody SendEmailCodeRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(summary = "이메일 가입", description = "**우선순위:** P0 · **인증:** Public")
    @ApiResponse(
            responseCode = "201",
            description = "계정 생성. `Set-Cookie`로 로그인 세션 발급",
            useReturnTypeSchema = true,
            headers =
                    @Header(
                            name = "Set-Cookie",
                            description = "로그인 세션 쿠키",
                            schema = @Schema(type = "string")))
    @ApiResponse(
            responseCode = "409",
            description = "`EMAIL_TAKEN`: 이미 가입한 이메일. Google 가입자는 Google 로그인으로 안내")
    @ApiResponse(
            responseCode = "422",
            description =
                    """
                    - `CODE_INVALID`: 인증번호가 다르거나 만료됨
                    - `INVALID_REQUEST`: 비밀번호 또는 닉네임 규칙 위반\
                    """)
    @PostMapping("/auth/signup")
    @ResponseStatus(HttpStatus.CREATED)
    UserResponse signup(@Valid @RequestBody SignupRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(summary = "이메일·비밀번호 로그인", description = "**우선순위:** P0 · **인증:** Public")
    @ApiResponse(
            responseCode = "200",
            description = "로그인 성공. `Set-Cookie`로 로그인 세션 발급",
            useReturnTypeSchema = true,
            headers =
                    @Header(
                            name = "Set-Cookie",
                            description = "로그인 세션 쿠키",
                            schema = @Schema(type = "string")))
    @ApiResponse(
            responseCode = "401",
            description = "`LOGIN_FAILED`: 이메일 또는 비밀번호가 다름. 어느 쪽이 틀렸는지는 알리지 않음")
    @ApiResponse(responseCode = "429", description = "`TOO_MANY_REQUESTS`: 로그인 시도가 너무 많음")
    @PostMapping("/auth/password/login")
    UserResponse login(@Valid @RequestBody LoginRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "인증번호로 비밀번호 재설정",
            description =
                    """
                    **우선순위:** P0 · **인증:** Public

                    - 재설정하면 기존 로그인 세션을 모두 종료하는 방식을 제안한다.\
                    """)
    @ApiResponse(responseCode = "204", description = "재설정 완료. 응답 본문 없음")
    @ApiResponse(
            responseCode = "422",
            description =
                    """
                    - `CODE_INVALID`: 인증번호가 다르거나 만료됨
                    - `INVALID_REQUEST`: 비밀번호 규칙 위반\
                    """)
    @PostMapping("/auth/password/reset")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "로그아웃",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 요청 본문은 없다. 이 기기에서 참여 중인 방을 나가고, 이 기기의 세션을 지우고 쿠키를 만료시킨다. 다른 기기는 그대로다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "세션 삭제. 응답 본문 없음")
    @PostMapping("/auth/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request) {
        var session = request.getSession();
        rooms.endSession(CurrentUser.sessionRef(session), session::invalidate);
    }
}
