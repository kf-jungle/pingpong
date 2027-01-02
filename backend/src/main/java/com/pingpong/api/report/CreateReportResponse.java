package com.pingpong.api.report;

import java.time.Instant;

record CreateReportResponse(String reportId, Instant createdAt) {}
