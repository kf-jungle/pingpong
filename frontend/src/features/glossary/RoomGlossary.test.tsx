import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { RoomGlossary } from "./RoomGlossary";

const path = "/api/v1/rooms/r_7/glossary";
const term = (en: string) => ({
  term_id: "t_1",
  source_text: "확킬",
  source_lang: "ko",
  meaning: null,
  translations: { en },
  created_by: "p_1",
});
// 서버가 들고 있는 목록과, 저장 요청에 돌려줄 응답
let items: ReturnType<typeof term>[];
let onSave: () => Promise<Response>;
const server = vi.fn((_path: string, init: RequestInit) =>
  init.method === "POST" ? onSave() : Promise.resolve(Response.json({ items })),
);
const saves = () =>
  server.mock.calls
    .filter(([, init]) => init.method === "POST")
    .map(([, init]) => JSON.parse(String(init.body)) as unknown);

beforeEach(() => {
  items = [];
  server.mockClear();
  vi.stubGlobal("fetch", server);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RoomGlossary session={{ roomId: "r_7", roomToken: "token" }} />
    </QueryClientProvider>,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
async function write(word: string, translation: string) {
  await screen.findByText("아직 고친 용어가 없어요.");
  fireEvent.change(field("한국어 용어"), { target: { value: word } });
  fireEvent.change(field("영어 번역"), { target: { value: translation } });
}
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "저장" }));

test("저장이 끝난 뒤에만 성공을 알리고 목록을 새로 읽는다", async () => {
  let finish: (response: Response) => void = () => {};
  onSave = () => new Promise((resolve) => (finish = resolve));
  await write(" 확킬 ", "finish him");
  submit();

  const waiting = await screen.findByRole("button", { name: "저장 중" });
  expect(waiting).toHaveProperty("disabled", true);
  fireEvent.submit(waiting.closest("form")!);
  expect(screen.queryByRole("status")).toBeNull();

  items = [term("finish him")];
  finish(Response.json(term("finish him"), { status: 201 }));
  expect((await screen.findByRole("status")).textContent).toContain(
    "저장했어요",
  );
  await screen.findByText("finish him");
  // 기본 용어의 지금 번역은 모르므로 비교할 값을 보내지 않는다.
  expect(saves()).toEqual([
    {
      source_text: "확킬",
      source_lang: "ko",
      translations: { en: "finish him" },
    },
  ]);
  const [url, init] = server.mock.calls[0];
  expect(url).toBe(path);
  expect(new Headers(init.headers).get("Authorization")).toBe("Bearer token");
});

test("서버가 저장을 취소하면 실패를 알리고 입력을 남긴다", async () => {
  onSave = () =>
    Promise.resolve(Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }));
  await write("확킬", "finish him");
  submit();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "번역은 바뀌지 않았어요",
  );
  expect(field("영어 번역").value).toBe("finish him");
  expect(screen.queryByRole("status")).toBeNull();
});

test("응답을 받지 못하면 저장되지 않았다고 단정하지 않는다", async () => {
  onSave = () => Promise.reject(new TypeError("Failed to fetch"));
  await write("확킬", "finish him");
  submit();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "저장됐는지 확인하지 못했어요",
  );
});

test("다른 사람이 먼저 고쳤으면 지금 번역을 보여 주고, 다시 저장할 때 그 값과 비교한다", async () => {
  onSave = () =>
    Promise.resolve(Response.json(term("confirm"), { status: 201 }));
  await write("확킬", "confirm");
  items = [term("confirm")];
  submit();
  fireEvent.click(await screen.findByRole("button", { name: "확킬 고치기" }));
  fireEvent.change(field("영어 번역"), { target: { value: "finish him" } });

  items = [term("secure the kill")];
  onSave = () =>
    Promise.resolve(Response.json({ code: "TERM_CONFLICT" }, { status: 409 }));
  submit();
  await screen.findByText("지금 번역: secure the kill");
  expect(screen.getByRole("alert").textContent).toContain(
    "다른 사람이 먼저 고쳤어요",
  );
  expect(field("영어 번역").value).toBe("finish him");

  onSave = () => Promise.resolve(Response.json(term("finish him")));
  submit();
  await waitFor(() => expect(saves()).toHaveLength(3));
  expect(saves().slice(1)).toMatchObject([
    { old_translations: { en: "confirm" } },
    { old_translations: { en: "secure the kill" } },
  ]);
});

test("목록을 읽지 못했다가 다시 불러온 뒤에도, 저장한 용어가 목록에 나온다", async () => {
  await screen.findByText("아직 고친 용어가 없어요.");
  cleanup();
  server.mockImplementationOnce(() =>
    Promise.resolve(Response.json({ code: "INTERNAL_ERROR" }, { status: 500 })),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RoomGlossary session={{ roomId: "r_7", roomToken: "token" }} />
    </QueryClientProvider>,
  );
  const retry = await screen.findByRole("button", { name: "다시 불러오기" });
  // 지금 번역을 모르는 채로 저장하면 다른 사람이 고친 용어를 덮어쓸 수 있다.
  expect(screen.getByRole("button", { name: "저장" })).toHaveProperty(
    "disabled",
    true,
  );
  fireEvent.click(retry);

  onSave = () => {
    items = [term("finish him")];
    return Promise.resolve(Response.json(items[0], { status: 201 }));
  };
  await write("확킬", "finish him");
  submit();
  await screen.findByRole("button", { name: "확킬 고치기" });
});
