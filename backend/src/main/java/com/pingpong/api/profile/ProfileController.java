package com.pingpong.api.profile;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.EmailLogin;
import com.pingpong.api.auth.MemberSessions;
import com.pingpong.api.common.Names;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.MemberRooms;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "내 정보")
@RestController
@RequestMapping("/api/v1")
class ProfileController {
    private final MemberAccounts accounts;
    private final MemberSessions sessions;
    private final MemberRooms rooms;
    private final EmailLogin emailLogin;
    private final Presence presence;
    private final ServerProfiles serverProfiles;
    private final PublicProfiles publicProfiles;

    ProfileController(
            MemberAccounts accounts,
            MemberSessions sessions,
            MemberRooms rooms,
            EmailLogin emailLogin,
            Presence presence,
            ServerProfiles serverProfiles,
            PublicProfiles publicProfiles) {
        this.accounts = accounts;
        this.sessions = sessions;
        this.rooms = rooms;
        this.emailLogin = emailLogin;
        this.presence = presence;
        this.serverProfiles = serverProfiles;
        this.publicProfiles = publicProfiles;
    }

    @Operation(
            summary = "내 정보 조회",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 앱을 열 때 로그인 여부를 확인하는 용도로도 쓴다.
                    - 하루에 한 번 세션 ID 를 바꾸고 쿠키를 다시 준다. 화면은 이 응답을 받은 뒤 다른 세션 요청을 보낸다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`: 로그인하지 않았거나 세션이 만료됨")
    @GetMapping("/me")
    MyProfileResponse getMe(HttpServletRequest request) {
        var profile = accounts.get(request.getUserPrincipal().getName());
        sessions.renewDaily(request);
        return profile;
    }

    @Operation(
            summary = "닉네임, 소개, 언어, AI 처리 동의, 활동 상태 수정",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 바꿀 필드만 보낸다.
                    - 닉네임을 바꿔도 식별번호는 그대로다.
                    - `ai_processing`을 `false`로 바꾸면 모든 기기에서 참여 중인 방을 나간다. 퇴장하지 못하면 동의도 바꾸지 않고 오류를 반환한다.
                    - `ai_processing`을 `true`로 바꾸려면 화면에 보여 준 안내의 버전을 `notice_version`에 담는다.
                    - 활동 상태를 바꾸면 접속 중인 친구, 같은 서버 멤버, 내 다른 기기에 WebSocket `presence.updated`를 보낸다.
                    - `bio`와 `status_message`는 빈 문자열을 보내면 지운다.
                    - 프로필 사진은 아직 받지 않는다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "수정한 내 정보 반환", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "422",
            description = "`INVALID_REQUEST`: 닉네임·소개·상태 메시지 규칙 위반, 예전 안내로 한 동의, 아직 받지 않는 필드")
    @ApiResponse(responseCode = "403", description = "FORBIDDEN: 화면에 보이는 회원과 로그인한 회원이 다름")
    @ApiResponse(responseCode = "409", description = "`NICKNAME_TAKEN`: 같은 닉네임과 식별번호를 쓰는 회원이 있음")
    @PatchMapping("/me")
    MyProfileResponse updateMe(
            @Valid @RequestBody UpdateProfileRequest request, HttpServletRequest http) {
        // 저장하지 못하는 값을 받고 성공으로 답하지 않는다.
        if (request.avatarFileId() != null) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        // 문구가 바뀌기 전에 연 화면은 예전 안내를 보여 준다. 그 동의를 지금 문구에 대한 동의로 저장하지 않는다.
        if (Boolean.TRUE.equals(request.aiProcessing())
                && !MemberAccounts.NOTICE_VERSION.equals(request.noticeVersion())) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        var user = CurrentUser.of(http);
        checkScreenOwner(request.expectedUserId(), user.userId());
        var nickname = request.nickname() == null ? null : Names.nickname(request.nickname());
        var bio = Names.bio(request.bio());
        var statusMessage = Names.statusMessage(request.statusMessage());
        Supplier<MyProfileResponse> save =
                () ->
                        accounts.update(
                                user.userId(),
                                nickname,
                                request.speakLang(),
                                request.listenLang(),
                                request.aiProcessing(),
                                request.status(),
                                bio,
                                statusMessage);
        // 동의가 꺼진 채 방에 남아 음성이 계속 처리되지 않도록 퇴장과 함께 저장한다.
        var saved =
                Boolean.FALSE.equals(request.aiProcessing())
                        ? rooms.leaveEverywhere(user, save)
                        : save.get();
        if (request.status() != null) presence.choiceSaved(user.userId());
        return saved;
    }

    @Operation(
            summary = "비밀번호 변경",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - Google로만 가입한 사용자는 `has_password`가 `false`이므로 현재 비밀번호 없이 처음 설정한다.
                    - 이 기기만 로그인을 유지한다. 다른 기기는 로그아웃되고 그 기기로 들어간 방에서도 나간다.
                    - 현재 비밀번호를 연속 5회 틀리면 로그인과 같은 규칙으로 잠긴다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "변경 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "401", description = "`LOGIN_FAILED`: 현재 비밀번호가 다름")
    @ApiResponse(
            responseCode = "403",
            description = "`PASSWORD_RESET_REQUIRED`: 5회 틀려 잠김. 비밀번호 찾기로 새로 정해야 함")
    @ApiResponse(
            responseCode = "422",
            description = "`PASSWORD_NOT_ALLOWED`: 새 비밀번호 규칙 위반. `INVALID_REQUEST`: 현재 비밀번호 누락")
    @ApiResponse(responseCode = "429", description = "`TOO_MANY_REQUESTS`: 비밀번호 확인 요청이 너무 많음")
    @PutMapping("/me/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void changePassword(
            @Valid @RequestBody ChangePasswordRequest request, HttpServletRequest http) {
        emailLogin.change(request.currentPassword(), request.newPassword(), http);
    }

    @Operation(
            summary = "[P1] 다른 사용자 프로필 조회",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 같은 서버, 친구, 대기 중인 친구 요청, 같은 DM 중 하나라도 있는 회원만 볼 수 있다.
                    - `server_id`를 보내면 그 서버의 닉네임과 자기소개를, 생략하면 기본 프로필을 반환한다.
                    - 어느 한쪽이 차단했으면 자기소개와 상태 메시지는 `null`이다. 차단했다는 사실은 알리지 않는다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 요청자가 `server_id`의 멤버가 아님")
    @ApiResponse(responseCode = "404", description = "`USER_NOT_FOUND`: 없거나 볼 수 없는 회원")
    @GetMapping("/users/{user_id}")
    PublicProfileResponse getUser(
            Authentication authentication,
            @PathVariable("user_id") String userId,
            @RequestParam(name = "server_id", required = false) @Nullable String serverId) {
        return publicProfiles.get(authentication.getName(), userId, serverId);
    }

    @Operation(
            summary = "[P1] 내 서버별 프로필 조회",
            description =
                    """
                    **우선순위:** P1 · **인증:** Member

                    - 이 서버에서 직접 정한 값만 반환한다. 정하지 않은 값은 `null`이며 기본 프로필이 보인다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 서버 멤버가 아님")
    @GetMapping("/servers/{server_id}/members/me")
    ServerProfileResponse getServerProfile(
            Authentication authentication, @PathVariable("server_id") String serverId) {
        return serverProfiles.get(authentication.getName(), serverId);
    }

    @Operation(
            summary = "[P1] 서버별 닉네임·프로필 수정",
            description =
                    """
                    **우선순위:** P1 · **인증:** Member

                    - 바꿀 필드만 보낸다. 빈 문자열을 보내면 지우고 기본 프로필을 쓴다.
                    - 기본 프로필과 다른 서버의 프로필은 바뀌지 않는다.
                    - 탈퇴하면 지워지고 다시 가입해도 돌아오지 않는다.
                    - 이미 참여 중인 음성 채널의 이름은 다음 입장부터 바뀐다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "수정한 서버별 프로필 반환", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`")
    @ApiResponse(
            responseCode = "403",
            description = "`FORBIDDEN`: 서버 멤버가 아니거나, 화면에 보이는 회원과 로그인한 회원이 다름")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 닉네임·소개 규칙 위반")
    @PatchMapping("/servers/{server_id}/members/me")
    ServerProfileResponse updateServerProfile(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @RequestBody UpdateServerProfileRequest request) {
        checkScreenOwner(request.expectedUserId(), authentication.getName());
        var nickname = request.nickname();
        // 비우면 기본 닉네임을 쓴다는 뜻이다. 그 밖의 규칙은 기본 닉네임과 같다.
        if (nickname != null)
            nickname = Names.trim(nickname).isEmpty() ? "" : Names.nickname(nickname);
        return serverProfiles.update(
                authentication.getName(), serverId, nickname, Names.bio(request.bio()));
    }

    /** 다른 탭에서 계정을 바꾼 것을 모르는 화면의 입력을 새 계정에 저장하지 않는다. */
    private static void checkScreenOwner(@Nullable String expected, @Nullable String userId) {
        if (expected != null && !expected.equals(userId)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }
}
