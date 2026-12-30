import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { RoomGlossary } from "./RoomGlossary";
import { roomTermsKey } from "./roomTerms";

const path = "/api/v1/rooms/r_7/glossary";
const term = (en: string) => ({
  term_id: "t_1",
  source_text: "확킬",
  source_lang: "ko",
  meaning: null as string | null,
  translations: { en },
  created_by: "p_1",
});
// 서버가 들고 있는 목록과, 저장 요청에 돌려줄 응답
let items: ReturnType<typeof term>[];
let onSave: () => Promise<Response>;
let onPreview: () => Promise<Response>;
let onDelete: () => Promise<Response>;
const server = vi.fn((url: string, init: RequestInit) => {
  if (init.method === "DELETE") return onDelete();
  if (init.method !== "POST") return Promise.resolve(Response.json({ items }));
  return url === path ? onSave() : onPreview();
});
const posts = (url: string) =>
  server.mock.calls
    .filter(([sent, init]) => sent === url && init.method === "POST")
    .map(([, init]) => JSON.parse(String(init.body)) as unknown);

const saves = () => posts(path);

beforeEach(() => {
  items = [];
  server.mockClear();
  vi.stubGlobal("fetch", server);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RoomGlossary
        session={{ roomId: "r_7", roomToken: "token" }}
        speakLang="ko"
      />
    </QueryClientProvider>,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const writeDirectly = () =>
  fireEvent.click(
    screen.getByRole("button", { name: "번역을 알면 직접 적기" }),
  );
async function write(word: string, translation: string) {
  await screen.findByText("아직 고친 용어가 없어요.");
  writeDirectly();
  fireEvent.change(field("한국어 용어"), { target: { value: word } });
  fireEvent.change(field("영어 번역"), { target: { value: translation } });
}
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "저장" }));
const choose = (language: "한국어" | "English") =>
  fireEvent.click(screen.getByRole("radio", { name: language }));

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
  // 목록에 없던 용어라 본 번역이 없다고 알린다.
  expect(saves()).toEqual([
    {
      source_text: "확킬",
      source_lang: "ko",
      translations: { en: "finish him" },
      old_translations: {},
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
    "다른 사람이 먼저 고치거나 지웠어요",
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

test("같은 새 용어를 다른 사람이 먼저 등록했으면, 덮어쓰지 않고 그 번역을 보여 준다", async () => {
  await write("확킬", "finish him");
  items = [term("secure the kill")];
  onSave = () =>
    Promise.resolve(Response.json({ code: "TERM_CONFLICT" }, { status: 409 }));
  submit();
  await screen.findByText("지금 번역: secure the kill");
  expect(saves()[0]).toMatchObject({ old_translations: {} });
  expect(field("영어 번역").value).toBe("finish him");
});

test("번역을 적는 사이 다른 사람이 고친 용어는, 목록이 먼저 바뀌어도 덮어쓰지 않는다", async () => {
  items = [term("confirm")];
  const client = reopen();
  await screen.findByRole("button", { name: "확킬 고치기" });
  fireEvent.change(field("한국어 용어"), { target: { value: "확킬" } });
  writeDirectly();
  fireEvent.change(field("영어 번역"), { target: { value: "finish him" } });

  items = [term("secure the kill")];
  await client.invalidateQueries({ queryKey: roomTermsKey("r_7") });
  await screen.findByText("secure the kill");
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ old_translations: { en: "confirm" } });
});

test("목록을 읽지 못했다가 다시 불러온 뒤에도, 저장한 용어가 목록에 나온다", async () => {
  await screen.findByText("아직 고친 용어가 없어요.");
  cleanup();
  server.mockImplementationOnce(() =>
    Promise.resolve(Response.json({ code: "INTERNAL_ERROR" }, { status: 500 })),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RoomGlossary
        session={{ roomId: "r_7", roomToken: "token" }}
        speakLang="ko"
      />
    </QueryClientProvider>,
  );
  const retry = await screen.findByRole("button", { name: "다시 불러오기" });
  writeDirectly();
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
  await screen.findByText("아직 고친 용어가 없어요.");
  fireEvent.change(field("한국어 용어"), { target: { value: "확킬" } });
  fireEvent.change(field("영어 번역"), { target: { value: "finish him" } });
  submit();
  await screen.findByRole("button", { name: "확킬 고치기" });
});

const makePreview = () =>
  fireEvent.click(screen.getByRole("button", { name: "번역 만들기" }));
async function writeMeaning(word: string, meaning: string) {
  await screen.findByText("아직 고친 용어가 없어요.");
  fireEvent.change(field("한국어 용어"), { target: { value: word } });
  fireEvent.change(field("뜻"), { target: { value: meaning } });
}
const previewed = (
  en: string,
  old: Record<string, string>,
  oldMeaning: string | null = null,
) =>
  Response.json({
    translations: { en },
    old_translations: old,
    old_meaning: oldMeaning,
  });

test("뜻으로 만든 번역은 확인하고 저장할 때만 적용하고, 지금 번역과 비교한다", async () => {
  onPreview = () =>
    Promise.resolve(
      previewed("finish the knock", { en: "confirm the kill", ja: "確キル" }),
    );
  onSave = () =>
    Promise.resolve(Response.json(term("finish the knock"), { status: 201 }));
  await writeMeaning(" 확킬 ", "기절한 적을 마무리");
  // 상대 언어를 몰라도 쓸 수 있게, 번역이 생기기 전에는 뜻만 적게 한다.
  expect(screen.queryByLabelText("영어 번역")).toBeNull();
  expect(screen.queryByRole("button", { name: "저장" })).toBeNull();
  makePreview();

  await screen.findByText("지금 번역: confirm the kill");
  expect(field("영어 번역").value).toBe("finish the knock");
  expect(posts(path + "/preview")).toEqual([
    { source_text: "확킬", source_lang: "ko", meaning: "기절한 적을 마무리" },
  ]);
  expect(saves()).toEqual([]);

  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  // 화면에 보이지 않는 언어까지 서버가 준 그대로 돌려보내야 충돌로 오해하지 않는다.
  expect(saves()[0]).toMatchObject({
    translations: { en: "finish the knock" },
    old_translations: { en: "confirm the kill", ja: "確キル" },
  });
});

test("번역을 만들지 못하면 적은 내용을 남기고 다시 시도하게 한다", async () => {
  onPreview = () =>
    Promise.resolve(Response.json({ code: "AI_FAILED" }, { status: 502 }));
  await writeMeaning("확킬", "마무리");
  makePreview();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "다시 시도해 주세요",
  );
  expect(field("한국어 용어").value).toBe("확킬");
  expect(field("뜻").value).toBe("마무리");
  expect(screen.queryByLabelText("영어 번역")).toBeNull();

  onPreview = () => Promise.resolve(previewed("finish him", {}));
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  await waitFor(() => expect(field("영어 번역").value).toBe("finish him"));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("번역을 만들지 못해도 번역을 아는 사람은 직접 적어 저장할 수 있다", async () => {
  onPreview = () =>
    Promise.resolve(Response.json({ code: "AI_FAILED" }, { status: 502 }));
  onSave = () =>
    Promise.resolve(Response.json(term("finish him"), { status: 201 }));
  await writeMeaning("확킬", "마무리");
  makePreview();
  await screen.findByRole("alert");

  writeDirectly();
  expect(document.activeElement).toBe(field("영어 번역"));
  fireEvent.change(field("영어 번역"), { target: { value: "finish him" } });
  submit();
  await screen.findByText(/저장했어요/);
  expect(screen.queryByRole("alert")).toBeNull();
  // 다음 용어도 다시 뜻부터 적는다.
  expect(screen.queryByLabelText("영어 번역")).toBeNull();
});

test("AI가 만든 번역은 용어, 뜻, 언어를 바꾸면 지우고, 직접 적은 번역은 남긴다", async () => {
  onPreview = () => Promise.resolve(previewed("finish him", {}));
  await writeMeaning("확킬", "마무리");
  const change = (name: string, value: string) =>
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  // 상대 언어를 모르면 남아 있는 번역이 바뀐 용어와 맞지 않는 것을 알 수 없다.
  for (const edit of [
    () => change("한국어 용어", "딸피"),
    () => change("뜻", "체력이 거의 없음"),
    () => choose("English"),
  ]) {
    makePreview();
    await screen.findByLabelText("영어 번역");
    edit();
    expect(screen.queryByLabelText(/번역$/)).toBeNull();
    expect(screen.queryByRole("button", { name: "저장" })).toBeNull();
  }

  choose("한국어");
  writeDirectly();
  change("영어 번역", "one shot");
  change("뜻", "한 대만 맞으면 죽음");
  expect(field("영어 번역").value).toBe("one shot");
});

test("이미 고른 언어를 다시 눌러도 AI가 만든 번역은 남는다", async () => {
  onPreview = () => Promise.resolve(previewed("finish him", {}));
  await writeMeaning("확킬", "마무리");
  makePreview();
  await screen.findByLabelText("영어 번역");
  choose("한국어");
  expect(field("영어 번역").value).toBe("finish him");
});

test("용어나 번역을 비우고 저장하면 보내지 않고, 빈칸 바로 아래에 이유를 보여 준다", async () => {
  onSave = () => Promise.resolve(Response.json(term("finish him")));
  await write(" ", "");
  expect(field("한국어 용어").required).toBe(true);
  expect(field("한국어 용어").getAttribute("aria-invalid")).toBe("false");
  submit();

  const reason = (name: string) =>
    document.getElementById(field(name).getAttribute("aria-describedby") ?? "")
      ?.textContent;
  expect(reason("한국어 용어")).toBe("한국어 용어를 입력해 주세요.");
  expect(reason("영어 번역")).toBe("영어 번역을 입력해 주세요.");
  expect(document.activeElement).toBe(field("한국어 용어"));

  fireEvent.change(field("한국어 용어"), { target: { value: "확킬" } });
  expect(reason("한국어 용어")).toBeUndefined();
  submit();
  expect(document.activeElement).toBe(field("영어 번역"));
  expect(saves()).toEqual([]);

  fireEvent.change(field("영어 번역"), { target: { value: "finish him" } });
  submit();
  await screen.findByText(/저장했어요/);
  // 저장하고 비운 칸은 다시 빈칸이지만, 새로 적기 전에는 틀렸다고 하지 않는다.
  expect(field("한국어 용어").value).toBe("");
  expect(reason("한국어 용어")).toBeUndefined();
  expect(saves()).toHaveLength(1);
});

test("고치던 용어에서 AI가 만든 번역이 지워져도 취소할 수 있다", async () => {
  items = [term("camping")];
  reopen();
  fireEvent.click(await screen.findByRole("button", { name: "확킬 고치기" }));
  onPreview = () => Promise.resolve(previewed("finish him", { en: "camping" }));
  fireEvent.change(field("뜻"), { target: { value: "마무리" } });
  expect(field("영어 번역").value).toBe("camping");
  makePreview();
  await waitFor(() => expect(field("영어 번역").value).toBe("finish him"));

  fireEvent.change(field("뜻"), { target: { value: "처치" } });
  expect(field("영어 번역").value).toBe("");
  expect(screen.getByText("지금 번역: camping")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  expect(field("한국어 용어").readOnly).toBe(false);
});

test("뜻만 바꾸면 번역은 그대로라고 저장하기 전에 알린다", async () => {
  items = [{ ...term("killed"), meaning: "처치했다" }];
  reopen();
  fireEvent.click(await screen.findByRole("button", { name: "확킬 고치기" }));
  const unchanged = () => screen.queryByText(/영어 번역은 그대로예요/);
  expect(screen.getByText("지금 뜻: 처치했다")).toBeTruthy();
  expect(unchanged()).toBeNull();

  fireEvent.change(field("뜻"), { target: { value: "기절시켰다" } });
  expect(unchanged()).toBeTruthy();
  fireEvent.change(field("영어 번역"), { target: { value: "knocked" } });
  expect(unchanged()).toBeNull();

  // AI가 새 뜻을 보고 같은 번역을 골랐으면 다시 만들라고 하지 않는다.
  fireEvent.change(field("영어 번역"), { target: { value: "killed" } });
  expect(unchanged()).toBeTruthy();
  onPreview = () =>
    Promise.resolve(previewed("killed", { en: "killed" }, "처치했다"));
  makePreview();
  await screen.findByText(/번역을 만들었어요/);
  expect(unchanged()).toBeNull();
  expect(screen.getByText("지금 뜻: 처치했다")).toBeTruthy();
});

test("고치기에서 뜻을 바꾸지 않았으면 보내지 않아, 그사이 다른 사람이 쓴 뜻을 남긴다", async () => {
  items = [term("killed")];
  onSave = () => Promise.resolve(Response.json(term("knocked")));
  reopen();
  fireEvent.click(await screen.findByRole("button", { name: "확킬 고치기" }));
  fireEvent.change(field("영어 번역"), { target: { value: "knocked" } });
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).not.toHaveProperty("meaning");
});

test("충돌 뒤 다시 저장해도 손대지 않은 뜻은 보내지 않고, 그사이 지워진 용어면 뜻까지 새로 등록한다", async () => {
  const conflict = () =>
    Promise.resolve(Response.json({ code: "TERM_CONFLICT" }, { status: 409 }));
  items = [term("killed")];
  reopen();
  fireEvent.click(await screen.findByRole("button", { name: "확킬 고치기" }));
  fireEvent.change(field("영어 번역"), { target: { value: "finish him" } });
  items = [{ ...term("knocked"), meaning: "기절시켰다" }];
  onSave = conflict;
  submit();
  await screen.findByText("지금 뜻: 기절시켰다");
  onSave = () => Promise.resolve(Response.json(term("finish him")));
  submit();
  await screen.findByText(/저장했어요/);
  expect(saves()[1]).not.toHaveProperty("meaning");

  fireEvent.click(screen.getByRole("button", { name: "확킬 고치기" }));
  items = [];
  onSave = conflict;
  submit();
  await waitFor(() => expect(field("한국어 용어").readOnly).toBe(false));
  onSave = () => Promise.resolve(Response.json(term("knocked")));
  submit();
  await waitFor(() => expect(saves()).toHaveLength(4));
  expect(saves()[3]).toMatchObject({ meaning: "기절시켰다" });
});

test("고치기에서 뜻을 지우면 지운다고 보내고, 새로 적을 때 비운 뜻은 보내지 않는다", async () => {
  items = [{ ...term("killed"), meaning: "처치했다" }];
  onSave = () => Promise.resolve(Response.json(term("killed")));
  reopen();
  fireEvent.click(await screen.findByRole("button", { name: "확킬 고치기" }));
  fireEvent.change(field("뜻"), { target: { value: " " } });
  expect(screen.getByText(/영어 번역은 그대로예요/)).toBeTruthy();
  submit();
  await screen.findByText(/저장했어요/);
  expect(saves()[0]).toMatchObject({ meaning: "" });

  // 새로 적는 칸은 처음부터 비어 있다. 지운 것으로 보내면 다른 사람이 쓴 뜻이 사라진다.
  writeDirectly();
  fireEvent.change(field("한국어 용어"), { target: { value: "확킬" } });
  expect(screen.getByText("지금 뜻: 처치했다")).toBeTruthy();
  fireEvent.change(field("영어 번역"), { target: { value: "finish him" } });
  submit();
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()[1]).not.toHaveProperty("meaning");
});

test("번역을 만든 뒤 목록에서 그 용어를 지워도, 다른 사람이 고쳤다고 하지 않고 저장한다", async () => {
  items = [term("camping")];
  reopen();
  await screen.findByRole("button", { name: "확킬 고치기" });
  fireEvent.change(field("한국어 용어"), { target: { value: " 확 킬 " } });
  fireEvent.change(field("뜻"), { target: { value: "마무리" } });
  let finish: (response: Response) => void = () => {};
  onPreview = () => new Promise((resolve) => (finish = resolve));
  makePreview();
  await screen.findByRole("button", { name: "번역 만드는 중" });
  // 먼저 지우면, 지우기 전에 읽은 번역이 뒤늦게 와서 다시 비교하게 된다.
  expect(screen.getByRole("button", { name: "확킬 삭제" })).toHaveProperty(
    "disabled",
    true,
  );
  finish(previewed("finish him", { en: "camping" }));
  await screen.findByLabelText("영어 번역");

  onDelete = () => {
    items = [];
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  fireEvent.click(screen.getByRole("button", { name: "확킬 삭제" }));
  await screen.findByText(/지웠어요/);
  expect(screen.queryByText(/지금 번역/)).toBeNull();
  expect(field("영어 번역").value).toBe("finish him");

  onSave = () =>
    Promise.resolve(Response.json(term("finish him"), { status: 201 }));
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ old_translations: {} });
});

test("기다리는 동안 직접 적은 번역은 늦게 온 번역으로 덮지 않는다", async () => {
  let finish: (response: Response) => void = () => {};
  onPreview = () => new Promise((resolve) => (finish = resolve));
  await writeMeaning("확킬", "마무리");
  makePreview();
  await screen.findByRole("button", { name: "번역 만드는 중" });
  writeDirectly();
  fireEvent.change(field("영어 번역"), { target: { value: "finish him" } });
  finish(previewed("finish the knock", {}));
  await screen.findByRole("button", { name: "번역 만들기" });
  expect(field("영어 번역").value).toBe("finish him");
  expect(screen.queryByRole("status")).toBeNull();
});

test("용어를 지우면 목록에서 사라지고, 고치던 내용도 비운다", async () => {
  items = [term("finish him")];
  cleanup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RoomGlossary
        session={{ roomId: "r_7", roomToken: "token" }}
        speakLang="ko"
      />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "확킬 고치기" }));
  onDelete = () => {
    items = [];
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  fireEvent.click(screen.getByRole("button", { name: "확킬 삭제" }));
  await screen.findByText("아직 고친 용어가 없어요.");
  expect(screen.getByRole("status").textContent).toContain("지웠어요");
  expect(field("한국어 용어").value).toBe("");
  const [url, init] = server.mock.calls.find(
    ([, sent]) => sent.method === "DELETE",
  )!;
  expect(url).toBe(path + "/t_1");
  expect(new Headers(init.headers).get("Authorization")).toBe("Bearer token");
});

test("저장, 취소, 삭제로 누른 버튼이 사라져도 키보드 위치는 용어 목록에 남는다", async () => {
  const click = (name: string) => {
    const button = screen.getByRole("button", { name });
    button.focus();
    fireEvent.click(button);
  };
  onSave = () => {
    items = [term("finish him")];
    return Promise.resolve(Response.json(items[0], { status: 201 }));
  };
  onDelete = () => {
    items = [];
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  const list = screen.getByRole("heading", { name: "이 방에서 고친 용어" });

  await write("확킬", "finish him");
  click("저장");
  await screen.findByText(/저장했어요/);
  expect(document.activeElement).toBe(list);

  click("확킬 고치기");
  click("취소");
  expect(document.activeElement).toBe(list);

  click("확킬 삭제");
  await screen.findByText(/지웠어요/);
  expect(document.activeElement).toBe(list);
});

test("지우는 동안 적기 시작한 칸은 그대로 두고, 그 칸이 사라질 때만 키보드 위치를 옮긴다", async () => {
  items = [term("finish him")];
  reopen();
  let finish: (response: Response) => void = () => {};
  onDelete = () => new Promise((resolve) => (finish = resolve));
  const remove = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "확킬 삭제" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "확킬 삭제" })).toHaveProperty(
        "disabled",
        true,
      ),
    );
  };
  const done = async () => {
    items = [];
    finish(new Response(null, { status: 204 }));
    await screen.findByText(/지웠어요/);
    await screen.findByText("아직 고친 용어가 없어요.");
  };

  await remove();
  field("한국어 용어").focus();
  await done();
  expect(document.activeElement).toBe(field("한국어 용어"));

  items = [term("finish him")];
  reopen();
  fireEvent.click(await screen.findByRole("button", { name: "확킬 고치기" }));
  await remove();
  field("뜻").focus();
  await done();
  expect(document.activeElement).toBe(field("뜻"));

  items = [term("finish him")];
  reopen();
  fireEvent.click(await screen.findByRole("button", { name: "확킬 고치기" }));
  await remove();
  field("영어 번역").focus();
  await done();
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "이 방에서 고친 용어" }),
  );
});

test("지울 권한이 없으면 이유를 알리고 용어를 남긴다", async () => {
  items = [term("finish him")];
  cleanup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RoomGlossary
        session={{ roomId: "r_7", roomToken: "token" }}
        speakLang="ko"
      />
    </QueryClientProvider>,
  );
  onDelete = () =>
    Promise.resolve(Response.json({ code: "FORBIDDEN" }, { status: 403 }));
  fireEvent.click(await screen.findByRole("button", { name: "확킬 삭제" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "등록한 사람이나 방장만",
  );
  expect(screen.getByRole("button", { name: "확킬 고치기" })).toBeTruthy();
});

function reopen(speakLang: "ko" | "en" = "ko") {
  cleanup();
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <RoomGlossary
        session={{ roomId: "r_7", roomToken: "token" }}
        speakLang={speakLang}
      />
    </QueryClientProvider>,
  );
  return client;
}

test("이미 고친 용어를 다시 적으면 지금 번역을 보여 주고 그 값과 비교한다", async () => {
  items = [term("camping")];
  reopen();
  await screen.findByRole("button", { name: "확킬 고치기" });
  fireEvent.change(field("한국어 용어"), { target: { value: " 확 킬 " } });
  expect(screen.getByText("지금 번역: camping")).toBeTruthy();

  onSave = () => Promise.resolve(Response.json(term("holding")));
  writeDirectly();
  fireEvent.change(field("영어 번역"), { target: { value: "holding" } });
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ old_translations: { en: "camping" } });
});

test("고치는 사이 다른 사람이 지운 용어는 새로 적는 상태로 돌아간다", async () => {
  items = [term("camping")];
  reopen();
  fireEvent.click(await screen.findByRole("button", { name: "확킬 고치기" }));
  expect(field("한국어 용어").readOnly).toBe(true);

  items = [];
  onSave = () =>
    Promise.resolve(Response.json({ code: "TERM_CONFLICT" }, { status: 409 }));
  submit();
  await screen.findByText("아직 고친 용어가 없어요.");
  await waitFor(() => expect(field("한국어 용어").readOnly).toBe(false));
  expect(screen.getByRole("alert").textContent).toContain("지웠어요");
  expect(field("영어 번역").value).toBe("camping");
});

test("저장 결과를 받지 못하면 목록을 다시 읽어 저장됐는지 보여 준다", async () => {
  onSave = () => {
    items = [term("finish him")];
    return Promise.reject(new TypeError("Failed to fetch"));
  };
  await write("확킬", "finish him");
  submit();
  await screen.findByRole("button", { name: "확킬 고치기" });
  expect(screen.getByRole("alert").textContent).toContain(
    "저장됐는지 확인하지 못했어요",
  );
});

test("저장하는 동안에는 입력을 바꿀 수 없어, 새로 쓴 내용이 지워지지 않는다", async () => {
  onSave = () => new Promise(() => {});
  await write("확킬", "finish him");
  submit();
  await screen.findByRole("button", { name: "저장 중" });
  for (const name of ["한국어 용어", "뜻", "영어 번역"])
    expect(field(name).readOnly).toBe(true);
  for (const language of screen.getAllByRole<HTMLInputElement>("radio"))
    expect(language.disabled).toBe(true);
});

test("영어로 말하는 참여자는 영어 용어를 한국어 번역으로 등록한다", async () => {
  reopen("en");
  await screen.findByText("아직 고친 용어가 없어요.");
  onSave = () =>
    Promise.resolve(Response.json(term("finish him"), { status: 201 }));
  fireEvent.change(field("영어 용어"), { target: { value: "one shot" } });
  writeDirectly();
  fireEvent.change(field("한국어 번역"), { target: { value: "딸피" } });
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toEqual({
    source_text: "one shot",
    source_lang: "en",
    translations: { ko: "딸피" },
    old_translations: {},
  });
});

test("오프라인에서 저장에 실패해도 입력이 잠긴 채로 남지 않는다", async () => {
  onSave = () => {
    onlineManager.setOnline(false);
    return Promise.reject(new TypeError("Failed to fetch"));
  };
  await write("확킬", "finish him");
  try {
    submit();
    await screen.findByRole("alert");
    await screen.findByRole("button", { name: "저장" });
    expect(field("영어 번역").readOnly).toBe(false);
    expect(field("영어 번역").value).toBe("finish him");
  } finally {
    onlineManager.setOnline(true);
  }
});

test("같은 글자의 다른 언어 용어를 지워도 고치던 내용은 남는다", async () => {
  const korean = { ...term("good game"), source_text: "GG" };
  const english = {
    ...korean,
    term_id: "t_2",
    source_lang: "en",
    translations: { ko: "수고", en: "" },
  };
  items = [korean, english];
  reopen();
  const [edit] = await screen.findAllByRole("button", { name: "GG 고치기" });
  fireEvent.click(edit);
  onDelete = () => {
    items = [korean];
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  fireEvent.click(screen.getAllByRole("button", { name: "GG 삭제" })[1]);
  await screen.findByText(/지웠어요/);
  expect(field("한국어 용어").value).toBe("GG");
  expect(field("영어 번역").value).toBe("good game");
});
