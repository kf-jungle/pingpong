package com.pingpong.api.agent;

import com.pingpong.api.auth.RoomParticipant;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "AI 에이전트")
@RestController
@RequestMapping("/api/v1")
class AgentController {

    private final VoiceCommandService commands;
    private final HomeCommandService home;
    private final SharedCommands shared;

    AgentController(VoiceCommandService commands, HomeCommandService home, SharedCommands shared) {
        this.commands = commands;
        this.home = home;
        this.shared = shared;
    }

    @Operation(
            summary = "방 안의 입력창·슬래시 명령",
            description =
                    """
                    **우선순위:** P1 · **인증:** Participant

                    - 음성 명령과 같은 코드가 처리한다. `/`로 시작하면 AI 없이 규칙으로 읽고, 그 밖의 글은 음성 명령처럼 AI로 해석하며 하루 횟수를 센다.
                    - 같은 `event_id`는 한 번만 처리하고, 다시 받으면 앞의 응답을 돌려준다.
                    - 같은 결과를 WebSocket `agent.reply`나 `agent.confirm_request`로도 보낸다. 글로 낸 명령의 질문은 60초 동안 답을 기다린다.
                    - 답이 아닌 글을 적으면 앞의 질문을 끝내고 새 명령으로 처리한다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(
            responseCode = "200",
            description = "처리 결과. 명령이 실패해도 200이고 `state`와 `code`로 구분한다",
            useReturnTypeSchema = true)
    @PostMapping("/rooms/{room_id}/agent/messages")
    AgentReply sendRoomMessage(
            @PathVariable("room_id") String roomId,
            @AuthenticationPrincipal RoomParticipant me,
            @Valid @RequestBody AgentMessageRequest request) {
        return commands.message(me, request);
    }

    @Operation(
            summary = "방 밖의 입력창·슬래시 명령",
            description =
                    """
                    **우선순위:** P1 · **인증:** User

                    - 방 만들기만 된다. 적은 문장으로 초안을 만들어 `needs_confirm`으로 답하며, 사용자가 확인하고 `POST /rooms`를 불러야 방이 생긴다.
                    - 나머지 명령은 `rejected`, `INVALID_REQUEST`와 함께 방에 들어간 뒤 쓸 수 있다고 알린다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "200",
            description = "처리 결과. 명령이 실패해도 200이고 `state`와 `code`로 구분한다",
            useReturnTypeSchema = true)
    @PostMapping("/agent/messages")
    AgentReply sendMessage(
            Authentication authentication, @Valid @RequestBody AgentMessageRequest request) {
        return home.message(authentication.getName(), request.text().strip());
    }

    @Operation(
            summary = "쓸 수 있는 슬래시 명령",
            description =
                    """
                    **우선순위:** P1 · **인증:** Public

                    - 어느 언어의 이름을 적어도 같은 명령이다. 아직 꺼 둔 명령은 나오지 않는다.\
                    """)
    @ApiResponse(responseCode = "200", description = "명령 목록", useReturnTypeSchema = true)
    @GetMapping("/agent/commands")
    SlashCommandResponse.All slashCommands() {
        return new SlashCommandResponse.All(
                shared.available().stream().map(SlashCommand::response).toList());
    }

    @Operation(
            summary = "[P2] 대화 기록 시작 (전원 동의 필요)",
            description =
                    """
                    **우선순위:** P2 · **인증:** Host

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @PostMapping("/rooms/{room_id}/transcripts")
    void startTranscript(@PathVariable("room_id") String roomId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "[P2] 기록 중지·삭제",
            description =
                    """
                    **우선순위:** P2 · **인증:** Participant

                    - 설계 후보다. 요청·응답 필드와 상태 코드는 미정이다.\
                    """)
    @SecurityRequirement(name = "roomToken")
    @ApiResponse(responseCode = "2XX", description = "성공. 응답 형식 미정")
    @DeleteMapping("/rooms/{room_id}/transcripts/current")
    void stopTranscript(@PathVariable("room_id") String roomId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
