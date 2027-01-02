package com.pingpong.api.server;

import com.pingpong.api.common.ItemsResponse;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "서버")
@RestController
@RequestMapping("/api/v1")
class ServerController {
    private final ServerService servers;

    ServerController(ServerService servers) {
        this.servers = servers;
    }

    @Operation(summary = "내 서버 목록", description = "**우선순위:** P0 · **인증:** User")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "가입한 순서로 정렬한 서버", useReturnTypeSchema = true)
    @GetMapping("/servers")
    ItemsResponse<ServerResponse> list(Authentication authentication) {
        return new ItemsResponse<>(servers.list(authentication.getName()));
    }

    @Operation(
            summary = "서버 생성",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 만든 사람이 소유자가 된다. `template`은 만들 때 한 번만 적용한다.
                    - 이후 확장(REST 명세서): 서버 생성. P1에서 `visibility` 추가 (생략하면 private)\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "서버 생성", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 서버 이름 규칙 위반")
    @PostMapping("/servers")
    @ResponseStatus(HttpStatus.CREATED)
    ServerResponse create(
            Authentication authentication, @Valid @RequestBody CreateServerRequest request) {
        return servers.create(authentication.getName(), request);
    }

    @Operation(
            summary = "서버, 카테고리, 채널, 멤버 조회",
            description =
                    """
                    **우선순위:** P0 · **인증:** Member

                    - WebSocket `server.updated`를 받으면 이 API를 다시 호출한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 서버 멤버가 아니거나 없는 서버")
    @GetMapping("/servers/{server_id}")
    ServerDetailResponse get(
            Authentication authentication, @PathVariable("server_id") String serverId) {
        return servers.get(authentication.getName(), serverId);
    }

    @Operation(
            summary = "[P1] 이름·대표 게임·공개 범위 수정",
            description =
                    """
                    **우선순위:** P1 · **인증:** Owner

                    - 보낸 값만 바꾼다. `game`은 `null`을 보내면 지운다.
                    - 공개 서버는 로그인한 회원 누구나 찾아 가입한다. 비공개로 돌려도 이미 들어온 멤버는 남는다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "바뀐 서버", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 소유자가 아니거나 없는 서버")
    @ApiResponse(
            responseCode = "422",
            description = "`INVALID_REQUEST`: 이름 규칙 위반, 없는 게임, 바꿀 수 없는 필드, 빈 요청")
    @PatchMapping("/servers/{server_id}")
    ServerResponse update(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @RequestBody UpdateServerRequest request) {
        return servers.update(authentication.getName(), serverId, request);
    }

    @Operation(
            summary = "[P1] 카테고리·채널 구성을 복사해 새 서버 생성",
            description =
                    """
                    **우선순위:** P1 · **인증:** Owner

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PostMapping("/servers/{server_id}/clone")
    void copy(@PathVariable("server_id") String serverId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 이용 규칙·환영 문구 설정",
            description =
                    """
                    **우선순위:** P1 · **인증:** 권한

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PutMapping("/servers/{server_id}/onboarding")
    void updateOnboarding(@PathVariable("server_id") String serverId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 공개 서버 가입",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 가입 확인 창을 연 회원을 함께 보낸다. 여러 번 보내도 한 번만 가입한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "201", description = "서버 가입", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "200", description = "이미 가입한 서버 반환", useReturnTypeSchema = true)
    @ApiResponse(
            responseCode = "403",
            description = "`FORBIDDEN`: 확인 창을 연 회원과 로그인한 회원이 다름. `SERVER_BANNED`: 서버 차단 중")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 비공개이거나 없는 서버")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 회원 ID 누락")
    @PostMapping("/servers/{server_id}/join")
    ResponseEntity<ServerResponse> join(
            Authentication authentication,
            @PathVariable("server_id") String serverId,
            @Valid @RequestBody JoinServerRequest request) {
        // 다른 탭에서 계정이 바뀌면 확인 창을 보지 않은 회원이 가입하게 된다.
        if (!request.expectedUserId().equals(authentication.getName())) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
        var joined = servers.join(authentication.getName(), serverId);
        return ResponseEntity.status(joined.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(joined.server());
    }

    @Operation(
            summary = "[P1] 공개 서버 검색",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 공식 서버가 먼저, 그다음은 멤버가 많은 순서로 최대 50개를 준다.
                    - `official`은 소유자의 `account_type`이 `business`이고 서버의 `visibility`가 `public`일 때 자동으로 붙는다. 요청으로 바꿀 수 없다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "찾은 공개 서버", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 없는 게임, 저장할 수 없는 글자")
    @GetMapping("/discover/servers")
    ItemsResponse<DiscoverServerResponse> discover(
            @Parameter(description = "서버 이름에 들어 있는 글자. 대소문자를 가리지 않는다")
                    @RequestParam(required = false)
                    String q,
            @Parameter(description = "대표 게임 키로 거르기") @RequestParam(required = false) String game,
            @Parameter(description = "`true`이면 공식 서버만, `false`이면 공식이 아닌 서버만")
                    @RequestParam(required = false)
                    Boolean official) {
        return new ItemsResponse<>(servers.discover(q, game, official));
    }
}
