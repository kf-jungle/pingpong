package com.pingpong.api.report;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
class ReportCleanup {
    private final ReportRepository reports;

    ReportCleanup(ReportRepository reports) {
        this.reports = reports;
    }

    // 실패한 회차의 행도 다음 실행에서 같은 만료 조건으로 다시 수거한다.
    @Scheduled(cron = "0 0 3 * * *", zone = "Asia/Seoul")
    void deleteExpired() {
        reports.deleteExpired(reports.now());
    }
}
