package com.pingpong.api.common.error;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.io.IOException;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class RequestDiagnosticsTest {
    @Test
    void 오류에서_경로와_인증값을_기록하지_않고_예외는_그대로_전달한다() throws Exception {
        var logger = (Logger) LoggerFactory.getLogger(RequestDiagnostics.class);
        var events = new ListAppender<ILoggingEvent>();
        events.start();
        logger.addAppender(events);
        try {
            var request = new MockHttpServletRequest("GET", "/rooms/secret");
            request.addHeader("Authorization", "secret");
            var response = new MockHttpServletResponse();
            var filter = new RequestDiagnostics();
            filter.doFilter(request, response, (req, res) -> {});
            assertThat(events.list).isEmpty();
            filter.doFilter(
                    request,
                    response,
                    (req, res) -> {
                        var result =
                                new GlobalExceptionHandler()
                                        .handle(
                                                new ApiException(
                                                        ErrorCode.ROOM_SESSION_UNAVAILABLE),
                                                request);
                        response.setStatus(result.getStatusCode().value());
                    });
            assertThatThrownBy(() ->
                            filter.doFilter(
                                    request,
                                    response,
                                    (req, res) -> {
                                        throw new IOException("secret");
                                    }))
                    .isInstanceOf(IOException.class);
            assertThat(events.list).hasSize(2);
            assertThat(events.list.get(0).getFormattedMessage())
                    .contains(
                            "error_code=ROOM_SESSION_UNAVAILABLE status=503 operation=unknown",
                            "request_id=",
                            "elapsed_ms=")
                    .doesNotContain("secret");
            assertThat(events.list.get(1).getFormattedMessage())
                    .contains("error_code=HTTP_500 status=500 operation=unknown")
                    .doesNotContain("secret");
        } finally {
            logger.detachAppender(events);
            events.stop();
        }
    }
}
