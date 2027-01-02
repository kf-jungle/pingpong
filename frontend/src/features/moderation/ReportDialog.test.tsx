import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import me from "../../../../contracts/account/me.response.json";
import author from "../../../../contracts/report/author.request.json";
import authorMulti from "../../../../contracts/report/author-multi.request.json";
import messageMulti from "../../../../contracts/report/message-multi.request.json";
import serverMulti from "../../../../contracts/report/server-multi.request.json";
import voiceMulti from "../../../../contracts/report/voice-multi.request.json";
import receipt from "../../../../contracts/report/create.response.json";
import message from "../../../../contracts/report/message.request.json";
import server from "../../../../contracts/report/server.request.json";
import user from "../../../../contracts/report/user.request.json";
import voice from "../../../../contracts/report/voice-participant.request.json";
import detail from "../../../../contracts/room/detail.response.json";
import {
  currentMember,
  setGuest,
  setMember,
  useAccount,
} from "../account/account";
import { fetchMe } from "../account/accountApi";
import { ParticipantItem, VoiceReportProvider } from "../room/ParticipantItem";
import { roomDetailSchema } from "../room/roomSchemas";
import { useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import { ReportDialog, type ReportTarget } from "./ReportDialog";
import { ReportScreen } from "./ReportScreen";

const post = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
const success = () => Response.json(receipt, { status: 201 });
const close = vi.fn();
const current = {
  roomId: "room_1",
  participantId: "p_1",
  roomToken: "<room_token>",
  livekitToken: "<livekit_token>",
};
const chat = {
  kind: "MESSAGE",
  label: "테스트 작성자",
  id: "m_1",
  channelId: "c_1",
  authorId: "u_2",
  direct: false,
  preview: "미리보기 전용",
} as const;
const peer = {
  kind: "VOICE",
  participantId: "p_2",
  label: "팀원",
  roomId: current.roomId,
  serverVoice: false,
} as const;

let sessionUser: string;
beforeEach(async () => {
  sessionUser = me.user_id;
  post.mockReset().mockImplementation(async () => success());
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) =>
    url === "/api/v1/me"
      ? Response.json({ ...me, user_id: sessionUser })
      : post(url, init),
  );
  setMember(await fetchMe());
});

afterEach(() => {
  cleanup();
  close.mockClear();
  setGuest();
  useRoomSession.setState(useRoomSession.getInitialState(), true);
  useSession.setState({ current: null });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function show(target: ReportTarget = chat) {
  return render(
    <MemoryRouter>
      <Routes>
        <Route
          path="/"
          element={<ReportDialog target={target} close={close} />}
        />
        <Route path="/screens/login" element={<p>로그인 화면</p>} />
      </Routes>
    </MemoryRouter>,
  );
}
const button = (name: string) => screen.getByRole("button", { name });
const select = (name: string) =>
  fireEvent.click(screen.getByRole("checkbox", { name }));
const describe = (value: string) =>
  fireEvent.change(screen.getByRole("textbox"), { target: { value } });
const submit = () => fireEvent.click(button("신고하기"));
const sent = () => JSON.parse(String(post.mock.calls[0][1].body)) as unknown;

test.each([
  [chat, "도배 및 광고", message],
  [{ kind: "SERVER", id: "s_1", label: "서버" }, "불법 행위", server],
  [
    { kind: "USER", id: "u_2", label: "계정" },
    "괴롭힘 및 따돌림",
    { ...user, context_type: "PROFILE" },
  ],
  [peer, "욕설 및 비방", voice],
  [
    { ...peer, serverVoice: true },
    "욕설 및 비방",
    { ...voice, context_type: "SERVER_VOICE" },
  ],
] as const)(
  "%s 신고는 계약에 있는 필드만 보내고 201을 확인한다",
  async (target, reason, expected) => {
    show(target);
    select(reason);
    if (target.kind === "VOICE") describe(voice.description);
    submit();
    await screen.findByText("신고가 접수됐어요.");
    expect(post).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/reports",
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    expect(sent()).toEqual(expected);
    fireEvent.click(button("확인"));
    expect(close).toHaveBeenCalledOnce();
  },
);

test.each([false, true])(
  "작성자로 바꾸면 사유와 설명을 비우고 계정만 신고한다 (DM %s)",
  async (direct) => {
    show({ ...chat, direct });
    select("도배 및 광고");
    select("욕설 및 비방");
    describe("입력했던 설명");
    fireEvent.click(button("작성자"));
    expect(screen.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0,
    );
    expect((button("신고하기") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("");
    select("괴롭힘 및 따돌림");
    submit();
    await screen.findByText("신고가 접수됐어요.");
    expect(sent()).toEqual(direct ? { ...author, context_type: "DM" } : author);
  },
);

test("기타 사유는 공백과 501자를 거절하고 이모지 500자는 그대로 보낸다", async () => {
  show();
  select("기타");
  for (const value of ["", " \u0085", "🐧".repeat(501), "\0"]) {
    describe(value);
    expect((button("신고하기") as HTMLButtonElement).disabled).toBe(true);
  }
  describe("🐧".repeat(500));
  submit();
  await screen.findByText("신고가 접수됐어요.");
  expect(sent()).toEqual({
    ...message,
    reason_code: "OTHER",
    description: "🐧".repeat(500),
  });
});

test.each([
  [403, "ACCESS_DENIED", "권한"],
  [404, "NOT_FOUND", "삭제"],
  [409, "REPORT_DUPLICATE", "이미 신고한 메시지"],
  [422, "INVALID_REQUEST", "상세 설명"],
  [429, "TOO_MANY_REQUESTS", "횟수 한도"],
] as const)(
  "서버의 %i 응답이면 해당 안내만 표시하고 접수로 보지 않는다",
  async (status, code, hint) => {
    post.mockResolvedValueOnce(Response.json({ code }, { status }));
    show();
    select("도배 및 광고");
    submit();
    expect((await screen.findByRole("alert")).textContent).toContain(hint);
    expect(screen.queryByText("신고가 접수됐어요.")).toBeNull();
  },
);

test.each([200, 201, 204, 0])(
  "비정상 응답 또는 연결 장애(%i) 후 설명을 유지해 다시 보낸다",
  async (status) => {
    if (!status) post.mockRejectedValueOnce(new TypeError("offline"));
    else
      post.mockResolvedValueOnce(
        status === 204
          ? new Response(null, { status })
          : Response.json(status === 201 ? {} : receipt, { status }),
      );
    show();
    select("기타");
    describe("설명");
    submit();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "접수 여부",
    );
    submit();
    await screen.findByText("신고가 접수됐어요.");
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1][1].body).toEqual(post.mock.calls[0][1].body);
  },
);

test.each([true, false])(
  "401에서 통화 중에는 방을 유지하고 밖에서는 로그인으로 보낸다 (%s)",
  async (inside) => {
    if (inside) useSession.setState({ current });
    post.mockResolvedValueOnce(
      Response.json({ code: "LOGIN_REQUIRED" }, { status: 401 }),
    );
    show();
    select("도배 및 광고");
    submit();
    if (inside) {
      await screen.findByText(/방에서 나간 뒤/);
      expect(useSession.getState().current).toBe(current);
      expect(useAccount.getState().status).toBe("member");
    } else {
      await screen.findByText("로그인 화면");
      expect(useAccount.getState()).toEqual({ status: "guest", expired: true });
    }
  },
);

test.each(["확인", "닫기"])(
  "다른 탭에서 회원이 바뀌면 제출 전 중단하고 %s 후 동기화한다",
  async (dismiss) => {
    show();
    sessionUser = "u_4";
    select("도배 및 광고");
    submit();
    await screen.findByText(/계정이 변경/);
    expect(currentMember()?.userId).toBe(me.user_id);
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(button(dismiss));
    expect(close).toHaveBeenCalledOnce();
    await waitFor(() => expect(currentMember()?.userId).toBe("u_4"));
    expect(post).not.toHaveBeenCalled();
  },
);

test.each(["확인", "닫기"])(
  "회원 조회 직후 계정이 변경되면 통화를 유지하고 %s 후 동기화한다",
  async (dismiss) => {
    sessionUser = "u_3";
    setMember(await fetchMe());
    openVoice();
    select("욕설 및 비방");
    describe("신고자 변경 시험");
    post.mockImplementationOnce(async () => {
      // 사전 회원 조회까지 일치했지만 서버가 신고를 받을 때는 다른 계정이다.
      sessionUser = "u_4";
      return Response.json({ code: "FORBIDDEN" }, { status: 403 });
    });
    submit();
    await screen.findByText(/계정이 변경/);
    expect(sent()).toEqual(
      expect.objectContaining({ expected_user_id: "u_3" }),
    );
    expect(post).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "신고하기" })).toBeNull();
    expect(screen.queryByText("신고가 접수됐어요.")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(useSession.getState().current).toBe(current);
    expect(currentMember()?.userId).toBe("u_3");
    fireEvent.click(button(dismiss));
    await waitFor(() => expect(currentMember()?.userId).toBe("u_4"));
    expect(post).toHaveBeenCalledOnce();
  },
);

test.each(["닫기", "계정 변경"])(
  "두 번 눌러도 한 번만 전송하고 %s 후 늦은 성공을 무시한다",
  async (action) => {
    let resolve!: (response: Response) => void;
    post.mockImplementationOnce(
      () =>
        new Promise<Response>((done) => {
          resolve = done;
        }),
    );
    show();
    select("도배 및 광고");
    const send = button("신고하기");
    fireEvent.click(send);
    fireEvent.click(send);
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    if (action === "닫기") fireEvent.click(button("닫기"));
    else {
      sessionUser = "u_4";
      const member = await fetchMe();
      act(() => setMember(member));
    }
    expect(post.mock.calls[0][1].signal?.aborted).toBe(true);
    await act(async () => resolve(success()));
    expect(screen.queryByText("신고가 접수됐어요.")).toBeNull();
  },
);

test("본인 계정과 직접 작성한 메시지는 신고 창을 열지 않는다", () => {
  show({ kind: "USER", label: "본인", id: me.user_id });
  show({ ...chat, authorId: me.user_id });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test("방의 게스트는 신고를 보낼 수 없고 통화를 유지한다", () => {
  setGuest();
  useSession.setState({ current });
  show(peer);
  expect(screen.getByRole("alert").textContent).toContain("방에서 나간 뒤");
  expect(screen.queryByRole("link")).toBeNull();
  expect(useSession.getState().current).toBe(current);
  expect(post).not.toHaveBeenCalled();
});

function roster(visible: boolean) {
  return (
    <MemoryRouter>
      <VoiceReportProvider>
        {visible && (
          <ul>
            <ParticipantItem id="p_2" nickname="팀원" enabled talking={false}>
              팀원
            </ParticipantItem>
          </ul>
        )}
      </VoiceReportProvider>
    </MemoryRouter>
  );
}

function openVoice() {
  const room = roomDetailSchema.parse(detail);
  useSession.setState({ current });
  useRoomSession.setState({
    roomId: current.roomId,
    myParticipantId: current.participantId,
    room: room.room,
    participants: { p_2: room.participants[1] },
    participantVolumes: { p_2: 65 },
  });
  const view = render(roster(true));
  // jsdom에는 팝오버 표시 API가 없어 메뉴의 표시·숨김만 흉내 낸다.
  const trigger = button("팀원 음량 설정");
  const panel = document.getElementById(
    trigger.getAttribute("aria-controls")!,
  )!;
  panel.showPopover = () => panel.removeAttribute("popover");
  panel.hidePopover = () => panel.setAttribute("popover", "auto");
  fireEvent.click(trigger);
  fireEvent.click(button("팀원 음성 발언 신고"));
  return view;
}

test("참여자 메뉴에서 신고 후 게스트·동석 오류가 나도 통화와 음량을 유지한다", async () => {
  post.mockResolvedValueOnce(
    Response.json({ code: "NOT_FOUND" }, { status: 404 }),
  );
  openVoice();
  select("욕설 및 비방");
  submit();
  expect((await screen.findByRole("alert")).textContent).toContain("게스트");
  expect(sent()).toEqual(
    expect.objectContaining({
      target_participant_id: "p_2",
      context_room_id: "room_1",
    }),
  );
  expect(useSession.getState().current).toBe(current);
  expect(useRoomSession.getState().participantVolumes.p_2).toBe(65);
  act(() => useRoomSession.setState({ participants: {} }));
  expect(screen.getByRole("dialog", { name: "음성 채팅 신고" })).toBeDefined();
  expect(screen.getByRole("alert").textContent).toContain("게스트");
});

test("상대가 나가고 명단이 다시 연결되는 동안 입력과 전송 중인 신고 결과를 유지한다", async () => {
  let respond!: (reply: Response) => void;
  post.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        respond = resolve;
      }),
  );
  const view = openVoice();
  select("욕설 및 비방");
  describe(voice.description);
  act(() => useRoomSession.setState({ participants: {} }));
  view.rerender(roster(false));
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(
    voice.description,
  );
  expect(
    (screen.getByRole("checkbox", { name: "욕설 및 비방" }) as HTMLInputElement)
      .checked,
  ).toBe(true);
  submit();
  await waitFor(() => expect(post).toHaveBeenCalledOnce());
  view.rerender(roster(true));
  act(() => useSession.setState({ current: { ...current } }));
  view.rerender(roster(false));
  expect(post.mock.calls[0][1].signal?.aborted).toBe(false);
  expect(sent()).toEqual(voice);
  await act(async () => respond(success()));
  await screen.findByText("신고가 접수됐어요.");
  view.rerender(roster(true));
  expect(screen.getByText("신고가 접수됐어요.")).toBeDefined();
  fireEvent.click(button("확인"));
  expect(screen.queryByRole("dialog", { name: "음성 채팅 신고" })).toBeNull();
});

test.each(["회원", "방", "내 참여자", "퇴장", "세션 종료"])(
  "%s 변경은 열린 음성 신고를 종료하고 늦은 응답을 무시한다",
  async (change) => {
    let respond!: (reply: Response) => void;
    post.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          respond = resolve;
        }),
    );
    openVoice();
    select("욕설 및 비방");
    submit();
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    if (change === "회원") {
      sessionUser = "u_4";
      const next = await fetchMe();
      act(() => setMember(next));
    } else if (change === "퇴장") {
      act(() => useRoomSession.setState({ left: true }));
    } else {
      const next =
        change === "방"
          ? { ...current, roomId: "room_2" }
          : change === "내 참여자"
            ? { ...current, participantId: "p_3" }
            : null;
      act(() => useSession.setState({ current: next }));
    }
    expect(screen.queryByRole("dialog", { name: "음성 채팅 신고" })).toBeNull();
    expect(post.mock.calls[0][1].signal?.aborted).toBe(true);
    await act(async () => respond(success()));
    expect(screen.queryByText("신고가 접수됐어요.")).toBeNull();
  },
);

test("개발용 신고 시안은 사유를 골라도 신고 API를 호출하지 않는다", () => {
  render(
    <MemoryRouter>
      <ReportScreen />
    </MemoryRouter>,
  );
  select("도배 및 광고");
  const send = button("신고하기") as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.click(send);
  expect(post).not.toHaveBeenCalled();
});

test("메시지 사유는 모두 해제하면 제출할 수 없고 다시 선택하면 계약 순서로 한 번만 보낸다", async () => {
  show();
  select("도배 및 광고");
  select("도배 및 광고");
  expect(button("신고하기").hasAttribute("disabled")).toBe(true);
  select("도배 및 광고");
  select("욕설 및 비방");
  submit();
  await screen.findByText("신고가 접수됐어요.");
  expect(post).toHaveBeenCalledOnce();
  expect(sent()).toEqual(messageMulti);
});

test("서버 복수 사유에 기타가 있으면 공백 설명은 거부하고 해제하면 설명 없이 제출할 수 있다", async () => {
  show({ kind: "SERVER", id: "s_1", label: "서버" });
  select("불법 행위");
  select("기타");
  describe("  ");
  expect(button("신고하기").hasAttribute("disabled")).toBe(true);
  select("기타");
  expect(button("신고하기").hasAttribute("disabled")).toBe(false);
  select("기타");
  describe(serverMulti.description);
  submit();
  await screen.findByText("신고가 접수됐어요.");
  expect(sent()).toEqual(serverMulti);
});

test("작성자 사유가 일부 겹치면 선택을 보존하고 중복 항목만 빼서 단일 계약으로 재시도한다", async () => {
  post.mockResolvedValueOnce(
    Response.json({ code: "REPORT_DUPLICATE" }, { status: 409 }),
  );
  show();
  fireEvent.click(button("작성자"));
  select("욕설 및 비방");
  select("괴롭힘 및 따돌림");
  submit();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "겹치는 사유",
  );
  expect(sent()).toEqual(authorMulti);
  expect(screen.getAllByRole("checkbox", { checked: true })).toHaveLength(2);
  select("욕설 및 비방");
  submit();
  await screen.findByText("신고가 접수됐어요.");
  expect(post).toHaveBeenCalledTimes(2);
  expect(JSON.parse(String(post.mock.calls[1][1].body))).toEqual(author);
});

test("음성 복수 사유는 참여자와 방 정보만 포함하고 녹음과 자막은 보내지 않는다", async () => {
  show(peer);
  select("협박 및 위협");
  select("욕설 및 비방");
  describe(voiceMulti.description);
  submit();
  await screen.findByText("신고가 접수됐어요.");
  expect(sent()).toEqual(voiceMulti);
});
