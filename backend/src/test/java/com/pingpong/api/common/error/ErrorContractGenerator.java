package com.pingpong.api.common.error;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import tools.jackson.databind.json.JsonMapper;

/** ErrorCode 로 contracts/error.*.json 을 만든다. Gradle 의 generateErrorContracts 가 실행한다. */
class ErrorContractGenerator {

    static final Path CONTRACTS = Path.of("../contracts");

    public static void main(String[] args) throws IOException {
        var expected = expected();
        // ErrorCode 에서 지우거나 이름을 바꾼 코드의 예시를 지운다.
        for (var name : actual().keySet()) {
            if (!expected.containsKey(name)) {
                Files.delete(CONTRACTS.resolve(name));
            }
        }
        for (var example : expected.entrySet()) {
            Files.writeString(CONTRACTS.resolve(example.getKey()), example.getValue());
        }
    }

    /** 파일 이름과 있어야 할 내용. */
    static Map<String, String> expected() {
        var mapper = JsonMapper.shared();
        var examples = new TreeMap<String, String>();
        for (var code : ErrorCode.values()) {
            examples.put(
                    "error." + code.name().toLowerCase(Locale.ROOT) + ".json",
                    "{\n  \"code\": %s,\n  \"message\": %s\n}\n"
                            .formatted(
                                    mapper.writeValueAsString(code.name()),
                                    mapper.writeValueAsString(code.message())));
        }
        return examples;
    }

    /** 파일 이름과 지금 내용. */
    static Map<String, String> actual() throws IOException {
        var examples = new TreeMap<String, String>();
        try (var files = Files.newDirectoryStream(CONTRACTS, "error.*.json")) {
            for (var file : files) {
                examples.put(file.getFileName().toString(), Files.readString(file));
            }
        }
        return examples;
    }
}
