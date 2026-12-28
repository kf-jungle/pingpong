package com.pingpong.api.room;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.PropertyNamingStrategies;
import tools.jackson.databind.json.JsonMapper;

class RoomDetailContractTests {

    private static final Path CONTRACT = Path.of("../contracts/room/detail.response.json");

    @Test
    @DisplayName("GET /rooms/{room_id} 계약 예시가 RoomDetailResponse DTO 형식과 일치한다")
    void matchesRoomDetailResponseDto() throws IOException {
        var json =
                JsonMapper.builder()
                        .propertyNamingStrategy(PropertyNamingStrategies.SNAKE_CASE)
                        .build();
        var raw = Files.readString(CONTRACT);

        var dto = json.readValue(raw, RoomDetailResponse.class);

        assertThat(dto.myParticipantId()).isEqualTo("p_1");
        assertThat(dto.participants()).hasSize(2);
        assertThat(json.readTree(json.writeValueAsString(dto))).isEqualTo(json.readTree(raw));
    }
}
