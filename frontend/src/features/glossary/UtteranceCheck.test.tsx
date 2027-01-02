import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import reported from "../../../../contracts/websocket/utterance.reported.json";
import type { RoomSession } from "../room/roomApi";
import { utteranceCheckSchema, type RoomSettings } from "../room/roomSchemas";
import { useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import { UtteranceCheckButton } from "./UtteranceCheckButton";
import { UtteranceCheckCard } from "./UtteranceCheckCard";

const initial = useRoomSession.getState();
// 예시의 시각은 이미 지났다.
const check = {
  ...utteranceCheckSchema.parse(reported.data),
  expiresAt: Date.now() + 30 * 60_000,
};
const room = "/api/v1/rooms/r_7";
const playing = (game: string) => ({ game }) as typeof initial.room;
let replies: Record<string, () => Response>;
const server = vi.fn(async (url: string, init: RequestInit) => {
  void init;
  return replies[url.slice(room.length)]();
});
const sent = () =>
  server.mock.calls.map(([url, init]) => [
    url.slice(room.length),
    init.body && (JSON.parse(String(init.body)) as unknown),
  ]);
const refused = (code: string, status: number) => () =>
  Response.json({ code, message: "" }, { status });
const openGlossary = vi.fn();

beforeEach(() => {
  server.mockClear();
  openGlossary.mockClear();
  vi.stubGlobal("fetch", server);
  useSession.setState({
    current: {
      roomId: "r_7",
      participantId: "p_1",
      roomToken: "token",
    } as RoomSession,
  });
  useRoomSession.setState({
    ...initial,
    mySettings: { listenLang: "zh" } as RoomSettings,
    room: playing("pubg"),
  });
});
afterEach(() => {
  cleanup();
  useSession.setState({ current: null });
  useRoomSession.setState(initial, true);
  vi.unstubAllGlobals();
});

function show() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UtteranceCheckButton utteranceId="u_9" openGlossary={openGlossary} />
      <UtteranceCheckCard />
    </QueryClientProvider>,
  );
}
const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => fireEvent.click(button(name));

test("언어를 보내지 않고 확인을 요청하고, 실패하면 다시 누를 수 있다", async () => {
  replies = { "/utterances/u_9/reports": refused("AI_FAILED", 502) };
  show();

  press("이상해요");
  expect((await screen.findByRole("alert")).textContent).toBe(
    "요청하지 못했어요. 다시 눌러 주세요.",
  );
  replies["/utterances/u_9/reports"] = () =>
    new Response(null, { status: 204 });
  press("이상해요");

  await screen.findByText("확인을 요청했어요");
  expect(sent()).toEqual([
    ["/utterances/u_9/reports", undefined],
    ["/utterances/u_9/reports", undefined],
  ]);
});

test("지난 말이면 용어집에서 직접 고치게 한다", async () => {
  replies = { "/utterances/u_9/reports": refused("UTTERANCE_EXPIRED", 410) };
  show();

  press("이상해요");
  await screen.findByText(/지난 말이라 확인할 수 없어요/);
  press("용어집 열기");

  expect(openGlossary).toHaveBeenCalledOnce();
});

test("뜻을 고르면 청자가 들은 언어의 번역을 만들어 저장한다", async () => {
  replies = {
    "/glossary/preview": () =>
      Response.json({
        translations: { zh: "残血" },
        old_translations: { en: "low HP" },
        old_meaning: null,
      }),
    "/glossary": () =>
      Response.json({
        term_id: "t_1",
        source_text: "개피",
        source_lang: "ko",
        meaning: "체력이 거의 없음",
        translations: { zh: "残血" },
        alias_of: null,
        all_games: false,
        created_by: "p_1",
      }),
  };
  useRoomSession.setState({ utteranceChecks: [check] });
  show();
  expect(screen.getByText("쟤는 개의 피야")).toBeTruthy();

  press("뜻 고치기");
  press("이 뜻으로 바꾸기");

  await screen.findByText("残血");
  const term = {
    source_text: "개피",
    source_lang: "ko",
    meaning: "체력이 거의 없음",
  };
  expect(sent()).toEqual([
    ["/glossary/preview", { ...term, target_lang: "zh" }],
    [
      "/glossary",
      {
        ...term,
        translations: { zh: "残血" },
        old_translations: { en: "low HP" },
        game: "pubg",
      },
    ],
  ]);
  press("확인");
  expect(useRoomSession.getState().utteranceChecks).toEqual([]);
  expect(screen.queryByText("통역 확인 요청이 왔어요")).toBeNull();
});

test("고치는 사이 방의 게임이 바뀌면 한 번 알린 뒤에 지금 게임의 용어로 저장한다", async () => {
  replies = {
    "/glossary/preview": () =>
      Response.json({
        translations: { zh: "残血" },
        old_translations: {},
        old_meaning: null,
      }),
    "/glossary": refused("ROOM_GAME_CHANGED", 409),
  };
  useRoomSession.setState({ utteranceChecks: [check] });
  show();
  press("뜻 고치기");
  act(() => useRoomSession.setState({ room: playing("valorant") }));
  press("이 뜻으로 바꾸기");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "방의 게임이 바뀌어 저장하지 않았어요.",
  );
  press("이 뜻으로 바꾸기");
  await vi.waitFor(() => expect(sent()).toHaveLength(4));
  expect([sent()[1][1], sent()[3][1]]).toEqual([
    expect.objectContaining({ game: "pubg" }),
    expect.objectContaining({ game: "valorant" }),
  ]);
});

test("다른 이유로 실패한 사이 게임이 바뀌었으면 다시 눌러도 알리기 전에는 새 게임에 저장하지 않는다", async () => {
  replies = { "/glossary/preview": refused("AI_FAILED", 502) };
  useRoomSession.setState({ utteranceChecks: [check] });
  show();
  press("뜻 고치기");
  act(() => useRoomSession.setState({ room: playing("valorant") }));
  press("이 뜻으로 바꾸기");
  await screen.findByRole("alert");

  replies = {
    "/glossary/preview": () =>
      Response.json({
        translations: { zh: "残血" },
        old_translations: {},
        old_meaning: null,
      }),
    "/glossary": refused("INTERNAL_ERROR", 500),
  };
  press("이 뜻으로 바꾸기");
  await vi.waitFor(() => expect(sent()).toHaveLength(3));
  await vi.waitFor(() =>
    expect(button("이 뜻으로 바꾸기")).toHaveProperty("disabled", false),
  );
  press("이 뜻으로 바꾸기");
  await vi.waitFor(() => expect(sent()).toHaveLength(5));
  expect([sent()[2][1], sent()[4][1]]).toEqual([
    expect.objectContaining({ game: "pubg" }),
    expect.objectContaining({ game: "pubg" }),
  ]);
});

test("후보에 없는 말과 뜻은 직접 적고, 빈칸이면 보내지 않는다", async () => {
  replies = { "/glossary/preview": refused("AI_LIMIT_REACHED", 429) };
  useRoomSession.setState({ utteranceChecks: [check] });
  show();

  press("뜻 고치기");
  fireEvent.click(screen.getByRole("radio", { name: "다른 말" }));
  // 다른 말을 고르면 앞 말의 뜻 후보는 맞지 않는다.
  expect(screen.queryByRole("radio", { name: "체력이 거의 없음" })).toBeNull();
  fireEvent.change(screen.getByLabelText("다르게 전달된 말 직접 쓰기"), {
    target: { value: " 쟤 " },
  });
  expect(button("이 뜻으로 바꾸기")).toHaveProperty("disabled", true);
  fireEvent.change(screen.getByLabelText("내가 말한 뜻 직접 쓰기"), {
    target: { value: "저 적" },
  });
  press("이 뜻으로 바꾸기");

  expect((await screen.findByRole("alert")).textContent).toMatch(
    /오늘 쓸 수 있는 AI 횟수를 다 썼어요/,
  );
  expect(sent()[0][1]).toMatchObject({ source_text: "쟤", meaning: "저 적" });
  // 고치지 않고 닫으면 알림이 남는다.
  press("취소");
  expect(screen.getByText("통역 확인 요청이 왔어요")).toBeTruthy();
});

test("은어가 없어 후보가 비어 있으면 바로 직접 적는다", () => {
  useRoomSession.setState({ utteranceChecks: [{ ...check, terms: [] }] });
  show();

  press("뜻 고치기");
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.getByLabelText("다르게 전달된 말 직접 쓰기")).toBeTruthy();
  expect(screen.getByLabelText("내가 말한 뜻 직접 쓰기")).toBeTruthy();
  expect(button("이 뜻으로 바꾸기")).toHaveProperty("disabled", true);
});

test("보관 시간이 지난 말은 고치던 중이어도 지우고, 남은 말은 둔다", () => {
  vi.useFakeTimers();
  try {
    const now = Date.now();
    useRoomSession.setState({
      utteranceChecks: [
        { ...check, expiresAt: now + 60_000 },
        {
          ...check,
          id: "u_10:zh",
          sourceText: "눕혔어",
          expiresAt: now + 120_000,
        },
      ],
    });
    show();
    press("뜻 고치기");

    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(check.sourceText)).toBeNull();
    expect(screen.getByText("눕혔어")).toBeTruthy();

    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.queryByText("통역 확인 요청이 왔어요")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test("여러 건이면 하나씩 보여 준다", () => {
  const next = { ...check, id: "u_10:zh", sourceText: "눕혔어" };
  useRoomSession.setState({ utteranceChecks: [check, next] });
  show();
  expect(screen.getByText("외 1건")).toBeTruthy();

  act(() => press("맞게 전달됐어요"));

  expect(screen.getByText("눕혔어")).toBeTruthy();
  expect(screen.queryByText("외 1건")).toBeNull();
});
