import { webcrypto } from "node:crypto";
import { App } from "../../App";
import VoiceScreen from "../voice/VoiceScreen";
import { markReady, saveSample } from "../voice/sample";
import glossaryUpdated from "../../../../contracts/websocket/glossary.updated.json";
import deniedFixture from "../../../../contracts/error.room_reentry_denied.json";
import memberFixture from "../../../../contracts/account/me.response.json";
import partiesFixture from "../../../../contracts/room/public-rooms.response.json";
import detailFixture from "../../../../contracts/room/detail.response.json";
import messageRequest from "../../../../contracts/agent/invite-message.request.json";
import messageResponse from "../../../../contracts/agent/invite-message.response.json";
import currentFixture from "../../../../contracts/room/current.response.json";
import resumeFixture from "../../../../contracts/room/resume.response.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router";
import * as roomTerms from "../glossary/roomTerms";
import * as roomApi from "./roomApi";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { bindAudio, useAudio } from "../call/audioSettings";
import type { Room } from "livekit-client";
import * as liveCall from "../call/liveCall";
import { useAccount } from "../account/account";
import * as accountApi from "../account/accountApi";
import { accountNotice } from "../account/accountNotice";
import { ApiError } from "../../shared/api/client";
import { useInvitation } from "../onboarding/invitation";
import { RoomRealtime } from "./RoomRealtime";
import { reconnectRoomSession, useRoomSession } from "./roomSession";
import { RoomScreen } from "./RoomScreen";
import { beginEntry, canRetryInvite, needsConfirmation } from "./entryWarning";
import { useRoomCall } from "./roomCall";
import { useSession } from "./session";

const current = {
  roomId: "r_active",
  participantId: "p_active",
  roomToken: "<room_token>",
  livekitToken: "<livekit_token>",
};

const preview = {
  name: "다른 방",
  game: "valorant",
  map: null,
  capacity: 2,
  participants: 1,
  langs: ["ko" as const],
};

let sendRoomEvent: (event: object) => void;
function VoiceRoute() {
  return <h1>음성 채널{useLocation().search}</h1>;
}
function openRoom(path: string, reactStrictMode = false) {
  vi.stubGlobal(
    "WebSocket",
    class {
      onmessage?: (event: MessageEvent) => void;
      onopen?: () => void;
      constructor() {
        sendRoomEvent = (event) =>
          this.onmessage?.(
            new MessageEvent("message", { data: JSON.stringify(event) }),
          );
        queueMicrotask(() => this.onopen?.());
      }
      send() {
        const data = {
          type: "auth.ok",
          data: {
            room_id: current.roomId,
            participant_id: current.participantId,
          },
        };
        this.onmessage?.(
          new MessageEvent("message", { data: JSON.stringify(data) }),
        );
      }
      close = vi.fn();
    },
  );
  const client = new QueryClient();
  useInvitation.setState({ pending: { code: "012345", preview } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <RoomRealtime />
        <Link to="/screens/set-account">테스트 화면 이동</Link>
        <Routes>
          <Route path="/screens/channel-voice" element={<VoiceRoute />} />
          <Route path="/screens/code" element={<h1>코드 입력 화면</h1>} />
          <Route
            path="/screens/set-account"
            element={<Link to="/rooms/current">방으로 돌아가기</Link>}
          />
          <Route
            path="/screens/voice-enroll"
            element={<VoiceScreen deleting={false} />}
          />
          <Route path="*" element={<RoomScreen />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
    { reactStrictMode },
  );
  return client;
}

beforeEach(() => {
  vi.spyOn(roomTerms, "listRoomTerms").mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  useSession.setState({ current: null });
  useRoomCall.setState({ call: null });
  useInvitation.setState({ pending: null });
  useAccount.setState({ status: "checking" }, true);
  vi.restoreAllMocks();
  localStorage.removeItem("pingpong:room:languages");
  localStorage.removeItem("pingpong:room:invite-message");
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function details(
  code?: string,
  sessionVersion = detailFixture.my_session_version,
) {
  return Response.json({
    ...detailFixture,
    my_session_version: sessionVersion,
    invite: code
      ? { invite_url: "https://example.test/i/test-link", room_code: code }
      : undefined,
    room: {
      ...detailFixture.room,
      name: "현재 방",
      game: "pubg",
      map: null,
      capacity: 2,
      visibility: "private",
      host_participant_id: current.participantId,
    },
    my_participant_id: current.participantId,
    participants: [
      {
        participant_id: current.participantId,
        number: 1,
        nickname: "나",
        speak_lang: "ko",
      },
    ],
    my_settings: {
      ...detailFixture.my_settings,
      speak_lang: "ko",
      listen_lang: "ko",
    },
  });
}

function delayedResponse() {
  let resolve!: (response: Response) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<Response>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

test("서버 주소에 앞자리 0을 유지한 여섯 자리 링크를 표시하고 복사한다", async () => {
  useSession.setState({ current });
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", {
    clipboard: { writeText },
    languages: ["ko"],
  });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(details("012345")));
  openRoom("/rooms/current");
  fireEvent.click(await screen.findByRole("button", { name: "참여자 초대" }));
  const quick = screen.getByRole("button", { name: "상단 초대 코드 복사" });
  expect(quick.textContent).toBe("012345");
  fireEvent.click(quick);
  expect(writeText).toHaveBeenCalledWith("012345");
  const link = "https://example.test/012345";
  expect(screen.getByDisplayValue(link)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "초대 링크 복사" }));
  await screen.findByText("초대 링크를 복사했어요.");
  expect(writeText).toHaveBeenCalledWith(link);
});

test("초대 문구는 누를 때만 만들고 고른 언어와 말투를 기억하며 링크와 함께 복사한다", async () => {
  useSession.setState({ current });
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", {
    clipboard: { writeText },
    languages: ["ko"],
  });
  const messages: { path: string; init: RequestInit }[] = [];
  const reply = vi.fn(async () => Response.json(messageResponse));
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (path.endsWith("/invite-code"))
      return Response.json({ room_code: "034567" });
    if (!path.endsWith("/invite-message")) return details("012345");
    messages.push({ path, init });
    return reply();
  });
  openRoom("/rooms/current");
  const openInvite = async () =>
    fireEvent.click(await screen.findByRole("button", { name: "참여자 초대" }));
  const checked = (name: string) =>
    screen.getByRole<HTMLInputElement>("radio", { name }).checked;
  await openInvite();
  expect(checked("한국어") && checked("친근하게")).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: "English" }));
  expect(messages).toEqual([]);

  fireEvent.click(screen.getByRole("button", { name: "문구 만들기" }));
  await screen.findByText(messageResponse.text);
  expect(messages[0].path).toBe("/api/v1/rooms/r_active/invite-message");
  expect(JSON.parse(String(messages[0].init.body))).toEqual(messageRequest);
  fireEvent.click(screen.getByRole("button", { name: "문구 복사" }));
  await screen.findByText("초대 문구와 링크를 복사했어요.");
  expect(writeText).toHaveBeenCalledWith(
    messageResponse.text + "\nhttps://example.test/012345",
  );

  // 코드를 새로 받으면 복사해 둔 링크가 만료되므로 복사했다는 안내를 거둔다.
  fireEvent.click(screen.getByRole("button", { name: "코드 재발급" }));
  await screen.findByDisplayValue("https://example.test/034567");
  expect(screen.queryByText("초대 문구와 링크를 복사했어요.")).toBeNull();
  expect(screen.getByText(messageResponse.text)).toBeTruthy();

  // 말투를 바꾸면 고른 것과 다른 문구가 남지 않는다.
  fireEvent.click(screen.getByRole("radio", { name: "담백하게" }));
  expect(screen.queryByText(messageResponse.text)).toBeNull();
  expect(screen.queryByRole("button", { name: "문구 복사" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  await openInvite();
  expect(checked("English") && checked("담백하게")).toBe(true);

  reply.mockResolvedValueOnce(
    Response.json({ code: "AI_FAILED" }, { status: 502 }),
  );
  fireEvent.click(screen.getByRole("button", { name: "문구 만들기" }));
  await screen.findByText(
    "문구를 만들지 못했어요. 초대 링크는 그대로 보낼 수 있어요.",
  );
  reply.mockResolvedValueOnce(
    Response.json({ code: "AI_LIMIT_REACHED" }, { status: 429 }),
  );
  fireEvent.click(screen.getByRole("button", { name: "문구 만들기" }));
  await screen.findByText(
    "오늘 쓸 수 있는 AI 횟수를 다 썼어요. 초대 링크는 그대로 보낼 수 있어요.",
  );
  fireEvent.click(screen.getByRole("button", { name: "초대 링크 복사" }));
  await screen.findByText("초대 링크를 복사했어요.");
});

test("초대 문구를 만들 때 입장 정보가 만료됐으면 재입장 안내로 넘어간다", async () => {
  useSession.setState({ current });
  let expired = false;
  const rejected = () =>
    Response.json({ code: "ROOM_TOKEN_INVALID" }, { status: 401 });
  vi.stubGlobal("fetch", async (path: string) => {
    if (path.endsWith("/invite-message")) expired = true;
    return expired ? rejected() : details("012345");
  });
  openRoom("/rooms/current");
  fireEvent.click(await screen.findByRole("button", { name: "참여자 초대" }));
  fireEvent.click(screen.getByRole("button", { name: "문구 만들기" }));
  await screen.findByRole("button", { name: "초대 코드 입력" });
});

test("로컬에서는 운영 고정 링크의 경로를 유지하고 발급 후 숫자 링크를 표시한다", async () => {
  useSession.setState({ current });
  const info = await details().json();
  info.invite = {
    invite_url: "https://ping-pong.tech/i/test",
    room_code: null,
  };
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) =>
    Response.json(init.method === "POST" ? { room_code: "012345" } : info),
  );
  openRoom("/rooms/current");
  fireEvent.click(await screen.findByRole("button", { name: "참여자 초대" }));
  const link = screen.getByLabelText<HTMLInputElement>("초대 링크");
  expect(link.value).toBe(location.origin + "/i/test");
  fireEvent.click(screen.getByRole("button", { name: "코드 발급" }));
  await within(screen.getByRole("dialog", { name: "참여자 초대" })).findByText(
    "012345",
  );
  expect(link.value).toBe(location.origin + "/012345");
});

test.each(["직접 접속", "붙여넣기"])(
  "숫자 링크 %s 시 앞자리 0을 보존해 초대를 조회한다",
  async (mode) => {
    vi.stubEnv("DEV", false);
    vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({
      state: "none",
    });
    vi.spyOn(accountApi, "fetchMe").mockRejectedValue(
      new ApiError("LOGIN_REQUIRED", 401),
    );
    const request = vi.fn().mockResolvedValue(Response.json(preview));
    vi.stubGlobal("fetch", request);
    const code = mode === "직접 접속" ? "012345" : "023456";
    history.replaceState(null, "", mode === "직접 접속" ? "/" + code : "/");
    render(<App />);
    if (mode === "붙여넣기") {
      const field = await screen.findByLabelText("초대 코드 또는 링크");
      fireEvent.change(field, {
        target: { value: "https://other.test/" + code },
      });
      expect(field.getAttribute("aria-invalid")).toBe("true");
      expect(request).not.toHaveBeenCalled();
      fireEvent.change(field, {
        target: { value: location.origin + "/" + code },
      });
    }
    await screen.findByLabelText("닉네임");
    expect(request).toHaveBeenCalledWith(
      "/api/v1/invites/" + code,
      expect.anything(),
    );
    history.replaceState(null, "", "/");
  },
);

test("혼자 있는 방장은 통화 전 중앙에서만, 통화 중 상단에서만 초대한다", async () => {
  useSession.setState({ current: { ...current } });
  mockCurrentRoom();
  openRoom("/rooms/current");
  const center = { name: "참여자 초대" };
  const top = { name: "초대" };
  const button = await screen.findByRole("button", center);
  expect(button.closest(".cr-empty")).not.toBeNull();
  expect(screen.queryByRole("button", top)).toBeNull();
  act(() =>
    useRoomCall.setState({
      call: {
        connection: "connected",
        micOn: false,
        interpretation: "off",
        soundBlocked: false,
        speaking: [],
        volumes: {},
      },
    }),
  );
  expect(screen.queryByRole("button", center)).toBeNull();
  const invite = screen.getByRole("button", top);
  expect(invite.closest("header")).not.toBeNull();
  fireEvent.click(invite);
  expect(screen.getByRole("dialog", center)).toBeTruthy();
});

test("배포 첫 화면에서 기존 방으로 복귀하면 홈을 거치지 않고 참여자 화면이 열린다", async () => {
  vi.stubEnv("DEV", false);
  const ids = {
    room_id: current.roomId,
    participant_id: current.participantId,
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ ...currentFixture, ...ids, state: "ready" }),
    )
    .mockResolvedValueOnce(
      Response.json({ ...currentFixture, ...ids, state: "ready" }),
    )
    .mockResolvedValueOnce(
      Response.json({ ...resumeFixture, ...ids, resume_target: "room" }),
    )
    .mockResolvedValueOnce(details("012345", resumeFixture.session_version));
  vi.stubGlobal("fetch", request);
  openRoom("/");
  const resume = await screen.findByRole("button", {
    name: "기존 방으로 돌아가기",
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    "/api/v1/room-sessions/current",
    expect.objectContaining({ method: "GET" }),
  );
  fireEvent.click(resume);
  await screen.findByRole("button", { name: "통화 연결" });
  expect(screen.queryByRole("link", { name: "방으로 돌아가기" })).toBeNull();
  expect(request).toHaveBeenCalledTimes(4);
});

test("통화방을 열어 둔 회원은 로고로 홈에 갔다가 같은 방으로 돌아온다", async () => {
  vi.stubEnv("DEV", false);
  prepareMember();
  useSession.setState({ current });
  mockCurrentRoom();
  openRoom("/rooms/current");
  fireEvent.click(await screen.findByRole("link", { name: "PingPong 홈" }));
  const home = await screen.findByRole("region", { name: "참여 중인 임시방" });
  expect(screen.getByRole("button", { name: "홈" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "AI" })).toBeNull();
  expect(screen.queryByRole("link", { name: "임시방 만들기" })).toBeNull();
  fireEvent.click(within(home).getByRole("link", { name: "방으로 돌아가기" }));
  await screen.findByRole("heading", { name: "현재 방" });
  expect(useSession.getState().current).toBe(current);
});

test("참여 중인 게스트는 홈 주소를 열어도 하나의 음성 채널이 있는 현재 방으로 돌아온다", async () => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current });
  const request = mockCurrentRoom();
  openRoom("/screens/home");
  const heading = await screen.findByRole("heading", { name: "현재 방" });
  expect(screen.getByText("나님의 방")).toBeDefined();
  expect(heading.parentElement?.textContent).toBe("현재 방1 / 2명배틀그라운드");
  const rail = screen.getByLabelText("임시방 정보");
  expect(rail.querySelectorAll(".cr-channel")).toHaveLength(1);
  expect(rail.textContent).not.toContain("내 언어");
  expect(screen.queryByRole("button", { name: /홈/ })).toBeNull();
  expect(screen.queryByRole("link", { name: /홈/ })).toBeNull();
  expectDetailsOnly(request);
});

test("배포 방의 통화 제어에서 내 프로필과 현재 방의 동의 설정을 연다", async () => {
  vi.stubEnv("DEV", false);
  const consent = {
    aiProcessing: true,
    voiceEnrollment: false,
    transcript: false,
  };
  useSession.setState({
    current: { ...current, entry: { session: current, consent } },
  });
  const request = mockCurrentRoom();
  openRoom("/rooms/current");
  const dock = within(await screen.findByRole("region", { name: "통화 제어" }));
  expect(
    screen.queryByRole("button", { name: "대화 기록 동의 설정" }),
  ).toBeNull();
  const profile = dock.getByRole("button", { name: "내 프로필" });
  expect(profile.textContent).toContain("게스트 · 배틀그라운드");
  fireEvent.click(profile);
  const info = screen.getByRole("dialog", { name: "내 프로필" });
  expect(info.textContent).toContain("방장 · 음성 연결 대기");
  expect(info.textContent).toContain("배틀그라운드 · 현재 방");
  expect(info.textContent).toContain("말하기 · 한국어");
  expect(info.textContent).toContain("듣기 · 한국어");
  expect(info.textContent).not.toContain("다음에 방을 만들거나");
  expect(info.textContent).toContain(
    "방 설정의 ‘통역 언어’에서 바꿀 수 있어요.",
  );
  fireEvent.click(within(info).getByRole("button", { name: "닫기" }));
  expect(profile.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(dock.getByRole("button", { name: "설정" }));
  const settings = within(screen.getByRole("dialog", { name: "방 설정" }));
  expect(settings.getByRole("button", { name: "내 목소리" })).toBeDefined();
  expect(settings.getByRole("button", { name: "방 용어집" })).toBeDefined();
  const name = "대화 기록 동의 설정";
  fireEvent.click(settings.getByRole("button", { name }));
  expect(screen.getByRole("dialog", { name })).toBeDefined();
  expectDetailsOnly(request);
});

test("배포 방에서 방 나가기와 통화만 종료를 구분하고 통화만 끊으면 방에 남는다", async () => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current: { ...current } });
  mockCurrentRoom();
  openRoom("/rooms/current");
  await screen.findByRole("button", { name: "통화 연결" });
  expect(screen.queryByRole("button", { name: /방 종료|퇴장/ })).toBeNull();
  expect(screen.getByRole("button", { name: "방 나가기" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "통화만 종료" })).toBeNull();
  expect(screen.queryByText(/시연|Alex|도윤/)).toBeNull();
  const dock = within(screen.getByRole("region", { name: "통화 제어" }));
  expect(screen.getByText("통화 참여 전")).toBeDefined();
  const button = (name: string) =>
    dock.getByRole<HTMLButtonElement>("button", { name });
  expect(dock.getByText("음성 연결 대기")).toBeDefined();
  expect(dock.getByText("현재 방")).toBeDefined();
  const profileOnly = () => {
    expect(dock.getAllByRole("button")).toEqual([
      button("내 프로필"),
      button("설정"),
    ]);
    expect(dock.queryByRole("group", { name: "통화 도구" })).toBeNull();
  };
  profileOnly();
  act(() =>
    useRoomCall.setState({
      call: {
        connection: "connected",
        micOn: false,
        interpretation: "off",
        soundBlocked: false,
        speaking: [],
        volumes: {},
      },
    }),
  );
  expect(screen.getByRole("button", { name: "방 나가기" })).toBeDefined();
  expect(dock.getByText("음성 연결됨")).toBeDefined();
  expect(button("마이크").disabled).toBe(false);
  expect(button("마이크").getAttribute("aria-pressed")).toBe("false");
  expect(button("듣기").disabled).toBe(false);
  // 헤드폰은 듣기를 끄고 켜며, 출력 옵션은 옆 화살표로만 연다.
  expect(button("듣기").hasAttribute("popovertarget")).toBe(false);
  expect(button("출력 옵션").getAttribute("popovertarget")).toBeTruthy();
  expect(button("듣기").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(button("듣기"));
  expect(button("듣기").getAttribute("aria-pressed")).toBe("false");
  expect(button("마이크").getAttribute("aria-pressed")).toBe("false");
  expect(useAudio.getState().deafened).toBe(true);
  expect(screen.getAllByText("듣기 꺼짐").length).toBeGreaterThan(0);
  fireEvent.click(button("듣기"));
  expect(useAudio.getState().deafened).toBe(false);
  expect(screen.queryByText("듣기 꺼짐")).toBeNull();
  expect(button("음성 연결 정보").closest(".cr-connection")).not.toBeNull();
  for (const name of ["마이크", "입력 옵션", "듣기", "출력 옵션", "설정"]) {
    expect(button(name).closest(".cr-profile")).not.toBeNull();
  }
  const tools = dock.getByRole("group", { name: "통화 도구" });
  for (const name of ["통역", "화면 공유", "용어집 열기", "목소리 설정 열기"]) {
    expect(tools.contains(button(name))).toBe(true);
  }
  // 화면을 고를 수 없는 브라우저에서는 눌러도 되는 것처럼 보이지 않게 한다.
  expect(button("화면 공유").disabled).toBe(true);
  expect(button("화면 공유").title).toBe(
    "이 브라우저에서는 화면을 공유할 수 없어요.",
  );
  act(() => {
    const call = useRoomCall.getState().call!;
    useRoomCall.setState({ call: { ...call, connection: "reconnecting" } });
  });
  expect(dock.getByText("음성 다시 연결 중")).toBeDefined();
  expect(screen.queryByText("듣는 중")).toBeNull();
  fireEvent.click(button("통화만 종료"));
  expect(screen.getByRole("heading", { name: "통화에서 나감" })).toBeDefined();
  expect(document.querySelector(".cr-dock .cr-actions")).toBeNull();
  profileOnly();
  expect(dock.queryByText("현재 방")).toBeNull();
  expect(button("내 프로필").disabled).toBe(false);
  expect(button("설정").disabled).toBe(false);
  fireEvent.click(button("내 프로필"));
  const profile = within(screen.getByRole("dialog", { name: "내 프로필" }));
  expect(profile.getByText(/통화에서 나감/)).toBeDefined();
  fireEvent.click(profile.getByRole("button", { name: "닫기" }));
  fireEvent.click(button("설정"));
  expect(screen.getByRole("dialog", { name: "방 설정" })).toBeDefined();
  expect(useRoomCall.getState().call).toBeNull();
  expect(useSession.getState().current?.roomId).toBe(current.roomId);
});

test("화면 공유 창은 720p·30과 소리 켬으로 열리고, 공유하는 사람의 화면을 골라 본다", async () => {
  vi.stubEnv("DEV", false);
  vi.stubGlobal("navigator", {
    ...navigator,
    userAgent: navigator.userAgent,
    mediaDevices: {
      getDisplayMedia: vi.fn(),
      getSupportedConstraints: () => ({ restrictOwnAudio: true }),
    },
  });
  useSession.setState({ current: { ...current } });
  mockCurrentRoom();
  openRoom("/rooms/current");
  await screen.findByRole("button", { name: "통화 연결" });
  const call = {
    connection: "connected" as const,
    micOn: false,
    interpretation: "off" as const,
    soundBlocked: false,
    speaking: [],
    volumes: {},
  };
  act(() => useRoomCall.setState({ call }));
  fireEvent.click(screen.getByRole("button", { name: "화면 공유" }));
  const dialog = within(screen.getByRole("dialog", { name: "화면 공유" }));
  const pressed = (name: string) =>
    dialog.getByRole("button", { name }).getAttribute("aria-pressed");
  expect([pressed("720p"), pressed("1080p")]).toEqual(["true", "false"]);
  expect([pressed("30"), pressed("60")]).toEqual(["true", "false"]);
  expect(
    dialog.getByRole<HTMLInputElement>("checkbox", {
      name: "컴퓨터 소리 함께 보내기",
    }).checked,
  ).toBe(true);
  fireEvent.click(dialog.getByRole("button", { name: "취소" }));

  act(() => useRoomCall.setState({ call: { ...call, shares: ["p_2"] } }));
  expect(screen.getByRole("button", { name: /화면 보기$/ })).toBeDefined();
  expect(document.querySelector("video")).toBeNull();
  act(() =>
    useRoomCall.setState({
      call: {
        ...call,
        shares: ["p_2"],
        watching: { participantId: "p_2", audio: false },
      },
    }),
  );
  expect(document.querySelector("video")).not.toBeNull();
  expect(screen.getByRole("button", { name: /그만 보기$/ })).toBeDefined();
});

test("통화를 끊은 사람은 음성 채널과 카드에서만 빠지고 방 인원은 유지된다", async () => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current });
  const info = await details().json();
  info.room.capacity = 4;
  info.participants.push({
    participant_id: "p_guest",
    number: 2,
    nickname: "손님",
    speak_lang: "en",
  });
  vi.stubGlobal("fetch", async () => Response.json(info));
  openRoom("/rooms/current");
  await screen.findByRole("button", { name: "통화 연결" });
  const channel = within(
    screen.getByRole("complementary", { name: "임시방 정보" }),
  );
  expect(channel.queryByText(/비공개|초대만/)).toBeNull();
  const update = (volumes: Record<string, number>) =>
    act(() =>
      useRoomCall.setState({
        call: {
          connection: "connected",
          micOn: false,
          interpretation: "off",
          soundBlocked: false,
          speaking: [],
          volumes,
        },
      }),
    );
  const lists = () => screen.getAllByRole("list", { name: "음성 채널 참여자" });
  update({ p_guest: 0 });
  expect(channel.getByText("2 / 4명")).toBeDefined();
  expect(lists()).toHaveLength(2);
  for (const list of lists()) {
    expect(within(list).getByText("손님")).toBeDefined();
  }
  update({});
  expect(channel.getByText("1 / 4명")).toBeDefined();
  expect(screen.getByText("2 / 4명")).toBeDefined();
  expect(lists()).toHaveLength(2);
  for (const list of lists()) {
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).queryByText("손님")).toBeNull();
  }
  const end = screen.getByRole("button", { name: "통화만 종료" });
  expect(end.textContent).toBe("");
  expect(end.querySelector("svg")).not.toBeNull();
  fireEvent.click(end);
  expect(document.querySelector(".cr-list li, .cr-members li")).toBeNull();
  expect(channel.queryByText(/4명/)).toBeNull();
  expect(screen.getByText("2 / 4명")).toBeDefined();
  expect(useSession.getState().current?.roomId).toBe(current.roomId);
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "통화 연결" })
      .disabled,
  ).toBe(false);
});

test("통화 연결 전에 취소하면 자동 연결을 다시 시도하지 않고 참여 전으로 돌아온다", async () => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current });
  const token = delayedResponse();
  const request = vi
    .fn()
    .mockResolvedValueOnce(details("012345"))
    .mockReturnValueOnce(token.promise);
  vi.stubGlobal("fetch", request);
  const create = vi.spyOn(liveCall, "createLiveCall").mockImplementation(() => {
    throw new Error("취소한 통화에 연결하면 안 됩니다.");
  });
  openRoom("/rooms/current");
  fireEvent.click(await screen.findByRole("button", { name: "통화 연결" }));
  await screen.findByRole("heading", { name: "통화 연결 중" });
  fireEvent.click(screen.getByRole("button", { name: "통화만 종료" }));
  await act(async () => {
    token.resolve(Response.json({ livekit_token: current.livekitToken }));
  });
  expect(useRoomCall.getState()).toMatchObject({
    callAttempted: true,
    leftCall: false,
    connecting: false,
    call: null,
  });
  expect(screen.getByText("통화 참여 전")).toBeDefined();
  expect(create).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledTimes(2);
  expect(useSession.getState().current).toBe(current);
});

function mockVoiceConnection() {
  const join = vi.fn();
  const setMicrophone = vi.fn();
  const startSound = vi.fn();
  vi.spyOn(liveCall, "createLiveCall").mockImplementation((_, __, update) => ({
    collectVoice: vi.fn(),
    join,
    setMicrophone,
    setInterpretationEnabled: vi.fn(),
    setInterpretationVolume: vi.fn(),
    setParticipantVolumes: vi.fn(),
    setOriginalVolumes: vi.fn(),
    setListenLang: vi.fn(),
    startShare: vi.fn(),
    stopShare: vi.fn(),
    watch: vi.fn(),
    setScreen: vi.fn(),
    setShareVolume: vi.fn(),
    startSound,
    leave: vi.fn(),
    setParticipants: () =>
      update({
        connection: "connected",
        micOn: false,
        interpretation: "off",
        soundBlocked: false,
        speaking: [],
        volumes: {},
      }),
  }));
  return { join, setMicrophone, startSound };
}

test("지정한 헤드셋이 빠지면 통화방에 마이크 연결 해제 안내를 표시한다", async () => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current });
  mockVoiceConnection();
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith("/livekit-token")
      ? Response.json({ livekit_token: current.livekitToken })
      : details(),
  );
  openRoom("/rooms/current");
  fireEvent.click(
    await screen.findByRole("button", { name: "현재 방 음성 채널 입장" }),
  );
  await screen.findByText("음성 연결됨");
  const devices = Object.assign(new EventTarget(), {
    enumerateDevices: async () => [],
  });
  const previous = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", {
    value: devices,
    configurable: true,
  });
  const setMicrophoneEnabled = vi.fn().mockResolvedValue(undefined);
  const unbind = bindAudio(
    { localParticipant: { setMicrophoneEnabled } } as unknown as Room,
    vi.fn(),
  );
  try {
    useAudio.setState({ input: "headset", output: "headset" });
    devices.dispatchEvent(new Event("devicechange"));
    const alert = await screen.findByText(/마이크 연결이 끊겼어요/);
    expect(alert.getAttribute("role")).toBe("alert");
    expect(setMicrophoneEnabled).toHaveBeenCalledWith(false);
  } finally {
    act(() => {
      unbind();
      useAudio.setState({ input: "", output: "" });
    });
    if (previous) Object.defineProperty(navigator, "mediaDevices", previous);
    else Reflect.deleteProperty(navigator, "mediaDevices");
  }
});

test("왼쪽 음성 채널에서 최초 입장과 재입장마다 마이크를 끈 채 한 번만 연결한다", async () => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current });
  const { join, setMicrophone, startSound } = mockVoiceConnection();
  const token = vi.fn(async () =>
    Response.json({ livekit_token: current.livekitToken }),
  );
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith("/livekit-token") ? token() : details(),
  );
  openRoom("/rooms/current");
  const channel = { name: "현재 방 음성 채널 입장" };
  const rail = within(await screen.findByLabelText("임시방 정보"));
  for (const attempt of [1, 2]) {
    const entry = rail.getByRole("button", channel);
    fireEvent.click(entry);
    expect(rail.queryByRole("button", channel)).toBeNull();
    const pending = screen.getByRole<HTMLButtonElement>("button", {
      name: "연결하고 있어요",
    });
    expect(pending.disabled).toBe(true);
    fireEvent.click(pending);
    await screen.findByText("음성 연결됨");
    expect(rail.queryByRole("button", channel)).toBeNull();
    expect(token).toHaveBeenCalledTimes(attempt);
    expect(join).toHaveBeenCalledTimes(attempt);
    expect(setMicrophone).not.toHaveBeenCalled();
    const dock = within(screen.getByRole("region", { name: "통화 제어" }));
    expect(dock.getByRole("group", { name: "통화 도구" })).toBeDefined();
    const listen = dock.getByRole("button", { name: "듣기" });
    expect(listen.getAttribute("aria-pressed")).toBe("true");
    act(() => {
      const call = useRoomCall.getState().call!;
      useRoomCall.setState({ call: { ...call, soundBlocked: true } });
    });
    // 브라우저가 소리를 막았으면 듣기를 끄지 않고 막힌 소리부터 켠다.
    expect(listen.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(listen);
    expect(startSound).toHaveBeenCalledTimes(attempt);
    expect(useAudio.getState().deafened).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "통화만 종료" }));
    expect(dock.queryByRole("group", { name: "통화 도구" })).toBeNull();
    expect(useSession.getState().current).toBe(current);
  }
});

function pickLanguage(group: string, name: string) {
  const choices = within(screen.getByRole("radiogroup", { name: group }));
  fireEvent.click(choices.getByRole("radio", { name }));
}

test("방을 만든 직후에만 코드 발급과 마이크를 끈 통화 연결을 한 번씩 요청한다", async () => {
  vi.stubEnv("DEV", false);
  vi.stubGlobal("crypto", webcrypto);
  const info = await details().json();
  info.invite = { invite_url: "https://example.test/i/test", room_code: null };
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "GET") return Response.json(info);
    requests.push(url);
    if (url.endsWith("/rooms"))
      info.room.game = JSON.parse(String(init.body)).game;
    if (url.endsWith("/guest-sessions"))
      return new Response(null, { status: 204 });
    if (url.endsWith("/invite-code"))
      return Response.json({ room_code: "024680" });
    if (url.endsWith("/livekit-token"))
      return Response.json({ livekit_token: current.livekitToken });
    return Response.json({
      room_id: current.roomId,
      participant_id: current.participantId,
      room_token: current.roomToken,
      livekit_token: current.livekitToken,
      invite_url: info.invite.invite_url,
    });
  });
  const { join, setMicrophone } = mockVoiceConnection();
  openRoom("/rooms/new", true);
  const change = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const click = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  change("방 이름", "현재 방");
  change("게임", "valorant");
  click("다음");
  change("닉네임", "나");
  pickLanguage("내 언어", "日本語");
  fireEvent.click(screen.getByRole("button", { name: /^듣기 언어/ }));
  pickLanguage("듣기 언어", "English");
  fireEvent.click(screen.getByLabelText(/필수.*게스트 이용약관/));
  fireEvent.click(screen.getByLabelText(/필수.*실시간 AI 통역/));
  expect(requests).toEqual([]);
  click("만들기");
  await screen.findByText("음성 연결됨");
  expect(info.room.game).toBe("valorant");
  const heading = screen.getByRole("heading", { name: "현재 방" });
  expect(heading.parentElement?.textContent).toBe("현재 방1 / 2명발로란트");
  expect(setMicrophone).not.toHaveBeenCalled();
  click("초대");
  await within(screen.getByRole("dialog", { name: "참여자 초대" })).findByText(
    "024680",
  );
  click("닫기");
  click("통화만 종료");
  fireEvent.click(screen.getByRole("link", { name: "테스트 화면 이동" }));
  fireEvent.click(await screen.findByRole("link", { name: "방으로 돌아가기" }));
  await screen.findByRole("heading", { name: "통화에서 나감" });
  expect(document.querySelector(".cr-dock .cr-actions")).toBeNull();
  expect(join).toHaveBeenCalledTimes(1);
  expect(requests.sort()).toEqual([
    "/api/v1/guest-sessions",
    "/api/v1/rooms",
    "/api/v1/rooms/r_active/invite-code",
    "/api/v1/rooms/r_active/livekit-token",
  ]);
  click("통화 연결");
  const dock = within(screen.getByRole("region", { name: "통화 제어" }));
  await dock.findByText("음성 연결됨");
  expect(dock.getByRole("button", { name: "통화만 종료" })).toBeDefined();
  expect(join).toHaveBeenCalledTimes(2);
  expect(setMicrophone).not.toHaveBeenCalled();

  cleanup();
  useSession.setState({ current: null });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(preview)),
  );
  openRoom("/i/test-link");
  const nickname = await screen.findByLabelText<HTMLInputElement>("닉네임");
  const entry = new FormData(nickname.form!);
  expect(entry.get("speak_lang")).toBe("ja");
  expect(entry.get("listen_lang")).toBe("en");
  expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(0);
});

test.each([
  [true, "off", "같은 언어 · 원음"],
  [false, "off", "통역 꺼짐 · 원음"],
  [true, "preparing", "통역 준비 중 · 원음"],
  [true, "failed", "통역 실패 · 원음"],
] as const)("통역 %s, %s → %s", async (on, state, label) => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current });
  const info = await details().json();
  info.my_settings.interpretation_on = on;
  info.my_settings.listen_lang = "en";
  info.participants.push({
    participant_id: "p_guest",
    number: 2,
    nickname: "손님",
    speak_lang: "en",
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(info)),
  );
  openRoom("/rooms/current");
  await screen.findByRole("button", { name: "통화 연결" });
  act(() =>
    useRoomCall.setState({
      call: {
        connection: "connected",
        micOn: false,
        interpretation: state,
        soundBlocked: false,
        speaking: [],
        volumes: { p_guest: 1 },
      },
    }),
  );
  expect(screen.getByText(label)).toBeDefined();
});

test("발급 권한만 잃은 참여자는 방에 남고 이전 방장용 초대 정보는 사라진다", async () => {
  useSession.setState({ current });
  const next = await details().json();
  next.room.host_participant_id = "p_new";
  next.participants.push({
    participant_id: "p_new",
    number: 2,
    nickname: "새 방장",
    speak_lang: "ko",
  });
  const request = vi
    .fn()
    .mockResolvedValueOnce(details("012345"))
    .mockResolvedValueOnce(
      Response.json({ code: "FORBIDDEN" }, { status: 403 }),
    )
    .mockResolvedValueOnce(Response.json(next));
  vi.stubGlobal("fetch", request);
  openRoom("/rooms/current");
  fireEvent.click(await screen.findByRole("button", { name: "참여자 초대" }));
  fireEvent.click(screen.getByRole("button", { name: "코드 재발급" }));
  await screen.findAllByText("새 방장");
  expect(screen.queryByText("012345")).toBeNull();
  expect(screen.queryByLabelText("초대 링크")).toBeNull();
  expect(screen.queryByRole("button", { name: "초대 코드 입력" })).toBeNull();
  expect(request.mock.calls.map(([, init]) => init.method)).toEqual([
    "GET",
    "POST",
    "GET",
  ]);
});

test.each(["조회 먼저", "발급 먼저", "발급 응답 유실"])(
  "다른 화면에서 같은 방으로 돌아와도 발급 중 중복 요청을 막고 최신 코드만 복사한다 (%s)",
  async (order) => {
    useSession.setState({ current });
    const issue = delayedResponse();
    const stale = delayedResponse();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", {
      clipboard: { writeText },
      languages: ["ko"],
    });
    const post = vi
      .fn()
      .mockReturnValueOnce(issue.promise)
      .mockResolvedValueOnce(Response.json({ room_code: "034567" }));
    const get = vi
      .fn()
      .mockResolvedValueOnce(details("012345"))
      .mockReturnValueOnce(stale.promise)
      .mockImplementation(async () => details("023456"));
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) =>
      init.method === "POST" ? post() : get(),
    );
    const client = openRoom("/rooms/current");
    const button = { name: "코드 재발급" };
    const copy = { name: "초대 코드 복사" };
    const invite = { name: "참여자 초대" };
    fireEvent.click(await screen.findByRole("button", invite));
    fireEvent.click(await screen.findByRole("button", button));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    fireEvent.click(screen.getByRole("link", { name: "테스트 화면 이동" }));
    const back = await screen.findByRole("link", { name: "방으로 돌아가기" });
    await waitFor(() =>
      expect(
        client
          .getQueryCache()
          .getAll()
          .map((q) => q.queryKey),
      ).toEqual([roomTerms.roomTermsKey(current.roomId)]),
    );
    expect(get).toHaveBeenCalledTimes(1);
    act(() => reconnectRoomSession());
    fireEvent.click(back);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    if (order === "조회 먼저") {
      stale.resolve(details("012345"));
      fireEvent.click(await screen.findByRole("button", invite));
      const pending = await screen.findByRole("button", button);
      expect(pending.hasAttribute("disabled")).toBe(true);
      expect(screen.queryByRole("button", copy)).toBeNull();
      expect(screen.queryByText("012345")).toBeNull();
      expect(
        screen.queryByDisplayValue("https://example.test/012345"),
      ).toBeNull();
      const share = screen.getByRole("button", { name: "초대 링크 복사" });
      expect(share.hasAttribute("disabled")).toBe(true);
      fireEvent.click(pending);
      expect(post).toHaveBeenCalledTimes(1);
    }
    if (order === "발급 응답 유실") {
      issue.reject(new TypeError("네트워크 오류"));
    } else {
      issue.resolve(Response.json({ room_code: "023456" }));
    }
    if (order !== "조회 먼저") {
      await waitFor(() => expect(get).toHaveBeenCalledTimes(3));
      stale.resolve(details("012345"));
      fireEvent.click(await screen.findByRole("button", invite));
    }
    await within(
      screen.getByRole("dialog", { name: "참여자 초대" }),
    ).findByText("023456");
    const link = screen.getByLabelText<HTMLInputElement>("초대 링크");
    expect(link.value).toBe("https://example.test/023456");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", copy));
    expect(writeText).toHaveBeenCalledWith("023456");
    fireEvent.click(screen.getByRole("button", button));
    await within(
      screen.getByRole("dialog", { name: "참여자 초대" }),
    ).findByText("034567");
    expect(link.value).toBe("https://example.test/034567");
    fireEvent.click(screen.getByRole("button", { name: "초대 링크 복사" }));
    expect(writeText).toHaveBeenLastCalledWith(link.value);
    expect(post).toHaveBeenCalledTimes(2);
  },
);

test("StrictMode에서 첫 방 상세 조회를 한 번만 전송한다", async () => {
  useSession.setState({ current });
  const request = vi.fn().mockImplementation(async () => details());
  vi.stubGlobal("fetch", request);
  openRoom("/rooms/current", true);
  await screen.findByRole("heading", { name: "현재 방" });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    "/api/v1/rooms/r_active",
    expect.objectContaining({ method: "GET" }),
  );
});

function mockCurrentRoom() {
  const request = vi.fn().mockImplementation(async () => details("045678"));
  vi.stubGlobal("fetch", request);
  return request;
}

/** 방 조회는 그대로 두고 설정 저장만 서버처럼 처리한다. */
function mockSettings() {
  const rest = fetch;
  let saved = { ...detailFixture.my_settings };
  const save = vi.fn(async (body: Partial<typeof saved>) => {
    saved = { ...saved, ...body };
    return Response.json(saved);
  });
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    init.method === "PATCH"
      ? save(JSON.parse(String(init.body)))
      : rest(url, init),
  );
  return save;
}

function expectDetailsOnly(request: ReturnType<typeof vi.fn>) {
  expect(request).toHaveBeenCalled();
  for (const [path, options] of request.mock.calls) {
    expect(path).toBe("/api/v1/rooms/r_active");
    expect(options.method).toBe("GET");
  }
}

test.each(["/rooms/new", "/rooms/join", "/i/other-link"])(
  "참여 중에 %s로 이동하면 새 입장 요청 없이 기존 방으로 돌아갈 수 있다",
  async (path) => {
    useSession.setState({ current });
    const request = mockCurrentRoom();
    openRoom(path);
    await screen.findByRole("dialog", { name: "이미 참여 중인 방이 있어요" });
    expect(screen.getByText(/한 번에 한 방/)).toBeTruthy();
    expect(screen.queryByLabelText("닉네임")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("link", { name: "현재 방으로 돌아가기" }));
    await screen.findByRole("heading", { name: "현재 방" });
    expectDetailsOnly(request);
    expect(useSession.getState().current).toBe(current);
  },
);

test("다른 방 초대를 확인한 뒤 5초가 지나도 제한창과 복귀 링크의 포커스를 유지한다", async () => {
  vi.useFakeTimers();
  try {
    useSession.setState({ current });
    const first = delayedResponse();

    const request = mockCurrentRoom().mockReturnValueOnce(first.promise);
    openRoom("/i/other-link");
    expect(screen.getByRole("status").textContent).toContain("참여 중인 방");
    expect(screen.queryByRole("dialog")).toBeNull();

    first.resolve(details("045678"));
    await act(() => vi.advanceTimersByTimeAsync(10));
    const dialog = screen.getByRole("dialog", {
      name: "이미 참여 중인 방이 있어요",
    });
    const back = screen.getByRole("link", { name: "현재 방으로 돌아가기" });
    back.focus();
    await act(() => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(document.activeElement).toBe(back);
    expect(request).toHaveBeenCalledTimes(1);

    fireEvent.click(back);

    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByRole("heading", { name: "현재 방" })).toBeTruthy();
    expect(request).toHaveBeenCalledTimes(1);
    expectDetailsOnly(request);
    expect(useSession.getState().current).toBe(current);
  } finally {
    vi.useRealTimers();
  }
});

test("입장을 처리하는 동안 기존 방으로 돌아가기를 숨기지 않고, 거절되면 이유를 알린다", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const join = delayedResponse();
  let name = preview.name;
  const request = vi.fn((url: string) => {
    if (url.endsWith("/join")) return join.promise;
    if (url.endsWith("/room-sessions/current"))
      return Promise.resolve(Response.json(currentFixture));
    return Promise.resolve(Response.json({ ...preview, name }));
  });
  vi.stubGlobal("fetch", request);
  const client = openRoom("/i/test-link");
  const back = await screen.findByRole("button", {
    name: "기존 방으로 돌아가기",
  });
  fireEvent.change(screen.getByLabelText("닉네임"), {
    target: { value: "나" },
  });
  fireEvent.click(screen.getByLabelText(/필수.*게스트 이용약관/));
  fireEvent.click(screen.getByLabelText(/필수.*실시간 AI 통역/));
  fireEvent.click(screen.getByRole("button", { name: "임시방 입장" }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      "/api/v1/invites/test-link/join",
      expect.anything(),
    ),
  );
  // 처리하는 사이 화면이 다시 그려져도 남아 있어야 한다. 사라졌다가 생기면 화면이 밀려 이유가 화면 밖으로 나간다.
  name = "이름을 바꾼 방";
  void client.refetchQueries();
  await screen.findByRole("heading", { name });
  expect(back.isConnected).toBe(true);
  expect(back).toHaveProperty("disabled", true);

  join.resolve(Response.json({ code: "FORBIDDEN" }, { status: 403 }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "한 번에 한 방에만",
  );
  expect(screen.getByRole("alert").textContent).not.toContain("내보");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(back.isConnected).toBe(true);
  expect(back).toHaveProperty("disabled", false);
});

function prepareMember() {
  const member = {
    userId: memberFixture.user_id,
    nickname: "연습회원",
    tag: "1234",
    email: null,
    hasPassword: memberFixture.has_password,
    speakLang: "ko" as const,
    listenLang: "en" as const,
    aiProcessing: true,
  };
  useAccount.setState({ status: "member", member }, true);
  vi.spyOn(accountApi, "fetchMe").mockResolvedValue(member);
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  return member;
}

test("회원이 입장하면서 다시 동의할 때는 채팅 번역까지 적은 계정 안내를 보인다", () => {
  const member = prepareMember();
  useAccount.setState(
    { status: "member", member: { ...member, aiProcessing: null } },
    true,
  );
  openRoom("/rooms/join");

  fireEvent.click(
    screen.getByRole("button", { name: /실시간 AI 통역 처리 보기/ }),
  );

  const text = screen.getByRole("dialog", {
    name: "음성 사용 및 실시간 AI 통역 처리",
  }).textContent;
  expect(text).toContain(accountNotice.chat_translation);
  expect(text).toContain("동의문 버전 " + accountNotice.version);
});

test("다른 탭에서 계정이 바뀌면 앞사람이 체크한 동의를 이어받지 않는다", () => {
  const member = { ...prepareMember(), aiProcessing: null };
  useAccount.setState({ status: "member", member }, true);
  openRoom("/rooms/join");
  const box = () =>
    screen.getByRole("checkbox", { name: /실시간 AI 통역 처리/ });
  fireEvent.click(box());
  expect(box()).toHaveProperty("checked", true);

  act(() => {
    // 같은 회원의 정보를 다시 받은 것은 그대로 둔다.
    useAccount.setState({ status: "member", member: { ...member } }, true);
  });
  expect(box()).toHaveProperty("checked", true);

  act(() => {
    const next = { ...member, userId: "other-member" };
    useAccount.setState({ status: "member", member: next }, true);
  });
  expect(box()).toHaveProperty("checked", false);
});

test("태그와 이메일이 같아도 계정이 바뀌면 입력하던 방 별명을 지운다", () => {
  const member = prepareMember();
  openRoom("/rooms/join");
  const field = () => screen.getByRole("textbox", { name: "닉네임" });
  fireEvent.change(field(), { target: { value: "이전별명" } });
  expect(field()).toHaveProperty("value", "이전별명");

  const next = { ...member, userId: "other-member", nickname: "다른회원" };
  act(() => {
    useAccount.setState({ status: "member", member: next }, true);
  });
  expect(field()).toHaveProperty("value", next.nickname);
});

test.each([
  ["방장", "기본값"],
  ["방장", "별명"],
  ["참여자", "기본값"],
  ["참여자", "별명"],
])(
  "회원 %s의 임시방 닉네임에 %s 적용 후 계정에는 언어만 반영한다",
  async (role, mode) => {
    vi.stubEnv("DEV", false);
    const member = prepareMember();
    const enter = vi.spyOn(roomApi, "enterRoom").mockResolvedValue(current);
    mockCurrentRoom();
    mockVoiceConnection();
    const host = role === "방장";
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));
    const change = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    const submit = host ? "만들기" : "임시방 입장";
    try {
      openRoom(host ? "/rooms/new" : "/rooms/join");
      if (host) {
        change("방 이름", "연습방");
        click("다음");
      }
      const field = screen.getByRole("textbox", { name: "닉네임" });
      expect(field).toHaveProperty("value", member.nickname);
      expect(field).toHaveProperty("readOnly", false);
      expect(field).toHaveProperty("disabled", false);
      expect(
        screen.queryByRole("button", {
          name: /^(닉네임 변경|변경|계정 닉네임 사용)$/,
        }),
      ).toBeNull();
      pickLanguage("내 언어", "日本語");
      fireEvent.click(screen.getByRole("checkbox", { name: /대화 기록 저장/ }));
      if (mode === "별명") {
        for (const invalid of ["   ", "가".repeat(21)]) {
          change("닉네임", invalid);
          click(submit);
          expect(field.getAttribute("aria-invalid")).toBe("true");
          expect(enter).not.toHaveBeenCalled();
        }
        change("닉네임", "방별명");
        expect(field.getAttribute("aria-invalid")).toBe("false");
      }
      click(submit);
      await waitFor(() => expect(useSession.getState().current).toBeTruthy());
      expect(enter).toHaveBeenCalledTimes(1);
      const [form, code] = enter.mock.calls[0];
      expect(code).toBe(host ? undefined : "012345");
      expect(form.getAll("nickname")).toEqual([
        mode === "별명" ? "방별명" : member.nickname,
      ]);
      expect(form.has("transcript")).toBe(true);
      expect(useAccount.getState()).toEqual({
        status: "member",
        member: { ...member, speakLang: "ja" },
      });
    } finally {
      localStorage.removeItem("pingpong:member");
    }
  },
);

test.each(["기본값", "별명"])(
  "입장 직전 계정 이름이 갱신돼도 응답 유실 후 %s 및 요청 ID를 유지한다",
  async (mode) => {
    vi.stubGlobal("crypto", webcrypto);
    const member = prepareMember();
    const nickname = mode === "별명" ? "방별명" : member.nickname;
    const updated = { ...member, nickname: "새계정이름" };
    vi.mocked(accountApi.fetchMe).mockResolvedValue(updated);
    const requests: unknown[] = [];
    vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
      if (!path.endsWith("/join")) return details();
      requests.push(JSON.parse(String(init.body)));
      if (requests.length === 1) throw new TypeError("응답 유실");
      return Response.json(
        {
          room_id: current.roomId,
          participant_id: current.participantId,
          room_token: current.roomToken,
          livekit_token: current.livekitToken,
        },
        { status: 201 },
      );
    });
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));
    try {
      openRoom("/rooms/join");
      const field = screen.getByRole("textbox", { name: "닉네임" });
      expect(field).toHaveProperty("value", member.nickname);
      if (mode === "별명")
        fireEvent.change(field, { target: { value: nickname } });
      click("임시방 입장");
      fireEvent.click(
        await screen.findByRole("button", { name: "입력 내용 다시 보기" }),
      );
      const restored = await screen.findByRole("textbox", { name: "닉네임" });
      expect(restored).toHaveProperty("value", nickname);
      click("임시방 입장");
      click("그래도 입장하기");
      await waitFor(() => expect(useSession.getState().current).toBeTruthy());
      expect(requests[0]).toMatchObject({
        nickname,
        request_id: expect.any(String),
      });
      expect(requests).toEqual([requests[0], requests[0]]);
      expect(useAccount.getState()).toEqual({
        status: "member",
        member: updated,
      });
      expect(needsConfirmation("join")).toBe(false);
    } finally {
      localStorage.removeItem("pingpong:member");
    }
  },
);

test("회원의 중복 참여 거절에는 내보내기 창을 표시하지 않는다", async () => {
  vi.stubGlobal("crypto", webcrypto);
  prepareMember();
  vi.stubGlobal("fetch", async (path: string) => {
    if (path.endsWith("/join"))
      return Response.json({ code: "FORBIDDEN" }, { status: 403 });
    return Response.json(preview);
  });
  openRoom("/i/test-link");
  fireEvent.click(await screen.findByRole("button", { name: "임시방 입장" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "한 번에 한 방에만",
  );
  expect(screen.getByRole("alert").textContent).not.toContain("내보");
  expect(screen.queryByRole("dialog")).toBeNull();
  localStorage.removeItem("pingpong:member");
});

test("공개 파티의 참여하기에서 내보낸 회원에게 입력 없이 즉시 거절하고 필터를 유지한다", async () => {
  await checkPartyDenial("미리보기");
});

test("미리보기 후 내보낸 회원도 입장 시 거절 사유를 확인하고 같은 필터로 돌아간다", async () => {
  await checkPartyDenial("입장");
});

async function checkPartyDenial(stage: "미리보기" | "입장") {
  vi.stubEnv("DEV", false);
  vi.stubGlobal("crypto", webcrypto);
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  const party = partiesFixture.items[0];
  const invite = "/api/v1/invites/" + party.invite_code;
  const join = vi.fn(() => Response.json(deniedFixture, { status: 403 }));
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (path === "/api/v1/me") return Response.json(memberFixture);
    if (path === "/api/v1/servers") return Response.json({ items: [] });
    if (path === invite)
      return stage === "미리보기"
        ? Response.json(deniedFixture, { status: 403 })
        : Response.json(party);
    if (path === invite + "/join" && init.method === "POST") return join();
    if (path.startsWith("/api/v1/rooms")) return Response.json(partiesFixture);
    throw new Error("예상하지 않은 요청");
  });
  history.replaceState(null, "", "/screens/home");
  try {
    render(<App />);
    fireEvent.change(await screen.findByLabelText("게임 필터"), {
      target: { value: party.game },
    });
    fireEvent.change(screen.getByLabelText("말하기 언어 필터"), {
      target: { value: "ko" },
    });
    fireEvent.click(
      await screen.findByRole("button", { name: party.name + " 참여하기" }),
    );
    if (stage === "입장")
      fireEvent.click(
        await screen.findByRole("button", { name: "임시방 입장" }),
      );
    const dialog = await screen.findByRole("dialog", {
      name: "이 방에 입장할 수 없어요",
    });
    expect(dialog.textContent).toContain(
      "방장이 회원님을 내보냈어요. 이 방이 끝날 때까지 같은 계정으로 다시 입장할 수 없어요.",
    );
    expect(dialog.textContent).not.toContain("한 번에 한 방");
    expect(screen.queryByLabelText("닉네임")).toBeNull();
    expect(screen.queryByRole("button", { name: "임시방 입장" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "확인" }));
    expect(await screen.findByLabelText("게임 필터")).toHaveProperty(
      "value",
      party.game,
    );
    expect(screen.getByLabelText("말하기 언어 필터")).toHaveProperty(
      "value",
      "ko",
    );
    expect(location.pathname).toBe("/screens/home");
    expect(useInvitation.getState().pending).toBeNull();
    expect(join).toHaveBeenCalledTimes(stage === "미리보기" ? 0 : 1);
  } finally {
    history.replaceState(null, "", "/");
    localStorage.removeItem("pingpong:member");
  }
}

test.each([
  [409, "ROOM_FULL", "방이 가득 찼어요"],
  [404, "INVITE_NOT_FOUND", "잘못된 초대 코드"],
  [410, "INVITE_EXPIRED", "만료된 초대"],
] as const)(
  "공개 파티에서 로그인이 만료된 뒤 게스트로 제출하면 %i 거절 사유가 보인다",
  async (status, code, message) => {
    vi.stubEnv("DEV", false);
    vi.stubGlobal("crypto", webcrypto);
    vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({
      state: "none",
    });
    const party = partiesFixture.items[0];
    const invite = "/api/v1/invites/" + party.invite_code;
    let expired = false;
    const lookup = vi.fn(() => Response.json(party));
    const join = vi.fn(() => Response.json({ code }, { status }));
    vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
      if (path === "/api/v1/me")
        return expired
          ? Response.json({ code: "LOGIN_REQUIRED" }, { status: 401 })
          : Response.json(memberFixture);
      if (path === "/api/v1/servers") return Response.json({ items: [] });
      if (path.startsWith("/api/v1/rooms"))
        return Response.json(partiesFixture);
      if (path === invite) return lookup();
      if (path === invite + "/join" && init.method === "POST") return join();
      throw new Error("예상하지 않은 요청");
    });
    history.replaceState(null, "", "/screens/home");
    try {
      render(<App />);
      fireEvent.click(
        await screen.findByRole("button", { name: party.name + " 참여하기" }),
      );
      const submit = () => screen.findByRole("button", { name: "임시방 입장" });
      const first = await submit();
      expired = true;
      fireEvent.click(first);
      await screen.findByText(/다시 로그인하거나 게스트로 입장/);
      expect(join).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText("닉네임"), {
        target: { value: "손님" },
      });
      for (const box of screen.getAllByRole("checkbox", { name: /필수/ }))
        fireEvent.click(box);
      fireEvent.click(await submit());
      await screen.findByText(message, { exact: false });
      expect(join).toHaveBeenCalledTimes(1);
      if (code === "ROOM_FULL") {
        fireEvent.click(
          screen.getByRole("button", { name: "빈자리 다시 확인" }),
        );
        await submit();
        expect(lookup).toHaveBeenCalledTimes(2);
        expect(join).toHaveBeenCalledTimes(1);
      }
    } finally {
      history.replaceState(null, "", "/");
      localStorage.removeItem("pingpong:member");
    }
  },
);

test.each(["숫자 코드", "링크", "만석 재조회"])(
  "%s에서 내보낸 계정은 양식과 재시도 없이 거절 안내만 본다",
  async (route) => {
    vi.stubEnv("DEV", false);
    vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({
      state: "none",
    });
    const code = route === "숫자 코드" ? "012345" : "test-link";
    const invite = "/api/v1/invites/" + code;
    const requests: string[] = [];
    vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
      if (path === "/api/v1/me") return Response.json(memberFixture);
      if (path === "/api/v1/servers") return Response.json({ items: [] });
      if (path.startsWith("/api/v1/rooms"))
        return Response.json(partiesFixture);
      if (path === "/api/v1/me/notification-settings")
        return Response.json({
          user_id: memberFixture.user_id,
          mode: "ALL",
          mentions: true,
          allow_mentions_when_muted: false,
          targets: [],
        });
      if (path === "/api/v1/dms")
        return Response.json({ items: [], next_before: null });
      requests.push(init.method + " " + path);
      if (route === "만석 재조회" && requests.length === 1)
        return Response.json({ ...preview, participants: preview.capacity });
      return Response.json(deniedFixture, { status: 403 });
    });
    const path = route === "숫자 코드" ? "/screens/home" : "/i/" + code;
    history.replaceState(null, "", path);
    try {
      render(<App />);
      if (route === "숫자 코드")
        fireEvent.change(await screen.findByLabelText("초대 코드 또는 링크"), {
          target: { value: code },
        });
      if (route === "만석 재조회")
        fireEvent.click(
          await screen.findByRole("button", { name: "빈자리 다시 확인" }),
        );
      const dialog = await screen.findByRole("dialog", {
        name: "이 방에 입장할 수 없어요",
      });
      expect(dialog.textContent).toContain("방장이 회원님을 내보냈어요");
      expect(screen.queryByLabelText("닉네임")).toBeNull();
      expect(screen.queryByText("빈자리 다시 확인")).toBeNull();
      fireEvent.click(within(dialog).getByRole("button", { name: "닫기" }));
      await screen.findByLabelText("게임 필터");
      expect(useInvitation.getState().pending).toBeNull();
      expect(requests).toEqual(
        Array(route === "만석 재조회" ? 2 : 1).fill("GET " + invite),
      );
    } finally {
      history.replaceState(null, "", "/");
      localStorage.removeItem("pingpong:member");
    }
  },
);

test.each([
  ["같은", "test-link", false],
  ["다른", "other-link", true],
] as const)(
  "재입장 거절 안내가 열리면 %s 초대의 응답 유실 경고를 구분한다",
  async (_, code, keepWarning) => {
    vi.stubGlobal("crypto", webcrypto);
    const pending = await beginEntry({ nickname: "연습회원" }, code);
    try {
      expect(await canRetryInvite(code)).toBe(true);
      vi.stubGlobal("fetch", async () =>
        Response.json(deniedFixture, { status: 403 }),
      );
      openRoom("/i/test-link");
      const dialog = await screen.findByRole("dialog", {
        name: "이 방에 입장할 수 없어요",
      });
      await waitFor(() => expect(needsConfirmation("join")).toBe(keepWarning));
      fireEvent.click(within(dialog).getByRole("button", { name: "확인" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(needsConfirmation("join")).toBe(keepWarning);
      expect(await canRetryInvite(code)).toBe(keepWarning);
    } finally {
      pending.rejected();
    }
  },
);

test.each(["test-link", "045678", "guest-link"])(
  "현재 방의 초대 %s는 경고와 재입장 없이 연결한다",
  async (code) => {
    const session = { ...current, entryCode: "guest-link" };
    useSession.setState({ current: session });
    const request = mockCurrentRoom();
    openRoom("/i/" + code);
    await screen.findByRole("heading", { name: "현재 방" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expectDetailsOnly(request);
    expect(useSession.getState().current).toBe(session);
  },
);

test("미리보기의 방 종료와 참여자 퇴장은 기존 세션을 바꾸지 않는다", () => {
  useSession.setState({ current });
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  openRoom("/rooms/preview");
  for (const name of [
    "방 종료",
    "방 종료 후 퇴장 (시연)",
    "시연에서 돌아가기",
    "참여자로 보기",
    "퇴장",
    "퇴장 (시연)",
    "시연에서 돌아가기",
  ]) {
    fireEvent.click(screen.getByRole("button", { name }));
    expect(useSession.getState().current).toBe(current);
  }
  expect(request).not.toHaveBeenCalled();
});

test.each([
  ["/rooms/new", "만들기"],
  ["/rooms/join", "임시방 입장"],
  ["/i/test-link", "임시방 입장"],
])("참여 중인 방이 없으면 %s에서 %s을 제공한다", async (path, name) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(preview)));
  openRoom(path);
  if (path === "/rooms/new") {
    const temporary = screen.getByRole("checkbox", {
      name: "임시방으로 만들기",
      checked: false,
    });
    const server = screen.getByRole("button", { name: "서버 파티 설정" });
    expect(server.hasAttribute("disabled")).toBe(true);
    fireEvent.click(temporary);
    fireEvent.change(screen.getByLabelText("방 이름"), {
      target: { value: "듀오 연습" },
    });
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
  }
  await screen.findByRole("button", { name });
  expect(screen.getByLabelText("닉네임")).toBeTruthy();
});

async function failDetails(status: number, code: string) {
  useSession.setState({ current });
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ code }, { status }));
  vi.stubGlobal("fetch", request);
  openRoom("/rooms/current");
  await screen.findByRole("alert");
  expect(useSession.getState().current).toBe(current);
  return request;
}

test.each([
  [401, "ROOM_TOKEN_INVALID"],
  [403, "FORBIDDEN"],
  [404, "NOT_FOUND"],
] as const)(
  "%i %s 뒤 초대 코드 입력을 선택해야만 세션을 해제한다",
  async (status, code) => {
    await failDetails(status, code);
    fireEvent.click(screen.getByRole("button", { name: "초대 코드 입력" }));
    await screen.findByRole("heading", { name: "코드 입력 화면" });
    expect(useSession.getState().current).toBeNull();
  },
);

test("권한 만료 후 수동 확인이 500으로 실패해도 초대 코드 입력을 유지하고 조회를 멈춘다", async () => {
  const request = await failDetails(401, "ROOM_TOKEN_INVALID");
  request.mockResolvedValueOnce(
    Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }),
  );
  vi.useFakeTimers();
  try {
    fireEvent.click(screen.getByRole("button", { name: "다시 확인" }));
    await act(() => vi.advanceTimersByTimeAsync(30000));
    expect(request).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "초대 코드 입력" }));
    expect(useSession.getState().current).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test("일시적 서버 오류는 현재 세션을 유지하고 재조회할 수 있다", async () => {
  const request = await failDetails(503, "INTERNAL_ERROR");
  expect(screen.queryByRole("button", { name: "초대 코드 입력" })).toBeNull();
  request.mockResolvedValueOnce(details());
  fireEvent.click(screen.getByRole("button", { name: "다시 확인" }));
  await screen.findByRole("heading", { name: "현재 방" });
  expect(useSession.getState().current).toBe(current);
});

test("권한 오류를 다시 확인하는 동안 이전 오류로 세션을 해제하지 않는다", async () => {
  const request = await failDetails(401, "ROOM_TOKEN_INVALID");
  let complete!: (value: Response) => void;
  request.mockReturnValueOnce(
    new Promise<Response>((done) => (complete = done)),
  );
  const reenter = screen.getByRole("button", { name: "초대 코드 입력" });
  fireEvent.click(screen.getByRole("button", { name: "다시 확인" }));
  fireEvent.click(reenter);
  complete(details());
  await screen.findByRole("heading", { name: "현재 방" });
  expect(useSession.getState().current).toBe(current);
});

test("같은 참여자의 갱신된 세션을 이전 권한 오류로 해제하지 않는다", async () => {
  const request = await failDetails(401, "ROOM_TOKEN_INVALID");
  const reenter = screen.getByRole("button", { name: "초대 코드 입력" });
  request.mockResolvedValueOnce(details());
  const renewed = { ...current, roomToken: "<renewed_token>" };
  act(() => useSession.setState({ current: renewed }));
  fireEvent.click(reenter);
  await screen.findByRole("heading", { name: "현재 방" });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(useSession.getState().current).toBe(renewed);
  expect(screen.queryByRole("heading", { name: "코드 입력 화면" })).toBeNull();
});

test("첫 용어 조회 중 변경 알림을 받으면 늦은 빈 응답 대신 최신 개수를 표시한다", async () => {
  useSession.setState({ current });
  vi.mocked(roomTerms.listRoomTerms).mockRestore();
  const first = delayedResponse();
  const glossary = vi
    .fn()
    .mockReturnValueOnce(first.promise)
    .mockImplementation(() =>
      Response.json({ items: [glossaryUpdated.data.term] }),
    );
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith("/glossary") ? glossary() : details(),
  );
  openRoom("/rooms/current");
  await waitFor(() => expect(glossary).toHaveBeenCalledTimes(1));
  act(() =>
    sendRoomEvent({
      ...glossaryUpdated,
      data: { ...glossaryUpdated.data, action: "upsert" },
    }),
  );
  first.resolve(Response.json({ items: [] }));
  await screen.findByText("추가 용어 1개 적용");
  expect(glossary).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("추가 용어 없음")).toBeNull();
});

test("방 화면에서 용어집을 열면 그 방에서 고친 용어를 방 토큰으로 읽는다", async () => {
  useSession.setState({ current });
  vi.mocked(roomTerms.listRoomTerms).mockRestore();
  const server = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    (url) =>
      Promise.resolve(
        url.includes("/glossary") ? Response.json({ items: [] }) : details(),
      ),
  );
  vi.stubGlobal("fetch", server);
  openRoom("/rooms/current");
  await screen.findByText("추가 용어 없음");
  expect(
    server.mock.calls.filter(([url]) => url.endsWith("/glossary")),
  ).toHaveLength(1);
  fireEvent.click(await screen.findByRole("button", { name: "용어집" }));

  await screen.findByRole("heading", { name: "방 용어집" });
  await screen.findByText("아직 고친 용어가 없어요.");
  // 기본 용어는 이 방의 게임으로 읽는다. 이 방은 맵을 고르지 않았다.
  expect(server.mock.calls.map(([sent]) => sent)).toContain(
    "/api/v1/glossary?game=pubg",
  );
  const [url, init] = server.mock.calls.find(([sent]) =>
    sent.endsWith("/glossary"),
  )!;
  expect(url).toBe("/api/v1/rooms/r_active/glossary");
  expect(new Headers(init?.headers).get("Authorization")).toBe(
    "Bearer " + current.roomToken,
  );
});

test.each(["left", "removed"])(
  "본인의 %s 이벤트를 받으면 퇴장 사유에 따라 이동하고 실제 세션을 정리한다",
  async (reason) => {
    const available = vi
      .spyOn(roomApi, "currentRoomSession")
      .mockResolvedValue({ state: "none" });
    vi.stubEnv("DEV", false);
    useSession.setState({ current });
    const request = mockCurrentRoom();
    openRoom("/rooms/current");
    await screen.findByRole("heading", { name: "현재 방" });
    act(() =>
      useSession.setState({ current: { ...current, entryCode: "other" } }),
    );
    act(() =>
      sendRoomEvent({
        type: "participant.left",
        data: { participant_id: current.participantId, count: 0, reason },
      }),
    );
    await screen.findByRole("heading", {
      name: reason === "left" ? "로그인" : "코드 입력 화면",
    });
    expect(useSession.getState().current).toBeNull();
    expect(available).toHaveBeenCalledTimes(reason === "left" ? 1 : 0);
    expect(request).toHaveBeenCalledTimes(1);
  },
);

test("배포 방의 명단, 내 프로필과 발화자 표시에 닉네임의 첫 글자를 표시한다", async () => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current });
  const info = await details("012345").json();
  info.participants[0].nickname = "가람";
  info.participants.push({
    participant_id: "p_guest",
    number: 2,
    nickname: "👩‍💻개발자",
    speak_lang: "en",
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(info)),
  );
  openRoom("/rooms/current");
  await screen.findByRole("button", { name: "통화 연결" });
  const initials = (selector: string) =>
    Array.from(
      document.querySelectorAll(selector + " .cr-avatar"),
      (element) => element.textContent,
    );
  for (const list of [".cr-list", ".cr-members"]) {
    expect(initials(list)).toEqual(["가", "👩‍💻"]);
  }
  expect(initials(".cr-profile")).toEqual(["가"]);
  act(() =>
    useRoomCall.setState({
      call: {
        connection: "connected",
        micOn: false,
        interpretation: "off",
        soundBlocked: false,
        speaking: ["p_guest"],
        volumes: { p_guest: 1 },
      },
    }),
  );
  expect(initials(".cr-dock .cr-actions")).toEqual(["👩‍💻"]);
  expect(document.querySelector(".cr-avatar svg")).toBeNull();
});

test("배포 방에서 퇴장을 취소하면 자리를 유지하고 확인한 경우에만 실제로 퇴장한다", async () => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current });
  const request = mockCurrentRoom();
  openRoom("/rooms/current");
  const leave = await screen.findByRole("button", { name: "방 나가기" });
  fireEvent.click(leave);
  await screen.findByRole("dialog", { name: "이 방에서 나갈까요?" });
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  expectDetailsOnly(request);
  expect(useSession.getState().current).toBe(current);
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  request.mockResolvedValueOnce(new Response(null, { status: 204 }));
  fireEvent.click(leave);
  fireEvent.click(screen.getByRole("button", { name: "나가기" }));
  await screen.findByRole("heading", { name: "로그인" });
  await screen.findByText("방에서 퇴장했어요.");
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenLastCalledWith(
    "/api/v1/rooms/r_active/participants/me",
    expect.objectContaining({ method: "DELETE" }),
  );
  expect(useSession.getState().current).toBeNull();
});

test("배포 방에 참여 중일 때만 문서를 닫기 전에 확인한다", async () => {
  vi.stubEnv("DEV", false);
  const leaving = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  useSession.setState({ current });
  mockCurrentRoom();
  openRoom("/rooms/current", true);
  await screen.findByRole("heading", { name: "현재 방" });
  expect(leaving()).toBe(true);
  act(() => useSession.setState({ current: null }));
  expect(leaving()).toBe(false);
});

test("듣기 모드와 하단 통역 버튼을 동기화하고 통역 음량을 기본값보다 높게 조절한다", async () => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current });
  mockCurrentRoom();
  const save = mockSettings();
  openRoom("/rooms/current");
  await screen.findByRole("button", { name: "통화 연결" });
  act(() =>
    useRoomCall.setState({
      call: {
        connection: "connected",
        micOn: false,
        interpretation: "ok",
        soundBlocked: false,
        speaking: [],
        volumes: { p_guest: 0 },
      },
    }),
  );
  const dock = within(screen.getByRole("region", { name: "통화 제어" }));
  const toggle = dock.getByRole("button", { name: "통역" });
  const slash = () => toggle.querySelector('path[d="M2 2 22 22"]');
  const original = screen.getByRole("button", { name: "원음" });
  const translated = screen.getByRole("button", { name: "번역음" });
  expect(translated.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(toggle);
  expect(original.getAttribute("aria-pressed")).toBe("true");
  expect(useRoomCall.getState().originalOnly).toBe(true);
  expect(slash()).not.toBeNull();
  fireEvent.click(translated);
  // 켜기는 서버에 저장된 뒤에 바뀐다.
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByText("통역 켜는 중")).toBeDefined();
  await waitFor(() => expect(toggle.getAttribute("aria-pressed")).toBe("true"));
  fireEvent.click(original);
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(toggle);
  await waitFor(() =>
    expect(translated.getAttribute("aria-pressed")).toBe("true"),
  );
  expect(save.mock.calls.map(([body]) => body.interpretation_on)).toEqual([
    false,
    true,
    false,
    true,
  ]);
  expect(useRoomCall.getState().originalOnly).toBe(false);
  expect(slash()).toBeNull();
  const slider = screen.getByRole("slider", { name: "통역 음량" });
  expect(slider.getAttribute("aria-valuetext")).toBe("100%");
  fireEvent.change(slider, { target: { value: "150" } });
  expect(useRoomCall.getState().interpretationVolume).toBe(150);
  expect(slider.getAttribute("aria-valuetext")).toBe("150%");
  fireEvent.click(screen.getByRole("button", { name: "듣기 · 한국어" }));
  const language = screen.getByRole("dialog", { name: "통역 언어" });
  const listening = within(
    within(language).getByRole("radiogroup", { name: "듣기 언어" }),
  );
  expect(
    listening.getByRole<HTMLInputElement>("radio", { name: "한국어" }).checked,
  ).toBe(true);
  expect(within(language).queryByRole("combobox")).toBeNull();
  expect(within(language).queryByRole("button", { name: "저장" })).toBeNull();
});

test("방 안에서 언어를 고르면 바로 저장하고 실패하면 이전 언어로 되돌려 알린다", async () => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current });
  mockCurrentRoom();
  const save = mockSettings();
  openRoom("/rooms/current");
  fireEvent.click(await screen.findByRole("button", { name: "설정" }));
  fireEvent.click(screen.getByRole("button", { name: "통역 언어" }));
  const language = within(screen.getByRole("dialog", { name: "통역 언어" }));
  const checked = (group: string) =>
    within(language.getByRole("radiogroup", { name: group }))
      .getAllByRole<HTMLInputElement>("radio")
      .filter((radio) => radio.checked)
      .map((radio) => radio.value);
  const response = delayedResponse();
  save.mockReturnValueOnce(response.promise);
  pickLanguage("듣기 언어", "日本語");
  expect(checked("듣기 언어")).toEqual(["ja"]);
  expect(language.getByRole("status").textContent).toContain("저장하고 있어요");
  await act(async () => {
    response.resolve(
      Response.json({ ...detailFixture.my_settings, listen_lang: "ja" }),
    );
  });
  expect(save.mock.calls).toEqual([[{ listen_lang: "ja" }]]);
  expect(language.getByRole("status").textContent).toContain("다음 말부터");
  expect(checked("듣기 언어")).toEqual(["ja"]);
  save.mockResolvedValueOnce(
    Response.json({ code: "INVALID_REQUEST" }, { status: 422 }),
  );
  pickLanguage("내 언어", "English");
  expect(checked("내 언어")).toEqual(["en"]);
  expect((await language.findByRole("alert")).textContent).toContain(
    "이전 언어를 유지",
  );
  expect(checked("내 언어")).toEqual(["ko"]);
  expect(checked("듣기 언어")).toEqual(["ja"]);
});

test("팀원마다 무엇으로 듣는지 보여 주고 음소거와 원음 함께 듣기를 조절한다", async () => {
  vi.stubEnv("DEV", false);
  useSession.setState({ current });
  const info = await details().json();
  info.room.capacity = 4;
  info.participants.push(
    ...[
      ["p_en", "엠마", "en"],
      ["p_en2", "노아", "en"],
      ["p_ko", "민지", "ko"],
    ].map(([participant_id, nickname, speak_lang], index) => ({
      participant_id,
      number: index + 2,
      nickname,
      speak_lang,
    })),
  );
  vi.stubGlobal("fetch", async () => Response.json(info));
  openRoom("/rooms/current");
  await screen.findByRole("button", { name: "통화 연결" });
  act(() =>
    useRoomCall.setState({
      call: {
        connection: "connected",
        micOn: false,
        interpretation: "failed",
        soundBlocked: false,
        speaking: [],
        volumes: { p_en: 0, p_en2: 1, p_ko: 1 },
      },
    }),
  );
  const card = (name: string) =>
    within(
      screen
        .getAllByRole("list", { name: "음성 채널 참여자" })
        .find((list) => list.className === "cr-members")!,
    )
      .getByText(name)
      .closest("li")!;
  const hearing = (name: string) =>
    card(name).querySelector(".cr-state")!.lastElementChild!.textContent;
  expect(["엠마", "노아", "민지"].map(hearing)).toEqual([
    "번역음",
    "원음",
    "원음",
  ]);
  const menu = document.getElementById(
    screen
      .getByRole("button", { name: "출력 옵션" })
      .getAttribute("popovertarget")!,
  )!;
  fireEvent(
    menu,
    Object.assign(new Event("toggle"), {
      newState: "open",
      oldState: "closed",
    }),
  );
  // 통역해서 듣는 언어마다 하나씩만 나온다. 같은 언어는 이미 원음이다.
  const slider = within(menu).getByRole<HTMLInputElement>("slider", {
    name: "English 원음 함께 듣기",
    hidden: true,
  });
  expect([slider.value, slider.max]).toEqual(["0", "100"]);
  expect(
    within(menu).queryByRole("slider", { name: /한국어/, hidden: true }),
  ).toBeNull();
  fireEvent.change(slider, { target: { value: "40" } });
  expect(useRoomCall.getState().originalVolumes).toEqual({ en: 40 });
  expect(hearing("엠마")).toBe("원음+번역음");
  expect(hearing("노아")).toBe("원음");
  const mute = within(card("엠마")).getByRole("button", {
    name: "음소거",
    hidden: true,
  });
  fireEvent.click(mute);
  expect(hearing("엠마")).toBe("음소거");
  expect(hearing("노아")).toBe("원음");
  expect(mute.textContent).toBe("음소거 해제");
  fireEvent.click(mute);
  expect(hearing("엠마")).toBe("원음+번역음");
});

test.each(["적용", "저장 응답 유실", "미동의", "기본 목소리 선택"])(
  "입장 후 등록한 목소리의 방 적용 · %s",
  async (choice) => {
    const consent = choice !== "미동의";
    vi.stubEnv("DEV", false);
    vi.stubGlobal("crypto", webcrypto);
    const changes: unknown[] = [];
    let entry: unknown;
    let enabled = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        if (url.endsWith("/invites/test-link")) return Response.json(preview);
        if (url.endsWith("/room-sessions/current"))
          return Response.json({ state: "none" });
        if (url.endsWith("/join")) {
          entry = JSON.parse(String(init.body));
          return Response.json({
            room_id: current.roomId,
            participant_id: current.participantId,
            room_token: current.roomToken,
            livekit_token: current.livekitToken,
          });
        }
        if (url.endsWith("/participants/me/voice-sample")) {
          if (init.method === "PUT") {
            changes.push(JSON.parse(String(init.body)));
            if (choice === "적용" && changes.length === 1)
              return new Response(null, { status: 409 });
            enabled = true;
            if (choice === "저장 응답 유실") throw new TypeError("offline");
          }
          return Response.json({
            voice_sample_id: enabled ? "vs_test" : null,
            voice_clone_on: enabled,
            voice_sample_consent: enabled,
            ai_processing_consent: true,
            transcript_consent: false,
            state: enabled ? "ready" : "none",
          });
        }
        const detail = await details().json();
        detail.my_settings.voice_clone_on = enabled;
        detail.my_consents.voice_sample = enabled;
        return Response.json(detail);
      }),
    );
    saveSample("vs_test");
    markReady("vs_test");
    try {
      openRoom("/i/test-link");
      fireEvent.change(await screen.findByLabelText("닉네임"), {
        target: { value: "나" },
      });
      fireEvent.click(
        screen.getByRole("button", { name: /실시간 AI 통역 처리 보기/ }),
      );
      expect(
        screen
          .getByRole("link", { name: /개인정보 안내/ })
          .getAttribute("href"),
      ).toBe("/privacy");
      fireEvent.click(screen.getByRole("button", { name: "확인" }));
      for (const label of [/게스트 이용약관/, /실시간 AI 통역 처리/])
        fireEvent.click(screen.getByRole("checkbox", { name: label }));
      expect(
        screen.queryByRole("checkbox", { name: /음성 샘플 사용/ }),
      ).toBeNull();
      expect(
        screen.getByRole<HTMLInputElement>("checkbox", {
          name: /대화 기록 저장/,
        }).checked,
      ).toBe(false);
      pickLanguage("내 언어", "日本語");
      fireEvent.click(screen.getByRole("button", { name: "임시방 입장" }));
      await screen.findByRole("button", { name: "통화 연결" });
      expect(entry).toMatchObject({
        speak_lang: "ja",
        listen_lang: "ja",
        consents: {
          ai_processing: true,
          voice_sample: false,
          transcript: false,
        },
      });
      if (consent) {
        fireEvent.click(screen.getByRole("button", { name: "설정" }));
        fireEvent.click(
          within(screen.getByRole("dialog", { name: "방 설정" })).getByRole(
            "button",
            { name: "내 목소리" },
          ),
        );
        fireEvent.click(
          screen.getByRole("link", { name: "직접 녹음 및 샘플 관리" }),
        );
      }
      if (choice === "기본 목소리 선택") {
        fireEvent.click(
          await screen.findByRole("button", { name: "기본 목소리로 돌아가기" }),
        );
      }
      if (!consent || choice === "기본 목소리 선택") {
        await screen.findByRole("button", { name: "통화 연결" });
        expect(changes).toEqual([]);
        return;
      }
      const apply = await screen.findByRole("button", {
        name: "목소리 사용에 동의하고 복제 켜기",
      });
      expect(changes).toEqual([]);
      fireEvent.click(apply);
      if (choice === "적용") {
        await screen.findByText(/설정을 바꾸지 못했어요/);
        fireEvent.click(apply);
      }
      await screen.findByRole("button", { name: "통화 연결" });
      await within(
        await screen.findByRole("button", { name: "내 목소리" }),
      ).findByText("내 목소리 사용 중");
      expect(changes).toEqual(
        Array(choice === "적용" ? 2 : 1).fill({
          voice_sample_id: "vs_test",
          voice_clone_on: true,
          grant_voice_consent: true,
        }),
      );
      expect(useSession.getState().current?.participantId).toBe(
        current.participantId,
      );
    } finally {
      cleanup();
      saveSample(null);
    }
  },
);

test("방장이 공개 범위를 바꿀 때 방 토큰만 보내고 중복 요청 없이 기존 초대를 유지한다", async () => {
  useSession.setState({ current });
  const info = await details("012345").json();
  const changed = delayedResponse();
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(info))
    .mockReturnValueOnce(changed.promise);
  vi.stubGlobal("fetch", request);
  openRoom("/rooms/current");
  fireEvent.click(await screen.findByRole("button", { name: "설정" }));
  const button = screen.getByRole("button", { name: "공개로 변경" });
  fireEvent.click(button);
  expect(button.hasAttribute("disabled")).toBe(true);
  fireEvent.click(button);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenLastCalledWith(
    "/api/v1/rooms/" + current.roomId,
    expect.objectContaining({
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + current.roomToken,
      },
      credentials: "omit",
      body: JSON.stringify({ visibility: "public" }),
    }),
  );
  changed.resolve(Response.json({ ...info.room, visibility: "public" }));
  await screen.findByRole("button", { name: "비공개로 변경" });
  const dialog = within(screen.getByRole("dialog", { name: "방 설정" }));
  fireEvent.click(dialog.getByRole("button", { name: "닫기" }));
  fireEvent.click(screen.getByRole("button", { name: "참여자 초대" }));
  expect(screen.getByLabelText("초대 링크")).toBeDefined();
  expect(
    screen.getByRole("button", { name: "상단 초대 코드 복사" }).textContent,
  ).toBe("012345");
  expect(request).toHaveBeenCalledTimes(2);
});

test("방장은 방 위쪽에서 게임을 바로 바꾸고, 다른 참여자는 지금 게임만 본다", async () => {
  useSession.setState({ current });
  const info = await details("012345").json();
  const playing = { ...info.room, game: "pubg", map: "erangel" };
  const changed = delayedResponse();
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ...info, room: playing }))
    .mockResolvedValueOnce(
      Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }),
    )
    .mockResolvedValueOnce(Response.json({ ...info, room: playing }))
    .mockReturnValueOnce(changed.promise);
  vi.stubGlobal("fetch", request);
  openRoom("/rooms/current");
  const trigger = await screen.findByRole("button", {
    name: "배틀그라운드 · 에란겔",
  });
  const panel = document.getElementById(
    trigger.getAttribute("popovertarget")!,
  )!;
  const close = vi.fn();
  panel.hidePopover = close;
  const toggle = (newState: "open" | "closed") =>
    fireEvent(panel, Object.assign(new Event("toggle"), { newState }));
  toggle("open");
  panel.style.display = "grid";
  const menu = within(panel);
  const pressed = () =>
    menu
      .getAllByRole("button", { pressed: true })
      .map((button) => button.textContent);
  expect(pressed()).toEqual(["배틀그라운드", "에란겔"]);

  // 실패하면 이유를 읽을 수 있게 열어 둔다.
  fireEvent.click(menu.getByRole("button", { name: "모든 맵" }));
  await menu.findByRole("alert");
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(close).not.toHaveBeenCalled();

  const valorant = menu.getByRole<HTMLButtonElement>("button", {
    name: "발로란트",
  });
  await waitFor(() => expect(valorant.disabled).toBe(false));
  fireEvent.click(valorant);
  expect(valorant.disabled).toBe(true);
  fireEvent.click(valorant);
  expect(request).toHaveBeenCalledTimes(4);
  const game = { game: "valorant", map: null };
  expect(request).toHaveBeenLastCalledWith(
    "/api/v1/rooms/" + current.roomId,
    expect.objectContaining({ method: "PATCH", body: JSON.stringify(game) }),
  );
  changed.resolve(Response.json({ ...info.room, ...game }));
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  expect(pressed()).toEqual(["발로란트"]);
  expect(trigger.textContent).toBe("발로란트");
  expect(document.activeElement).toBe(trigger);
  // 맵이 없는 게임에는 맵을 묻지 않는다.
  expect(menu.queryByRole("group", { name: "맵" })).toBeNull();

  // 기다리는 동안 메뉴를 닫고 다른 일을 하고 있으면 키보드 위치를 빼앗지 않는다.
  const late = delayedResponse();
  request.mockReturnValueOnce(late.promise);
  fireEvent.click(menu.getByRole("button", { name: "오버워치 2" }));
  toggle("closed");
  const invite = screen.getByRole("button", { name: "참여자 초대" });
  invite.focus();
  const next = { game: "overwatch2", map: null };
  late.resolve(Response.json({ ...info.room, ...next }));
  await waitFor(() => expect(trigger.textContent).toBe("오버워치 2"));
  expect(document.activeElement).toBe(invite);
  expect(close).toHaveBeenCalledTimes(1);

  // 지금 게임을 누르면 요청 없이 닫는다.
  toggle("open");
  fireEvent.click(menu.getByRole("button", { name: "오버워치 2" }));
  expect(close).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenCalledTimes(5);

  act(() =>
    useRoomSession.setState(({ room }) => ({
      room: room && { ...room, hostParticipantId: "p_new" },
    })),
  );
  expect(panel.isConnected).toBe(false);
  expect(screen.getAllByText("오버워치 2").length).toBeGreaterThan(0);
});

test("공개 전환이 거절되면 새 방장을 다시 조회하고 이전 방장의 변경 버튼을 숨긴다", async () => {
  useSession.setState({ current });
  const next = await details().json();
  next.room.host_participant_id = "p_new";
  next.participants.push({
    participant_id: "p_new",
    number: 2,
    nickname: "새 방장",
    speak_lang: "en",
  });
  const request = vi
    .fn()
    .mockResolvedValueOnce(details("012345"))
    .mockResolvedValueOnce(
      Response.json({ code: "FORBIDDEN" }, { status: 403 }),
    )
    .mockResolvedValueOnce(Response.json(next));
  vi.stubGlobal("fetch", request);
  openRoom("/rooms/current");
  fireEvent.click(await screen.findByRole("button", { name: "설정" }));
  fireEvent.click(screen.getByRole("button", { name: "공개로 변경" }));
  await screen.findAllByText("새 방장");
  expect(screen.getByText("공개 범위 · 비공개")).toBeDefined();
  expect(screen.queryByRole("button", { name: /공개로 변경/ })).toBeNull();
  expect(request.mock.calls.map(([, init]) => init.method)).toEqual([
    "GET",
    "PATCH",
    "GET",
  ]);
});

async function manageParticipants() {
  useSession.setState({ current });
  const info = await details("012345").json();
  info.participants.push({
    participant_id: "p_other",
    number: 2,
    nickname: "팀원",
    speak_lang: "ko",
  });
  const request = vi.fn().mockResolvedValueOnce(Response.json(info));
  vi.stubGlobal("fetch", request);
  openRoom("/rooms/current");
  fireEvent.click(await screen.findByRole("button", { name: "참여자 관리" }));
  expect(screen.queryByRole("button", { name: "나 내보내기" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "팀원 내보내기" }));
  return { info, request };
}

test("통화 전에도 방장이 대상을 확인하고 취소하거나 한 번만 내보낸 뒤 새 초대를 확인한다", async () => {
  const { request } = await manageParticipants();
  const dialog = screen.getByRole("dialog", { name: "방에서 내보낼까요?" });
  expect(dialog.textContent).toContain("2번 · 팀원님의 통화가 종료돼요.");
  expect(dialog.textContent).toContain(
    "방이 끝날 때까지 같은 계정으로는 다시 들어올 수 없어요.",
  );
  expect(dialog.textContent).toContain(
    "로그아웃 후에는 기존 초대 링크나 6자리 코드를 사용해 게스트로 다시 들어올 수 있어요.",
  );
  expect(dialog.textContent).toContain(
    "게스트를 내보내면 기존 초대 링크와 이미 발급한 6자리 코드가 모두 바뀌어요.",
  );
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "팀원 내보내기" }));
  const result = delayedResponse();
  request
    .mockReturnValueOnce(result.promise)
    .mockResolvedValueOnce(details("098765"));
  const submit = screen.getByRole("button", { name: "내보내기" });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenLastCalledWith(
    "/api/v1/rooms/r_active/participants/p_other",
    expect.objectContaining({
      method: "DELETE",
      credentials: "omit",
      headers: { Authorization: "Bearer " + current.roomToken },
    }),
  );
  result.resolve(new Response(null, { status: 204 }));
  await screen.findByText("다른 참여자가 없어요.");
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "상단 초대 코드 복사" }).textContent,
    ).toBe("098765"),
  );
  expect(request.mock.calls.map(([, init]) => init.method)).toEqual([
    "GET",
    "DELETE",
    "GET",
  ]);
});

test("내보내기 권한이 사라지면 명단을 다시 읽고 관리와 초대 버튼을 숨긴다", async () => {
  const { info, request } = await manageParticipants();
  info.room.host_participant_id = "p_other";
  request
    .mockResolvedValueOnce(
      Response.json({ code: "FORBIDDEN" }, { status: 403 }),
    )
    .mockResolvedValueOnce(Response.json(info));
  fireEvent.click(screen.getByRole("button", { name: "내보내기" }));
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "참여자 관리" })).toBeNull(),
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(
    screen.queryByRole("button", { name: "상단 초대 코드 복사" }),
  ).toBeNull();
  expect(useSession.getState().current).toBe(current);
});

test("내보내기 응답이 유실되면 재전송 없이 목록과 초대만 다시 읽는다", async () => {
  const { request } = await manageParticipants();
  request
    .mockRejectedValueOnce(new TypeError("network"))
    .mockResolvedValueOnce(details("012789"));
  fireEvent.click(screen.getByRole("button", { name: "내보내기" }));
  await screen.findByText(/내보내기 결과를 확인하지 못했어요/);
  expect(
    screen.getByRole("button", { name: "상단 초대 코드 복사" }).textContent,
  ).toBe("012789");
  expect(request.mock.calls.map(([, init]) => init.method)).toEqual([
    "GET",
    "DELETE",
    "GET",
  ]);
});

test("내보냄 알림이 먼저 오면 기존 초대를 즉시 숨기고 새 초대를 한 번 조회한다", async () => {
  const { request } = await manageParticipants();
  const result = delayedResponse();
  const refreshed = delayedResponse();
  request
    .mockReturnValueOnce(result.promise)
    .mockReturnValueOnce(refreshed.promise);
  fireEvent.click(screen.getByRole("button", { name: "내보내기" }));
  act(() =>
    sendRoomEvent({
      type: "participant.left",
      data: { participant_id: "p_other", count: 1, reason: "removed" },
    }),
  );
  expect(
    screen.queryByRole("button", { name: "상단 초대 코드 복사" }),
  ).toBeNull();
  result.resolve(new Response(null, { status: 204 }));
  refreshed.resolve(details("001234"));
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "상단 초대 코드 복사" }).textContent,
    ).toBe("001234"),
  );
  expect(request).toHaveBeenCalledTimes(3);
});

test("이미 나간 참여자를 내보내면 명단을 다시 확인하고 방장 세션은 유지한다", async () => {
  const { request } = await manageParticipants();
  request
    .mockResolvedValueOnce(
      Response.json({ code: "NOT_FOUND" }, { status: 404 }),
    )
    .mockResolvedValueOnce(details("012345"));
  fireEvent.click(screen.getByRole("button", { name: "내보내기" }));
  await screen.findByText("이미 방을 나간 참여자예요.");
  expect(screen.queryByRole("button", { name: "팀원 내보내기" })).toBeNull();
  expect(useSession.getState().current).toBe(current);
});

test("내보내기 도중 방 토큰이 만료되면 초대 코드 입력으로 안내한다", async () => {
  const { request } = await manageParticipants();
  request.mockResolvedValueOnce(
    Response.json({ code: "ROOM_TOKEN_INVALID" }, { status: 401 }),
  );
  fireEvent.click(screen.getByRole("button", { name: "내보내기" }));
  await screen.findByRole("button", { name: "초대 코드 입력" });
  expect(screen.queryByRole("button", { name: "참여자 관리" })).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});

test("소켓 알림도 내보내기 응답도 유실되면 상세 조회가 실패해도 이전 초대를 노출하지 않는다", async () => {
  const { request } = await manageParticipants();
  request
    .mockRejectedValueOnce(new TypeError("network"))
    .mockResolvedValueOnce(
      Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }),
    );
  fireEvent.click(screen.getByRole("button", { name: "내보내기" }));
  await screen.findByText(/최신 명단을 불러오지 못했어요/);
  expect(
    screen.queryByRole("button", { name: "상단 초대 코드 복사" }),
  ).toBeNull();
  expect(screen.queryByRole("button", { name: "초대" })).toBeNull();
  expect(request).toHaveBeenCalledTimes(3);
});

test("음성방 토큰이 만료되면 초대 코드 없이 원래 음성 채널로 돌아간다", async () => {
  const voice = {
    ...current,
    voiceOrigin: { serverId: "s_a", channelId: "c_b" },
  };
  useSession.setState({ current: voice });
  vi.stubGlobal("fetch", async () =>
    Response.json({ code: "ROOM_TOKEN_INVALID" }, { status: 401 }),
  );
  openRoom("/rooms/current");
  await screen.findByRole("heading", {
    name: "음성 채널?server_id=s_a&channel_id=c_b",
  });
  expect(useSession.getState().current).toBeNull();
  expect(screen.queryByText("초대 코드 입력")).toBeNull();
});
