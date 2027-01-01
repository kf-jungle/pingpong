package com.pingpong.api.voice;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "목소리 샘플")
@RestController
@RequestMapping("/api/v1")
class VoiceSampleController {
    private final VoiceSampleService samples;

    VoiceSampleController(VoiceSampleService samples) {
        this.samples = samples;
    }

    @Operation(
            summary = "목소리 녹음 등록, S3 업로드 주소 발급",
            description =
                    """
                    **우선순위:** P0 · **인증:** User/Guest

                    - 브라우저가 `upload_url`에 `PUT`으로 파일을 직접 올린다. `If-None-Match: *`를 보낸다. `Content-Type`은 요청에 적은 `content_type`과 같아야 한다. [Amazon S3 문서](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html)
                    - 최대 2 MiB의 WAV·WebM을 받는다. 문구 확인과 복제는 앱에서 녹음한 16 kHz 모노 PCM16 WAV(2~40초)만 지원한다. 주소는 5분 동안 유효하며 발급과 업로드만으로 복제가 시작되지 않는다.
                    - 회원은 계정 저장에 동의한 본인의 save_to_account_id가 필요하다. 등록 시 특징만 저장하고 원본을 삭제한다.
                    - 게스트는 방에 연결하지 않은 파일은 발급 1시간 뒤, 연결한 파일은 마지막 방이 비면 정리한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "201",
            description = "녹음 정보 등록. 아직 업로드된 상태는 아님",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "413", description = "`FILE_TOO_LARGE`: 녹음 크기 한도 초과")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 허용하지 않는 녹음 형식")
    @ApiResponse(responseCode = "409", description = "`VOICE_CLONE_UNAVAILABLE`: 저장소 사용 불가")
    @ApiResponse(responseCode = "429", description = "`TOO_MANY_REQUESTS`: 발급 횟수 초과")
    @PostMapping("/voice-samples")
    @ResponseStatus(HttpStatus.CREATED)
    CreateVoiceSampleResponse create(
            @Valid @RequestBody CreateVoiceSampleRequest request, HttpServletRequest http) {
        if (request.sizeBytes() > 2 * 1024 * 1024) throw new ApiException(ErrorCode.FILE_TOO_LARGE);
        if (request.sizeBytes() <= 0
                || !request.fileName().matches("[a-zA-Z0-9_-]{1,100}[.](wav|webm)")
                || !request.contentType().equals("audio/" + request.fileName().split("[.]")[1])) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        return samples.create(CurrentUser.of(http), request);
    }

    record AccountProfile(String userId, String voiceSampleId, boolean autoVoice) {}

    record Preference(
            @jakarta.validation.constraints.NotBlank String userId,
            @jakarta.validation.constraints.NotNull
                    @tools.jackson.databind.annotation.JsonDeserialize(
                            using = VoiceInput.Flag.class)
                    Boolean autoVoice) {}

    @org.springframework.web.bind.annotation.PutMapping("/voice-profile")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void preference(@Valid @RequestBody Preference input, HttpServletRequest request) {
        var user = CurrentUser.of(request);
        if (user.type() != CurrentUser.Type.MEMBER || !input.userId().equals(user.userId()))
            throw new ApiException(ErrorCode.FORBIDDEN);
        samples.setAutoVoice(user.userId(), input.autoVoice());
    }

    @GetMapping("/voice-profile")
    org.springframework.http.ResponseEntity<AccountProfile> profile(HttpServletRequest request) {
        var user = CurrentUser.existing(request).map(CurrentUser::userId).orElse(null);
        return org.springframework.http.ResponseEntity.ok()
                .cacheControl(org.springframework.http.CacheControl.noStore())
                .body(
                        new AccountProfile(
                                user,
                                user == null ? null : samples.accountSample(user),
                                user != null && samples.autoVoice(user)));
    }

    @GetMapping("/voice-samples/{id}/availability")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @SecurityRequirement(name = "session")
    void availability(@PathVariable String id, HttpServletRequest request) {
        samples.checkAvailable(CurrentUser.of(request), id);
    }

    @Operation(summary = "녹음 삭제 및 복제 사용 중단", description = "**우선순위:** P0 · **인증:** 본인")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "삭제 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 내 것이 아닌 샘플")
    @DeleteMapping("/voice-samples/{voice_sample_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable("voice_sample_id") String voiceSampleId, HttpServletRequest http) {
        samples.delete(CurrentUser.of(http), voiceSampleId);
    }
}
