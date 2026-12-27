package com.pingpong.api.voice;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

@Component
class VoiceStorage implements AutoCloseable {
    private final String bucket;
    private final S3Presigner signer;
    private final S3Client client;

    VoiceStorage(@Value("${VOICE_SAMPLE_BUCKET:}") String bucket) {
        this.bucket = bucket;
        signer = S3Presigner.builder().region(Region.AP_NORTHEAST_2).build();
        client =
                S3Client.builder()
                        .region(Region.AP_NORTHEAST_2)
                        .overrideConfiguration(c ->
                                c.apiCallTimeout(Duration.ofSeconds(6))
                                        .apiCallAttemptTimeout(Duration.ofSeconds(3)))
                        .build();
    }

    private String key(String id) {
        if (bucket.isBlank()) throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        return "voice-staging/" + id;
    }

    CreateVoiceSampleResponse sign(String id, CreateVoiceSampleRequest input) {
        try {
            var signed =
                    signer.presignPutObject(p ->
                            p.signatureDuration(Duration.ofMinutes(5))
                                    .putObjectRequest(r ->
                                            r.bucket(bucket)
                                                    .key(key(id))
                                                    .contentType(input.contentType())
                                                    .contentLength(input.sizeBytes())
                                                    .ifNoneMatch("*")));
            return new CreateVoiceSampleResponse(id, signed.url().toString(), signed.expiration());
        } catch (SdkException e) {
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        }
    }

    // 통화 워커는 S3 권한을 갖지 않는다. GPU가 이번 합성에 쓸 한 객체만 읽는다.
    String referenceUrl(String id) {
        try {
            return signer.presignGetObject(p ->
                            p.signatureDuration(Duration.ofSeconds(15))
                                    .getObjectRequest(r -> r.bucket(bucket).key(key(id))))
                    .url()
                    .toString();
        } catch (SdkException ex) {
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        }
    }

    void verify(String id, long size, String type) {
        try {
            var head = client.headObject(r -> r.bucket(bucket).key(key(id)));
            if (head.contentLength() != size || !type.equals(head.contentType()))
                throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
        } catch (S3Exception e) {
            throw new ApiException(
                    e.statusCode() == 404
                            ? ErrorCode.VOICE_SAMPLE_INVALID
                            : ErrorCode.VOICE_CLONE_UNAVAILABLE);
        } catch (SdkException e) {
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        }
    }

    byte[] reference(String id, long size) {
        try {
            var object = client.getObjectAsBytes(r -> r.bucket(bucket).key(key(id)));
            byte[] bytes = object.asByteArrayUnsafe();
            if (bytes.length != size || !"audio/wav".equals(object.response().contentType()))
                throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
            VoiceAudio.validateReference(bytes);
            return bytes;
        } catch (SdkException ex) {
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        }
    }

    void delete(String id) {
        try {
            client.deleteObject(r -> r.bucket(bucket).key(key(id)));
        } catch (SdkException e) {
            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        }
    }

    @Override
    public void close() {
        signer.close();
        client.close();
    }
}
