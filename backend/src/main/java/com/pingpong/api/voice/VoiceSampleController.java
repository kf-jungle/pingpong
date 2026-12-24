package com.pingpong.api.voice;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "목소리 샘플")
@RestController
@RequestMapping("/api/v1")
class VoiceSampleController {

    @Operation(
            summary = "목소리 녹음 등록, S3 업로드 주소 발급",
            description =
                    """
                    **우선순위:** P0 · **인증:** User/Guest

                    - 브라우저가 `upload_url`에 `PUT`으로 파일을 직접 올린다. `Content-Type`은 요청에 적은 `content_type`과 같아야 한다. [Amazon S3 문서](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html)
                    - 서버는 입장할 때 소유자, 업로드 여부, 실제 크기를 확인한다. 확인에 실패했을 때의 응답은 `docs/api/p0/README.md` "팀 확인이 필요한 항목" 8번 참고.
                    - 게스트의 녹음은 방이 끝나면 삭제한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "201",
            description = "녹음 정보 등록. 아직 업로드된 상태는 아님",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "413", description = "`FILE_TOO_LARGE`: 녹음 크기 한도 초과")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 허용하지 않는 녹음 형식")
    @PostMapping("/voice-samples")
    @ResponseStatus(HttpStatus.CREATED)
    CreateVoiceSampleResponse create(@Valid @RequestBody CreateVoiceSampleRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(summary = "목소리 녹음과 특징값 삭제", description = "**우선순위:** P0 · **인증:** 본인")
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "204", description = "삭제 완료. 응답 본문 없음")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없거나 내 것이 아닌 샘플")
    @DeleteMapping("/voice-samples/{voice_sample_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable("voice_sample_id") String voiceSampleId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
