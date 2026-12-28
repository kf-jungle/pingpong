package com.pingpong.api.room;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.pingpong.api.call.InterpretationSettingsResponse;
import com.pingpong.api.call.InterpretationStatus;
import com.pingpong.api.call.VoiceCloneStatus;
import com.pingpong.api.consent.Consents;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.jspecify.annotations.Nullable;

record RoomDetailResponse(
        @NotNull @Schema(description = "방 정보") RoomResponse room,
        @NotNull @Schema(description = "내 참여자 ID (제안)", example = "p_1") String myParticipantId,
        @JsonInclude(JsonInclude.Include.NON_NULL)
                @Schema(description = "초대 정보. `room_code_view` 권한이 있는 참여자(기본은 방장)에게만 포함")
                RoomInvite invite,
        @NotNull @Schema(description = "현재 참여자") List<RoomParticipantResponse> participants,
        @NotNull @Schema(description = "내 통역 설정") InterpretationSettingsResponse mySettings,
        @NotNull @Schema(description = "현재 참여자의 최신 동의") Consents myConsents,
        @Schema(description = "현재 참여자의 통화·복귀 변경 번호") long mySessionVersion,
        @NotNull @Schema(description = "통역 상태 (검토 중)") InterpretationStatus interpretationStatus,
        @Nullable
                @Schema(
                        description = "내 목소리 복제 상태. 등록한 샘플이 없으면 `null` (검토 중)",
                        requiredMode = RequiredMode.REQUIRED)
                VoiceCloneStatus voiceCloneStatus) {}
