package com.pingpong.api.file;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "파일")
@RestController
@RequestMapping("/api/v1")
class FileController {

    @Operation(
            summary = "파일 등록, S3 업로드 주소 발급",
            description =
                    """
                    **우선순위:** P0 · **인증:** User

                    - 브라우저가 `upload_url`에 `PUT`으로 파일을 직접 올린다. `Content-Type`은 요청에 적은 `content_type`과 같아야 한다. [Amazon S3 문서](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html)
                    - 서버는 메시지에 첨부할 때 소유자, 업로드 여부, 실제 크기를 확인한다. 확인에 실패했을 때의 응답은 `docs/api/p0/README.md` "팀 확인이 필요한 항목" 8번 참고.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(
            responseCode = "201",
            description = "파일 정보 등록. 아직 업로드된 상태는 아님",
            useReturnTypeSchema = true)
    @ApiResponse(responseCode = "413", description = "`FILE_TOO_LARGE`: 파일 크기 한도 초과")
    @ApiResponse(responseCode = "422", description = "`INVALID_REQUEST`: 허용하지 않는 파일 형식")
    @PostMapping("/files")
    @ResponseStatus(HttpStatus.CREATED)
    CreateFileResponse create(@Valid @RequestBody CreateFileRequest request) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }

    @Operation(
            summary = "파일 다운로드 주소 조회",
            description =
                    """
                    **우선순위:** P0 · **인증:** Channel

                    - 검사 전이거나 차단된 파일도 200을 반환하고, 화면은 `status`로 상태를 구분한다.\
                    """)
    @SecurityRequirement(name = "session")
    @ApiResponse(responseCode = "200", description = "조회 성공", useReturnTypeSchema = true)
    @ApiResponse(responseCode = "403", description = "`FORBIDDEN`: 파일이 있는 채널에 접근할 수 없음")
    @ApiResponse(responseCode = "404", description = "`NOT_FOUND`: 없는 파일")
    @GetMapping("/files/{file_id}")
    FileDetailResponse get(@PathVariable("file_id") String fileId) {
        throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
    }
}
