package com.pingpong.api.common.error;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** CI 는 예시를 만들지 않고 비교만 한다. 실패하면 로컬에서 테스트를 실행하고 바뀐 contracts 를 커밋한다. */
class ErrorContractTests {

    @Test
    @DisplayName("contracts의 오류 예시는 ErrorCode와 같다")
    void matchesErrorCode() throws IOException {
        assertThat(ErrorContractGenerator.actual())
                .containsExactlyInAnyOrderEntriesOf(ErrorContractGenerator.expected());
    }
}
