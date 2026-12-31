package com.pingpong.api.server;

import com.pingpong.api.common.ItemsResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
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

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PatchMapping("/servers/{server_id}")
    void update(@PathVariable("server_id") String serverId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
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

                    - 비공개이면 `NOT_FOUND`
                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 비공개 서버")
    @PostMapping("/servers/{server_id}/join")
    void join(@PathVariable("server_id") String serverId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P1] 공개 서버 검색",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - `q`, `game`, `official`로 필터링, 공식 서버 우선
                    - 항목의 형식은 REST 명세서 13장에 있다. 목록을 `items`로 감싸는 것은 P0 초안의 규칙을 따른 제안이다.
                    - `official`은 소유자의 `account_type`이 `business`이고 서버의 `visibility`가 `public`일 때 자동으로 붙는다. 요청으로 바꿀 수 없다.
                    - 설계 후보다. 필수 여부와 상태 코드는 구현할 때 정한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "2XX", description = "성공. 상태 코드 미정", useReturnTypeSchema = true)
    @GetMapping("/discover/servers")
    ItemsResponse<DiscoverServerResponse> discover(
            @Parameter(description = "이름만 정해졌고 필수 여부는 미정") @RequestParam(required = false) String q,
            @Parameter(description = "이름만 정해졌고 필수 여부는 미정") @RequestParam(required = false)
                    String game,
            @Parameter(description = "이름만 정해졌고 필수 여부는 미정") @RequestParam(required = false)
                    Boolean official) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
