import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import me from "../../../../contracts/account/me.response.json";
import reports from "../../../../contracts/report/list.response.json";
import { setGuest, setMember, useAccount } from "../account/account";
import { fetchMe } from "../account/accountApi";
import { ServerReports } from "./ServerReports";

const load = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
const path = "/api/v1/servers/s_1/reports";
const denied = () => Response.json({ code: "FORBIDDEN" }, { status: 403 });
beforeEach(async () => {
  load.mockReset();
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url === "/api/v1/me" ? Response.json(me) : load(url, init),
  );
  setMember(await fetchMe());
});
afterEach(() => {
  cleanup();
  setGuest();
  vi.unstubAllGlobals();
});

function show() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<ServerReports serverId="s_1" />} />
          <Route path="/screens/login" element={<p>로그인 화면</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test("권한 거부 시 목록을 표시하지 않고 재시도하면 복수 사유를 모두 표시한다", async () => {
  load
    .mockResolvedValueOnce(denied())
    .mockResolvedValueOnce(Response.json(reports));
  show();
  expect((await screen.findByRole("alert")).textContent).toContain("권한");
  expect(screen.queryByRole("list")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  await screen.findByText("욕설 및 비방 · 괴롭힘 및 따돌림");
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(load).toHaveBeenCalledTimes(2);
});

test.each(["reporter_id", "target_user_id", "message_snapshot", "description"])(
  "응답에 비공개 필드 %s가 있으면 목록 전체를 거부한다",
  async (field) => {
    load.mockResolvedValueOnce(
      Response.json({
        ...reports,
        items: [
          { ...reports.items[0], [field]: "표시 금지" },
          reports.items[1],
        ],
      }),
    );
    show();
    await screen.findByRole("alert");
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText(/표시 금지/)).toBeNull();
  },
);

test("다음 페이지의 마지막 신고 번호를 이용하고 계정 교체 시 목록과 커서를 초기화한다", async () => {
  const next = { ...reports.items[1], report_id: "rpt_0" };
  load
    .mockResolvedValueOnce(Response.json({ ...reports, next_before: "rpt_1" }))
    .mockResolvedValueOnce(Response.json({ ...reports, items: [next] }))
    .mockResolvedValueOnce(denied());
  show();
  fireEvent.click(await screen.findByRole("button", { name: "다음 페이지" }));
  await screen.findByText(/rpt_0/);
  expect(screen.queryByText(/rpt_1/)).toBeNull();
  const member = await fetchMe();
  act(() => setMember({ ...member, userId: "u_3" }));
  expect(screen.queryByText(/rpt_0/)).toBeNull();
  expect((await screen.findByRole("alert")).textContent).toContain("권한");
  expect(load.mock.calls.map(([url]) => url)).toEqual([
    path,
    path + "?before=rpt_1",
    path,
  ]);
});

test("새로고침 중 기존 신고를 숨기고 401 세션 만료가 확인되면 로그인 화면으로 이동한다", async () => {
  let reply!: (response: Response) => void;
  load.mockResolvedValueOnce(Response.json(reports)).mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        reply = resolve;
      }),
  );
  show();
  await screen.findByText(/rpt_2/);
  fireEvent.click(screen.getByRole("button", { name: "새로고침" }));
  await screen.findByText(/신고 목록을 불러오는 중/);
  expect(screen.queryByRole("list")).toBeNull();
  await act(async () =>
    reply(Response.json({ code: "LOGIN_REQUIRED" }, { status: 401 })),
  );
  await screen.findByText("로그인 화면");
  expect(screen.queryByText(/rpt_/)).toBeNull();
  expect(useAccount.getState()).toEqual({ status: "guest", expired: true });
  expect(load).toHaveBeenCalledTimes(2);
});

test("다음 페이지 커서가 만료되어 422가 오면 처음으로 돌아가 최신 신고를 다시 불러온다", async () => {
  const latest = { ...reports.items[0], report_id: "rpt_3" };
  load
    .mockResolvedValueOnce(Response.json({ ...reports, next_before: "rpt_1" }))
    .mockResolvedValueOnce(
      Response.json({ code: "INVALID_REQUEST" }, { status: 422 }),
    )
    .mockResolvedValueOnce(Response.json({ ...reports, items: [latest] }));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "다음 페이지" }));
  expect((await screen.findByRole("alert")).textContent).toContain("처음부터");
  expect(screen.queryByRole("list")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "처음으로" }));
  await screen.findByText(/rpt_3/);
  expect(screen.queryByText(/rpt_[12]/)).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(load.mock.calls.map(([url]) => url)).toEqual([
    path,
    path + "?before=rpt_1",
    path,
  ]);
});
