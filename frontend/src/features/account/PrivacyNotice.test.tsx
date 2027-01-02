import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { App } from "../../App";
import { DisplayProvider } from "../../shared/display/DisplayProvider";
import { accountNotice } from "./accountNotice";
import { PrivacyNotice } from "./PrivacyNotice";
import { NoticeText } from "./ConsentNotice";

vi.mock("../room/RoomRealtime", () => ({
  RoomRealtime: () => <p>방 연결</p>,
}));

const request = vi.fn<typeof fetch>(() =>
  Promise.reject(new TypeError("offline")),
);

beforeEach(() => {
  // 개발 서버는 로그인 확인을 건너뛴다. 배포한 웹과 같은 경로로 확인한다.
  vi.stubEnv("DEV", false);
  vi.stubGlobal("fetch", request);
  request.mockClear();
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("개인정보 안내는 로그인 확인이나 방 연결 없이 바로 열린다", () => {
  window.history.replaceState(null, "", "/privacy");
  render(<App />);
  expect(screen.getByRole("heading", { name: "개인정보 안내" })).toBeDefined();
  expect(
    screen.getByRole("row", { name: /목소리 샘플.*방이 모두 빌 때까지/ }),
  ).toBeDefined();
  expect(
    screen.getByRole("row", {
      name: /통화 중 자동 등록.*3초.*이번 방에서만.*삭제/,
    }),
  ).toBeDefined();
  expect(
    screen.getByText(/자동 등록에 따로 동의해 모은 3초를 제외/),
  ).toBeDefined();
  for (const name of [
    /개인·그룹 대화방.*그룹 이름.*나가면 내 참여 기록을 삭제.*마지막 사람이 나가면 대화방과 글을 모두 삭제/,
    /채팅과 개인 메시지.*삭제 후 30일.*채널 삭제 시까지.*그룹에서 나가도 쓴 글은 남습니다/,
    /알림 설정.*그룹 대화별 알림/,
    /파티 초대.*초대 기록은 남음/,
    /알림 설정.*서버를 탈퇴/,
    /알림 중복 방지.*24시간/,
  ]) {
    expect(screen.getByRole("row", { name })).toBeDefined();
  }
  expect(document.title).toBe("개인정보 안내 · PingPong");
  expect(screen.queryByText("방 연결")).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

test("계정·서버 신고의 보관 범위와 만료·탈퇴 시 처리 기준을 안내한다", () => {
  window.history.replaceState(null, "", "/privacy");
  render(<App />);
  const report = screen.getByRole("row", { name: /계정·서버 신고 내역/ });
  const text = report.textContent;
  expect(text).toMatch(/신고자 회원 번호.*신고 대상 회원 또는 서버 번호/);
  expect(text).toMatch(/접수 후 90일.*매일 오전 3시\(한국 시간\).*삭제/);
  expect(text).toMatch(/신고 대상이 삭제돼도 보관 기간은 유지/);
  expect(text).toMatch(/신고자 계정이 삭제되면 신고자 번호만 제거/);
  expect(text).not.toMatch(/메시지|원문|녹음|통화 음성/);
});

test("메시지를 삭제해도 신고한 글 한 건과 작성자 번호는 별도 보관한다고 알린다", () => {
  window.history.replaceState(null, "", "/privacy");
  render(<App />);
  const chat = screen.getByRole("row", { name: /^채팅과 개인 메시지/ });
  expect(chat.textContent).toMatch(/삭제할 때까지.*신고된 메시지 사본.*별도/);
  const report = screen.getByRole("row", { name: /^메시지 신고/ });
  const text = report.textContent;
  expect(text).toMatch(/채팅.*개인·그룹 DM 한 건.*원문.*작성자 번호/);
  expect(text).toMatch(/메시지나 채널이 삭제돼도.*접수 후 90일.*별도 보관/);
  expect(text).toMatch(/매일 오전 3시\(한국 시간\).*만료된 내역.*삭제/);
  expect(text).toMatch(/신고자 계정이 삭제되면 신고자 번호만 제거/);
});

test("다른 화면은 지금처럼 방 연결과 로그인 확인을 시작한다", () => {
  render(<App />);
  expect(screen.getByText("방 연결")).toBeDefined();
  expect(request).toHaveBeenCalledWith(
    expect.stringMatching(/\/me$/),
    expect.objectContaining({ method: "GET" }),
  );
});

test("동의 내용에서 개인정보 안내를 새 탭으로 연다", () => {
  render(<NoticeText paragraphs={["동의 내용"]} />);
  const link = screen.getByRole("link", { name: /개인정보 안내/ });
  expect(link.getAttribute("href")).toBe("/privacy");
  expect(link.getAttribute("target")).toBe("_blank");
});

test.each([
  ["en", "speech synthesis", "speech recognition", "5 seconds", "30 days"],
  ["ja", "音声合成", "音声認識", "5秒", "30日"],
  ["zh", "语音合成", "语音识别", "5 秒", "30 天"],
])(
  "%s 화면에 조합된 AI 동의문과 개인정보 처리 안내가 번역되어 표시된다",
  (locale, synthesis, recognition, interval, retention) => {
    vi.spyOn(navigator, "language", "get").mockReturnValue(locale);
    const { container } = render(
      <DisplayProvider>
        <NoticeText paragraphs={accountNotice.ai} />
        <PrivacyNotice />
      </DisplayProvider>,
    );
    // 사전 항목을 순회하면 JSON과 안내 문장을 합친 실제 문단이 빠져도 발견하지 못한다.
    const consent = container
      .querySelector(".room-consent-notice")!
      .textContent.toLowerCase();
    const disclosures = screen
      .getAllByRole("definition")
      .map((item) => item.textContent);
    const interpretation = disclosures.find(
      (text) => text.includes("AWS") && text.includes("OpenAI"),
    );
    const ai = disclosures.find((text) => text.startsWith("OpenAI"));
    expect.soft(consent).toContain(synthesis);
    expect.soft(consent).toContain(recognition);
    expect.soft(consent).toContain(interval);
    expect.soft(interpretation).toContain(interval);
    expect.soft(ai).toContain(interval);
    expect.soft(ai).toContain(retention);
    expect.soft(container.textContent).not.toMatch(/[가-힣]/);
  },
);

test.each([
  [
    "en",
    /Interpretation playback times.*random ID that changes with each call.*No speech content or member information.*No fixed period/,
  ],
  [
    "ja",
    /通訳音声の再生時刻.*通話ごとに変わるランダムな番号.*発言内容や会員情報は含みません.*期間の定めなし/,
  ],
  [
    "zh",
    /口译音频播放时间.*每次通话都会更换的随机编号.*不包含发言内容或会员信息.*无固定期限/,
  ],
] as const)(
  "%s 통역 재생 시각 안내에 통화별 식별 방식과 수집 제외 정보, 보관 기간을 표시한다",
  (locale, row) => {
    vi.spyOn(navigator, "language", "get").mockReturnValue(locale);
    render(
      <DisplayProvider>
        <PrivacyNotice />
      </DisplayProvider>,
    );
    expect(screen.getByRole("row", { name: row })).toBeDefined();
  },
);
