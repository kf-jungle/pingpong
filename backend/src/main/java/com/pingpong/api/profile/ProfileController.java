package com.pingpong.api.profile;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "내 정보")
@RestController
@RequestMapping("/api/v1")
class ProfileController {

    @Operation(
            summary = "내 정보 조회",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 앱을 열 때 로그인 여부를 확인하는 용도로도 쓴다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "401", description = "`LOGIN_REQUIRED`: 로그인하지 않았거나 세션이 만료됨")
    @GetMapping("/me")
    UserResponse getMe() {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "닉네임, 프로필 사진, 활동 상태 수정",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 바꿀 필드만 보낸다.
                    - 활동 상태가 바뀌면 친구와 같은 서버 멤버에게 WebSocket `presence.updated`를 보낸다.
                    - 이후 확장(REST 명세서): 닉네임, 프로필 사진, 활동 상태 수정. P1에서 자기소개·상태 메시지 추가\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "수정한 내 정보 반환", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 닉네임 규칙 위반, 알 수 없는 활동 상태")
    @PatchMapping("/me")
    UserResponse updateMe(@Valid @RequestBody UpdateProfileRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "비밀번호 변경",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - Google로만 가입한 사용자는 `has_password`가 `false`이므로 현재 비밀번호 없이 처음 설정한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "변경 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "401", description = "`LOGIN_FAILED`: 현재 비밀번호가 다름")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 비밀번호 규칙 위반")
    @PutMapping("/me/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void changePassword(@Valid @RequestBody ChangePasswordRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 다른 사용자 프로필 조회",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @GetMapping("/users/{user_id}")
    void getUser(@PathVariable("user_id") String userId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 서버별 닉네임·프로필 수정",
            description =
                    """
                    **우선순위:** P1 · **인증:** Member

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PatchMapping("/servers/{server_id}/members/me")
    void updateServerProfile(@PathVariable("server_id") String serverId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
