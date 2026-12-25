package com.pingpong.api.common.error;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.json.JsonMapper;

/** 오류 코드와 메시지의 기준은 ErrorCode 다. 실패하면 contracts 의 예시를 ErrorCode 에 맞춘다. */
class ErrorContractTests {

    @ParameterizedTest(name = "{0}")
    @MethodSource("examples")
    @DisplayName("contracts의 오류 예시는 ErrorCode와 같다")
    void matchesErrorCode(String fileName) {
        var name = fileName.replaceAll("^error\\.|\\.json$", "").toUpperCase(Locale.ROOT);
        var code = ErrorCode.valueOf(name);
        var mapper = JsonMapper.shared();

        var example = mapper.readTree(Path.of("../contracts", fileName));

        assertThat(example)
                .isEqualTo(mapper.valueToTree(new ErrorResponse(code.name(), code.message())));
    }

    static List<String> examples() throws IOException {
        var names = new ArrayList<String>();
        try (var files = Files.newDirectoryStream(Path.of("../contracts"), "error.*.json")) {
            files.forEach(file -> names.add(file.getFileName().toString()));
        }
        return names;
    }
}
