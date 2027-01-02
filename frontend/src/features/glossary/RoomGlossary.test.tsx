import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import aliasRequest from "../../../../contracts/glossary/alias.register.request.json";
import defaultTerms from "../../../../contracts/glossary/default-terms.response.json";
import type { RoomSettings, Term } from "../room/roomSchemas";
import { useRoomSession } from "../room/roomSession";
import { RoomGlossary } from "./RoomGlossary";
import { roomTermsKey } from "./roomTerms";

const path = "/api/v1/rooms/r_7/glossary";
const term = (en: string) => ({
  term_id: "t_1",
  source_text: "확킬",
  source_lang: "ko",
  meaning: null as string | null,
  translations: { en } as Record<string, string>,
  alias_of: null as string | null,
  all_games: false,
  created_by: "p_1",
});
const defaultTerm = (
  source_text: string,
  en: string,
  meaning: string | null = null,
) => ({ source_text, source_lang: "ko", meaning, translations: { en } });
// 서버가 들고 있는 목록과, 저장 요청에 돌려줄 응답
let items: ReturnType<typeof term>[];
let defaults: { items: unknown[] };
let onSave: () => Promise<Response>;
let onPreview: () => Promise<Response>;
let onDelete: () => Promise<Response>;
const server = vi.fn((url: string, init: RequestInit) => {
  if (url.startsWith("/api/v1/glossary?"))
    return Promise.resolve(Response.json(defaults));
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
  defaults = { items: [] };
  server.mockClear();
  vi.stubGlobal("fetch", server);
  reduceMotion(true);
  reopen();
});
afterEach(() => {
  cleanup();
  useRoomSession.setState({ mySettings: null });
  vi.unstubAllGlobals();
});

/** 움직임을 줄이면 닫은 칸이 바로 사라진다. */
const reduceMotion = (matches: boolean) =>
  vi.stubGlobal("matchMedia", () => ({ matches }));

/** 방장이 방의 게임이나 맵을 바꾼 것처럼 다시 그린다. */
let play: (game: string, map?: string | null) => void;
function reopen(
  speakLang: Term["sourceLang"] = "ko",
  map: string | null = null,
) {
  cleanup();
  const client = new QueryClient();
  const room = (game: string, map: string | null) => (
    <QueryClientProvider client={client}>
      <RoomGlossary
        session={{ roomId: "r_7", roomToken: "token" }}
        speakLang={speakLang}
        game={game}
        map={map}
        host={false}
      />
    </QueryClientProvider>
  );
  const { rerender } = render(room("pubg", map));
  let now = "pubg";
  play = (game, map = null) => {
    // 방의 게임이 바뀌면 이 번호도 함께 바뀌어 방 용어를 다시 읽는다.
    if (game !== now)
      useRoomSession.setState(({ glossaryChanges }) => ({
        glossaryChanges: glossaryChanges + 1,
      }));
    now = game;
    rerender(room(game, map));
  };
  return client;
}

const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const change = (name: string, value: string) =>
  fireEvent.change(field(name), { target: { value } });
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const status = () => screen.getByRole("status").textContent;
/** 용어가 적힌 줄. 펼쳤는지도 이 버튼이 알려 준다. */
const row = (word: string) =>
  screen.getByText(word, { selector: "b" }).closest("button")!;
const words = () =>
  [...document.querySelectorAll(".term-pick b")].map((b) => b.textContent);
const headings = () =>
  [...document.querySelectorAll(".term-letter")].map(
    (heading) => heading.firstChild?.textContent,
  );
const search = (text: string) => change("용어 찾기", text);

async function startAdding() {
  await screen.findByText("아직 고친 용어가 없어요.");
  click("추가");
}
async function startEditing(word = "확킬") {
  fireEvent.click(
    await screen.findByRole("button", { name: word + " 고치기" }),
  );
}
async function write(word: string, translation: string) {
  await startAdding();
  change("한국어 용어", word);
  change("영어 번역", translation);
}
const submit = () => click("저장");
const choose = (language: "한국어" | "English") =>
  fireEvent.click(screen.getByRole("radio", { name: language }));
const conflict = () =>
  Promise.resolve(Response.json({ code: "TERM_CONFLICT" }, { status: 409 }));
const refuse = (code: string, status: number) => () =>
  Promise.resolve(Response.json({ code }, { status }));

test("저장이 끝난 뒤에만 성공을 알리고 목록을 새로 읽는다", async () => {
  let finish: (response: Response) => void = () => {};
  onSave = () => new Promise((resolve) => (finish = resolve));
  await write(" 확킬 ", "finish him");
  submit();

  const waiting = await screen.findByRole("button", { name: "저장 중" });
  expect(waiting).toHaveProperty("disabled", true);
  fireEvent.submit(waiting.closest("form")!);
  expect(status()).toBe("");

  items = [term("finish him")];
  finish(Response.json(term("finish him"), { status: 201 }));
  await waitFor(() => expect(status()).toContain("저장했어요"));
  expect(screen.getByText("finish him")).toBeTruthy();
  expect(screen.queryByRole("form", { name: "새 용어" })).toBeNull();
  // 목록에 없던 용어라 본 번역이 없다고 알린다.
  expect(saves()).toEqual([
    {
      source_text: "확킬",
      source_lang: "ko",
      translations: { en: "finish him" },
      old_translations: {},
      game: "pubg",
    },
  ]);
  const [, init] = server.mock.calls.find(([url]) => url === path)!;
  expect(new Headers(init.headers).get("Authorization")).toBe("Bearer token");
});

test("서버가 저장을 취소하면 실패를 알리고 입력을 남긴다", async () => {
  onSave = refuse("INTERNAL_ERROR", 500);
  await write("확킬", "finish him");
  submit();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "번역은 바뀌지 않았어요",
  );
  expect(field("영어 번역").value).toBe("finish him");
  expect(status()).toBe("");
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
  await startEditing();
  change("영어 번역", "finish him");

  items = [term("secure the kill")];
  onSave = conflict;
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
  onSave = conflict;
  submit();
  await screen.findByText("지금 번역: secure the kill");
  expect(saves()[0]).toMatchObject({ old_translations: {} });
  expect(field("영어 번역").value).toBe("finish him");
  // 여기서 용어를 바꿀 수 있으므로, 다른 사람의 용어를 지우는 버튼은 없다.
  expect(screen.queryByRole("button", { name: /삭제|되돌리기/ })).toBeNull();
});

test("번역을 적는 사이 다른 사람이 고친 용어는, 목록이 먼저 바뀌어도 덮어쓰지 않는다", async () => {
  items = [term("confirm")];
  const client = reopen();
  await screen.findByRole("button", { name: "확킬 고치기" });
  click("추가");
  change("한국어 용어", "확킬");
  change("영어 번역", "finish him");

  items = [term("secure the kill")];
  await client.invalidateQueries({ queryKey: roomTermsKey("r_7") });
  await screen.findByText("secure the kill");
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ old_translations: { en: "confirm" } });
});

test("목록을 읽지 못했다가 다시 불러온 뒤에도, 저장한 용어가 목록에 나온다", async () => {
  await screen.findByText("아직 고친 용어가 없어요.");
  server.mockImplementationOnce(refuse("INTERNAL_ERROR", 500));
  reopen();
  const retry = await screen.findByRole("button", { name: "다시 불러오기" });
  click("추가");
  // 지금 번역을 모르는 채로 저장하면 다른 사람이 고친 용어를 덮어쓸 수 있다.
  const save = screen.getByRole("button", { name: "저장" });
  expect(save).toHaveProperty("disabled", true);
  fireEvent.click(retry);
  await waitFor(() => expect(save).toHaveProperty("disabled", false));

  onSave = () => {
    items = [term("finish him")];
    return Promise.resolve(Response.json(items[0], { status: 201 }));
  };
  change("한국어 용어", "확킬");
  change("영어 번역", "finish him");
  submit();
  await screen.findByRole("button", { name: "확킬 고치기" });
});

test("중국어로 듣는 사람은 중국어 번역을 먼저 고치고, 영어 번역은 그대로 둔다", async () => {
  useRoomSession.setState({
    mySettings: { listenLang: "zh" } as RoomSettings,
  });
  items = [term("finish him")];
  onSave = () => Promise.resolve(Response.json(items[0]));
  reopen();
  await startEditing();
  expect(field("중국어 번역").value).toBe("");

  fireEvent.click(screen.getByRole("radio", { name: "English" }));
  expect(field("영어 번역").value).toBe("finish him");
  fireEvent.click(screen.getByRole("radio", { name: "中文" }));
  change("중국어 번역", "补掉");
  submit();

  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({
    translations: { zh: "补掉" },
    old_translations: { en: "finish him" },
  });
});

test("통역 확인으로 중국어만 고친 용어도, 말한 사람이 용어집에서 다시 고친다", async () => {
  items = [{ ...term(""), translations: { zh: "狗血" } as never }];
  reopen();
  await startEditing();
  expect(field("중국어 번역").value).toBe("狗血");
});

test("한국어와 영어만 쓰는 방에서는 번역할 언어를 묻지 않는다", async () => {
  items = [term("finish him")];
  reopen();
  await startEditing();
  expect(screen.queryByText("번역할 언어")).toBeNull();
});

const makePreview = () => click("번역 만들기");
async function writeMeaning(word: string, meaning: string) {
  await startAdding();
  change("한국어 용어", word);
  change("뜻", meaning);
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
  makePreview();

  await screen.findByText("지금 번역: confirm the kill");
  expect(field("영어 번역").value).toBe("finish the knock");
  expect(status()).toContain("번역을 만들었어요");
  expect(posts(path + "/preview")).toEqual([
    {
      source_text: "확킬",
      source_lang: "ko",
      target_lang: "en",
      meaning: "기절한 적을 마무리",
    },
  ]);
  expect(saves()).toEqual([]);

  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  // 화면에 보이지 않는 언어까지 서버가 준 그대로 돌려보내야 충돌로 오해하지 않는다.
  expect(saves()[0]).toMatchObject({
    meaning: "기절한 적을 마무리",
    translations: { en: "finish the knock" },
    old_translations: { en: "confirm the kill", ja: "確キル" },
  });
});

const moved =
  "방의 게임이 발로란트로 바뀌었어요. 쓰는 곳을 확인하고 저장해 주세요.";

test("용어를 고치는 사이 게임이 바뀌면 적던 내용과 키보드 위치를 남기고, 새 게임의 용어로 저장하게 한다", async () => {
  defaults = { items: [defaultTerm("확킬", "confirm the kill", "마무리")] };
  reopen();
  await startEditing();
  const translation = field("영어 번역");
  translation.focus();
  change("영어 번역", "finish him");

  defaults = { items: [defaultTerm("헤븐", "heaven")] };
  play("valorant");
  // 새 용어를 읽는 동안에도 적던 칸이 그대로 있다.
  expect(field("영어 번역").value).toBe("finish him");
  expect((await screen.findByRole("alert")).textContent).toBe(moved);
  expect(field("한국어 용어").value).toBe("확킬");
  expect(field("영어 번역").value).toBe("finish him");
  await waitFor(() => expect(document.activeElement).toBe(field("영어 번역")));
  expect(screen.getByRole("radio", { name: "발로란트" })).toHaveProperty(
    "checked",
    true,
  );

  onSave = () =>
    Promise.resolve(Response.json(term("finish him"), { status: 201 }));
  submit();
  await waitFor(() => expect(status()).toContain("저장했어요"));
  expect(saves()).toEqual([
    {
      source_text: "확킬",
      source_lang: "ko",
      meaning: "마무리",
      translations: { en: "finish him" },
      old_translations: {},
      game: "valorant",
    },
  ]);
});

test("앞 게임의 목록이 남아 있는 동안 고치기 시작해도 앞 게임의 용어로 본다", async () => {
  items = [term("finish him")];
  reopen();
  await screen.findByText("finish him");
  // 게임이 바뀌면 방 용어를 먼저 다시 읽는다. 그 응답이 아직 오지 않았다.
  server.mockImplementationOnce(() => new Promise(() => {}));
  play("valorant");
  await startEditing();
  expect(screen.queryByRole("alert")).toBeNull();
  onSave = refuse("ROOM_GAME_CHANGED", 409);
  items = [];
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ game: "pubg" });
  await waitFor(() => expect(field("한국어 용어").value).toBe("확킬"));
  expect(field("영어 번역").value).toBe("finish him");
});

test("게임이 바뀐 뒤 다른 사람이 같은 말을 고치면 덮어쓰지 않는다", async () => {
  items = [term("camping")];
  const client = reopen();
  await startEditing();
  change("영어 번역", "holding");
  items = [{ ...term("hiding"), term_id: "t_2" }];
  play("valorant");
  expect((await screen.findByRole("alert")).textContent).toBe(moved);
  expect(screen.getByText("지금 번역: hiding")).toBeDefined();

  items = [{ ...term("lurking"), term_id: "t_2" }];
  await client.invalidateQueries({ queryKey: roomTermsKey("r_7") });
  onSave = conflict;
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({
    translations: { en: "holding" },
    old_translations: { en: "hiding" },
    game: "valorant",
  });
});

test("저장을 누른 사이 게임이 바뀌었으면 다른 사람이 고쳤다고 하지 않는다", async () => {
  onSave = refuse("ROOM_GAME_CHANGED", 409);
  await write("뒷집", "back house");
  submit();
  expect((await screen.findByRole("alert")).textContent).toBe(
    "방의 게임이 바뀌어 저장하지 않았어요. 지금 게임에서 쓸 용어가 맞으면 다시 저장해 주세요.",
  );
  expect(field("영어 번역").value).toBe("back house");
});

test("저장하지 못한 뒤 게임이 바뀌면 실패한 이유와 함께 알린다", async () => {
  onSave = refuse("INTERNAL_ERROR", 500);
  await write("뒷집", "back house");
  submit();
  const failed = (await screen.findByRole("alert")).textContent;
  play("valorant");
  await screen.findByText(moved);
  expect(
    screen.getAllByRole("alert").map((alert) => alert.textContent),
  ).toEqual([failed, moved]);
});

test("앞 게임의 말로 만든 번역은 게임이 바뀐 뒤에 넣지 않는다", async () => {
  let answer: (response: Response) => void = () => {};
  onPreview = () => new Promise((resolve) => (answer = resolve));
  await writeMeaning("헤드", "머리를 맞힘");
  makePreview();
  await screen.findByRole("button", { name: "만드는 중" });
  play("valorant");
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe(moved),
  );
  answer(previewed("headshot", {}));
  await screen.findByRole("button", { name: "번역 만들기" });
  expect(field("영어 번역").value).toBe("");

  // 게임이 바뀌기 전에 받은 번역도 비운다.
  onPreview = () => Promise.resolve(previewed("one tap", {}));
  makePreview();
  await waitFor(() => expect(field("영어 번역").value).toBe("one tap"));
  play("pubg");
  await waitFor(() => expect(field("영어 번역").value).toBe(""));
  expect(field("뜻").value).toBe("머리를 맞힘");
});

test("맵만 바뀌면 고치던 칸을 그대로 둔다", async () => {
  defaults = { items: [defaultTerm("확킬", "confirm the kill")] };
  reopen();
  await startEditing();
  field("영어 번역").focus();
  change("영어 번역", "finish him");
  const asked = server.mock.calls.length;
  play("pubg", "erangel");
  await waitFor(() => expect(server.mock.calls.length).toBe(asked + 1));
  await screen.findByText("배틀그라운드", { selector: "h3" });
  expect(row("확킬").getAttribute("aria-expanded")).toBe("true");
  expect(field("영어 번역").value).toBe("finish him");
  expect(document.activeElement).toBe(field("영어 번역"));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("용어나 뜻이 비었으면 번역을 만들지 않고 비어 있는 칸으로 옮겨 준다", async () => {
  await startAdding();
  makePreview();
  expect(document.activeElement).toBe(field("한국어 용어"));
  change("한국어 용어", "확킬");
  makePreview();
  expect(document.activeElement).toBe(field("뜻"));
  expect(posts(path + "/preview")).toEqual([]);
});

test("번역을 만들지 못하면 적은 내용을 남기고 다시 시도하게 한다", async () => {
  onPreview = refuse("AI_FAILED", 502);
  await writeMeaning("확킬", "마무리");
  makePreview();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "다시 시도해 주세요",
  );
  expect(field("한국어 용어").value).toBe("확킬");
  expect(field("뜻").value).toBe("마무리");
  expect(field("영어 번역").value).toBe("");

  onPreview = () => Promise.resolve(previewed("finish him", {}));
  click("다시 시도");
  await waitFor(() => expect(field("영어 번역").value).toBe("finish him"));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("하루 횟수를 다 썼으면 다시 시도하라고 하지 않고 직접 적게 한다", async () => {
  onPreview = refuse("AI_LIMIT_REACHED", 429);
  await writeMeaning("확킬", "마무리");
  makePreview();
  expect((await screen.findByRole("alert")).textContent).toBe(
    "오늘 쓸 수 있는 AI 횟수를 다 썼어요. 번역을 알면 직접 적어 저장할 수 있어요.",
  );
  expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
});

test("번역을 만들지 못해도 번역을 아는 사람은 직접 적어 저장할 수 있다", async () => {
  onPreview = refuse("AI_FAILED", 502);
  onSave = () =>
    Promise.resolve(Response.json(term("finish him"), { status: 201 }));
  await writeMeaning("확킬", "마무리");
  makePreview();
  await screen.findByRole("alert");

  change("영어 번역", "finish him");
  submit();
  await waitFor(() => expect(status()).toContain("저장했어요"));
  expect(screen.queryByRole("alert")).toBeNull();
  // 다음 용어는 빈칸에서 다시 적는다.
  click("추가");
  for (const name of ["한국어 용어", "뜻", "영어 번역"])
    expect(field(name).value).toBe("");
});

test("AI가 만든 번역은 용어, 뜻, 언어를 바꾸면 지우고, 직접 적은 번역은 남긴다", async () => {
  onPreview = () => Promise.resolve(previewed("finish him", {}));
  await writeMeaning("확킬", "마무리");
  // 상대 언어를 모르면 남아 있는 번역이 바뀐 용어와 맞지 않는 것을 알 수 없다.
  for (const edit of [
    () => change("한국어 용어", "딸피"),
    () => change("뜻", "체력이 거의 없음"),
    () => choose("English"),
  ]) {
    makePreview();
    await waitFor(() => expect(field("영어 번역").value).toBe("finish him"));
    edit();
    expect(screen.getByLabelText<HTMLInputElement>(/번역$/).value).toBe("");
  }

  choose("한국어");
  change("영어 번역", "one shot");
  change("뜻", "한 대만 맞으면 죽음");
  expect(field("영어 번역").value).toBe("one shot");
});

test("이미 고른 언어를 다시 눌러도 AI가 만든 번역은 남는다", async () => {
  onPreview = () => Promise.resolve(previewed("finish him", {}));
  await writeMeaning("확킬", "마무리");
  makePreview();
  await waitFor(() => expect(field("영어 번역").value).toBe("finish him"));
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

  change("한국어 용어", "확킬");
  expect(reason("한국어 용어")).toBeUndefined();
  submit();
  expect(document.activeElement).toBe(field("영어 번역"));
  expect(saves()).toEqual([]);

  change("영어 번역", "finish him");
  submit();
  await waitFor(() => expect(status()).toContain("저장했어요"));
  // 다시 연 칸은 빈칸이지만, 새로 적기 전에는 틀렸다고 하지 않는다.
  click("추가");
  expect(reason("한국어 용어")).toBeUndefined();
  expect(saves()).toHaveLength(1);
});

test("고치던 용어에서 AI가 만든 번역이 지워져도 취소할 수 있다", async () => {
  items = [term("camping")];
  reopen();
  await startEditing();
  onPreview = () => Promise.resolve(previewed("finish him", { en: "camping" }));
  change("뜻", "마무리");
  expect(field("영어 번역").value).toBe("camping");
  makePreview();
  await waitFor(() => expect(field("영어 번역").value).toBe("finish him"));
  expect(screen.getByText("지금 번역: camping")).toBeTruthy();

  change("뜻", "처치");
  expect(field("영어 번역").value).toBe("");
  click("취소");
  expect(screen.queryByLabelText("영어 번역")).toBeNull();
  expect(screen.getByText("camping")).toBeTruthy();
});

test("쓰는 곳을 고르지 않으면 보내지 않고, 고르면 모든 게임에서 쓸지 보낸다", async () => {
  items = [{ ...term("finish him"), all_games: true }];
  reopen();
  onSave = () => Promise.resolve(Response.json(items[0]));
  await startEditing();
  const scope = (name: string) =>
    screen.getByRole<HTMLInputElement>("radio", { name });
  // 이미 모든 게임에서 쓰는 용어는 그대로 보여 준다.
  expect(scope("모두").checked).toBe(true);
  change("영어 번역", "finish it");
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).not.toHaveProperty("all_games");

  await startEditing();
  fireEvent.click(scope("배틀그라운드"));
  submit();
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()[1]).toMatchObject({ all_games: false });

  click("추가");
  expect(scope("배틀그라운드").checked).toBe(true);
  change("한국어 용어", "영민");
  change("영어 번역", "Youngmin");
  fireEvent.click(scope("모두"));
  submit();
  await waitFor(() => expect(saves()).toHaveLength(3));
  expect(saves()[2]).toMatchObject({ source_text: "영민", all_games: true });
});

test("게임을 고르지 않은 음성방에서는 쓰는 곳을 묻지 않는다", async () => {
  play("voice");
  await startAdding();
  expect(field("한국어 용어")).toBeTruthy();
  expect(screen.queryByText("쓰는 곳")).toBeNull();
  play("valorant");
  expect(await screen.findByText("쓰는 곳")).toBeTruthy();
});

test("뜻만 바꾸면 번역은 그대로라고 저장하기 전에 알린다", async () => {
  items = [{ ...term("killed"), meaning: "처치했다" }];
  reopen();
  await startEditing();
  const unchanged = () => screen.queryByText(/영어 번역은 그대로예요/);
  expect(field("뜻").value).toBe("처치했다");
  expect(unchanged()).toBeNull();

  change("뜻", "기절시켰다");
  expect(unchanged()).toBeTruthy();
  change("영어 번역", "knocked");
  expect(unchanged()).toBeNull();

  // AI가 새 뜻을 보고 같은 번역을 골랐으면 다시 만들라고 하지 않는다.
  change("영어 번역", "killed");
  expect(unchanged()).toBeTruthy();
  onPreview = () =>
    Promise.resolve(previewed("killed", { en: "killed" }, "처치했다"));
  makePreview();
  await waitFor(() => expect(status()).toContain("번역을 만들었어요"));
  expect(unchanged()).toBeNull();
  expect(screen.getByText("지금 뜻: 처치했다")).toBeTruthy();
});

test("고치기에서 뜻을 바꾸지 않았으면 보내지 않아, 그사이 다른 사람이 쓴 뜻을 남긴다", async () => {
  items = [term("killed")];
  onSave = () => Promise.resolve(Response.json(term("knocked")));
  reopen();
  await startEditing();
  change("영어 번역", "knocked");
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).not.toHaveProperty("meaning");
});

test("충돌 뒤 다시 저장해도 손대지 않은 뜻은 보내지 않고, 그사이 지워진 용어면 뜻까지 새로 등록한다", async () => {
  items = [term("killed")];
  reopen();
  await startEditing();
  change("영어 번역", "finish him");
  items = [{ ...term("knocked"), meaning: "기절시켰다" }];
  onSave = conflict;
  submit();
  await screen.findByText("지금 뜻: 기절시켰다");
  onSave = () => Promise.resolve(Response.json(term("finish him")));
  submit();
  await waitFor(() => expect(status()).toContain("저장했어요"));
  expect(saves()[1]).not.toHaveProperty("meaning");

  await startEditing();
  items = [];
  onSave = conflict;
  submit();
  await screen.findByLabelText("한국어 용어");
  onSave = () => Promise.resolve(Response.json(term("knocked")));
  submit();
  await waitFor(() => expect(saves()).toHaveLength(4));
  expect(saves()[3]).toMatchObject({ meaning: "기절시켰다" });
});

test("고치기에서 뜻을 지우면 지운다고 보내고, 새로 적을 때 비운 뜻은 보내지 않는다", async () => {
  items = [{ ...term("killed"), meaning: "처치했다" }];
  onSave = () => Promise.resolve(Response.json(term("killed")));
  reopen();
  await startEditing();
  change("뜻", " ");
  expect(screen.getByText(/영어 번역은 그대로예요/)).toBeTruthy();
  submit();
  await waitFor(() => expect(status()).toContain("저장했어요"));
  expect(saves()[0]).toMatchObject({ meaning: "" });

  // 새로 적는 칸은 처음부터 비어 있다. 지운 것으로 보내면 다른 사람이 쓴 뜻이 사라진다.
  click("추가");
  change("한국어 용어", "확킬");
  expect(screen.getByText("지금 뜻: 처치했다")).toBeTruthy();
  change("영어 번역", "finish him");
  submit();
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()[1]).not.toHaveProperty("meaning");
});

test("번역을 만드는 동안에는 그 용어를 지우거나 저장할 수 없다", async () => {
  items = [term("camping")];
  reopen();
  await startEditing();
  change("뜻", "마무리");
  let finish: (response: Response) => void = () => {};
  onPreview = () => new Promise((resolve) => (finish = resolve));
  makePreview();
  await screen.findByRole("button", { name: "만드는 중" });
  // 먼저 지우면, 지우기 전에 읽은 번역이 뒤늦게 와서 다시 비교하게 된다.
  for (const name of ["확킬 삭제", "저장"])
    expect(screen.getByRole("button", { name })).toHaveProperty(
      "disabled",
      true,
    );
  finish(previewed("finish him", { en: "camping" }));
  await waitFor(() => expect(field("영어 번역").value).toBe("finish him"));
});

test("기다리는 동안 직접 적은 번역은 늦게 온 번역으로 덮지 않는다", async () => {
  let finish: (response: Response) => void = () => {};
  onPreview = () => new Promise((resolve) => (finish = resolve));
  await writeMeaning("확킬", "마무리");
  makePreview();
  await screen.findByRole("button", { name: "만드는 중" });
  change("영어 번역", "finish him");
  finish(previewed("finish the knock", {}));
  await screen.findByRole("button", { name: "번역 만들기" });
  expect(field("영어 번역").value).toBe("finish him");
  expect(status()).toBe("");
});

test("번역을 만드는 동안 칸을 닫고 다른 용어를 열면, 늦게 온 번역을 넣지 않는다", async () => {
  items = [
    { ...term("camping"), meaning: "마무리" },
    { ...term("holding"), term_id: "t_2", source_text: "존버" },
  ];
  reopen();
  await startEditing();
  let finish: (response: Response) => void = () => {};
  onPreview = () => new Promise((resolve) => (finish = resolve));
  makePreview();
  await screen.findByRole("button", { name: "만드는 중" });
  await startEditing("존버");
  finish(previewed("finish him", { en: "camping" }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(field("영어 번역").value).toBe("holding");
});

test("번역을 만드는 동안 칸을 닫고 같은 용어를 다시 열어도, 늦게 온 번역을 넣지 않는다", async () => {
  items = [{ ...term("camping"), meaning: "마무리" }];
  reopen();
  await startEditing();
  let finish: (response: Response) => void = () => {};
  onPreview = () => new Promise((resolve) => (finish = resolve));
  makePreview();
  await screen.findByRole("button", { name: "만드는 중" });
  click("취소");
  await startEditing();
  finish(previewed("finish him", { en: "camping" }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(field("영어 번역").value).toBe("camping");
});

test("번역을 만든 뒤 저장하지 않고 지워도 그 용어만 지운다", async () => {
  items = [{ ...term("camping"), meaning: "마무리" }];
  reopen();
  await startEditing();
  onPreview = () => Promise.resolve(previewed("finish him", { en: "camping" }));
  makePreview();
  await waitFor(() => expect(field("영어 번역").value).toBe("finish him"));
  onDelete = () => {
    items = [];
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  click("확킬 삭제");
  await screen.findByText("아직 고친 용어가 없어요.");
  expect(saves()).toEqual([]);
});

test("고치는 사이 다른 사람이 지우고 새로 등록한 용어는 지우지 못한다", async () => {
  items = [term("camping")];
  const client = reopen();
  await startEditing();
  items = [{ ...term("holding"), term_id: "t_9" }];
  await client.invalidateQueries({ queryKey: roomTermsKey("r_7") });
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "확킬 삭제" })).toBeNull(),
  );
  expect(field("영어 번역").value).toBe("camping");

  // 지금 번역을 보여 준 뒤에는 그 용어를 지울 수 있다.
  onSave = conflict;
  submit();
  await screen.findByText("지금 번역: holding");
  onDelete = () => {
    items = [];
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  click("확킬 삭제");
  await screen.findByText("아직 고친 용어가 없어요.");
  expect(
    server.mock.calls.find(([, init]) => init.method === "DELETE")![0],
  ).toBe(path + "/t_9");
});

test("기본 용어를 고치는 사이 다른 사람이 방에 등록해도, 적던 칸에서 이어 적는다", async () => {
  defaults = defaultTerms;
  const client = reopen();
  await startEditing("뚝배기");
  field("영어 번역").focus();
  change("영어 번역", "my li");
  items = [{ ...term("pot"), source_text: "뚝배기" }];
  await client.invalidateQueries({ queryKey: roomTermsKey("r_7") });
  await screen.findByRole("heading", { name: "이 방 1" });
  expect(field("영어 번역").value).toBe("my li");
  expect(document.activeElement).toBe(field("영어 번역"));
  // 보지 못한 다른 사람의 용어를 지우는 버튼은 보여 주지 않는다.
  expect(screen.queryByRole("button", { name: "뚝배기 되돌리기" })).toBeNull();
});

test("찾은 용어를 고치는 사이 번역이 바뀌어 찾던 말과 맞지 않아도, 적던 칸은 남는다", async () => {
  items = [term("camping")];
  const client = reopen();
  await screen.findByRole("button", { name: "확킬 고치기" });
  search("camping");
  await startEditing();
  change("영어 번역", "mine");
  items = [term("different")];
  await client.invalidateQueries({ queryKey: roomTermsKey("r_7") });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(field("영어 번역").value).toBe("mine");
  click("취소");
  screen.getByText("맞는 용어가 없어요");
});

test("새 용어 칸으로 옮긴 뒤 용어를 바꾸면, 전의 용어가 다시 생겨도 그 줄에 붙지 않는다", async () => {
  items = [term("camping")];
  const client = reopen();
  await startEditing();
  items = [];
  await client.invalidateQueries({ queryKey: roomTermsKey("r_7") });
  await screen.findByLabelText("한국어 용어");
  change("한국어 용어", "존버");
  items = [term("camping")];
  await client.invalidateQueries({ queryKey: roomTermsKey("r_7") });
  await screen.findByRole("button", { name: "확킬 고치기" });
  expect(field("한국어 용어").value).toBe("존버");
  expect(row("확킬").getAttribute("aria-expanded")).toBe("false");
});

test("용어를 지우면 목록에서 사라지고, 고치던 칸도 닫힌다", async () => {
  items = [term("finish him")];
  reopen();
  await startEditing();
  onDelete = () => {
    items = [];
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  click("확킬 삭제");
  await screen.findByText("아직 고친 용어가 없어요.");
  expect(status()).toContain("지웠어요");
  expect(screen.queryByLabelText("영어 번역")).toBeNull();
  const [url, init] = server.mock.calls.find(
    ([, sent]) => sent.method === "DELETE",
  )!;
  expect(url).toBe(path + "/t_1");
  expect(new Headers(init.headers).get("Authorization")).toBe("Bearer token");
});

test("저장, 취소, 삭제로 누른 버튼이 사라져도 키보드 위치는 그 용어나 추가 버튼에 남는다", async () => {
  const press = (name: string) => {
    screen.getByRole("button", { name }).focus();
    click(name);
  };
  onSave = () => {
    items = [term("finish him")];
    return Promise.resolve(Response.json(items[0], { status: 201 }));
  };
  onDelete = () => {
    items = [];
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  await write("확킬", "finish him");
  press("저장");
  await waitFor(() => expect(status()).toContain("저장했어요"));
  expect(document.activeElement).toBe(row("확킬"));

  press("확킬 고치기");
  expect(document.activeElement).toBe(field("뜻"));
  press("취소");
  expect(document.activeElement).toBe(row("확킬"));

  press("확킬 고치기");
  press("확킬 삭제");
  await waitFor(() => expect(status()).toContain("지웠어요"));
  const add = screen.getByRole("button", { name: "추가" });
  expect(document.activeElement).toBe(add);

  press("추가");
  expect(document.activeElement).toBe(field("한국어 용어"));
  press("취소");
  expect(document.activeElement).toBe(add);
});

test("지우는 동안에는 적던 내용과 다른 용어를 바꿀 수 없다", async () => {
  items = [
    term("finish him"),
    { ...term("holding"), term_id: "t_2", source_text: "존버" },
  ];
  reopen();
  await startEditing();
  let finish: (response: Response) => void = () => {};
  onDelete = () => new Promise((resolve) => (finish = resolve));
  click("확킬 삭제");
  await waitFor(() => expect(field("영어 번역").readOnly).toBe(true));
  expect(field("용어 찾기").readOnly).toBe(true);
  fireEvent.click(row("존버"));
  expect(row("확킬").getAttribute("aria-expanded")).toBe("true");

  items = items.slice(1);
  finish(new Response(null, { status: 204 }));
  await waitFor(() => expect(words()).toEqual(["존버"]));
});

test("지울 권한이 없으면 이유를 알리고 용어를 남긴다", async () => {
  items = [term("finish him")];
  reopen();
  onDelete = refuse("FORBIDDEN", 403);
  await startEditing();
  click("확킬 삭제");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "등록한 사람이나 방장만",
  );
  expect(words()).toEqual(["확킬"]);
});

test("이미 고친 용어를 다시 적으면 지금 번역을 보여 주고 그 값과 비교한다", async () => {
  items = [term("camping")];
  reopen();
  await screen.findByRole("button", { name: "확킬 고치기" });
  click("추가");
  change("한국어 용어", " 확 킬 ");
  expect(screen.getByText("지금 번역: camping")).toBeTruthy();

  onSave = () => Promise.resolve(Response.json(term("holding")));
  change("영어 번역", "holding");
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ old_translations: { en: "camping" } });
});

test("고치는 사이 다른 사람이 지운 용어는 적던 내용 그대로 새 용어 칸으로 옮긴다", async () => {
  items = [term("camping")];
  const client = reopen();
  await startEditing();
  expect(screen.queryByLabelText("한국어 용어")).toBeNull();
  change("영어 번역", "holding");

  items = [];
  await client.invalidateQueries({ queryKey: roomTermsKey("r_7") });
  expect((await screen.findByLabelText("한국어 용어")).closest("form")).toBe(
    screen.getByRole("form", { name: "새 용어" }),
  );
  expect(field("한국어 용어").value).toBe("확킬");
  expect(field("영어 번역").value).toBe("holding");

  onSave = conflict;
  submit();
  expect((await screen.findByRole("alert")).textContent).toContain("지웠어요");
  onSave = () => Promise.resolve(Response.json(term("holding")));
  submit();
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()[1]).toMatchObject({ old_translations: {} });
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
  for (const name of ["한국어 용어", "뜻", "영어 번역", "용어 찾기"])
    expect(field(name).readOnly).toBe(true);
  for (const language of screen.getAllByRole<HTMLInputElement>("radio"))
    expect(language.disabled).toBe(true);
});

test("영어로 말하는 참여자는 영어 용어를 한국어 번역으로 등록한다", async () => {
  reopen("en");
  await startAdding();
  onSave = () =>
    Promise.resolve(Response.json(term("finish him"), { status: 201 }));
  change("영어 용어", "one shot");
  change("한국어 번역", "딸피");
  submit();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toEqual({
    source_text: "one shot",
    source_lang: "en",
    translations: { ko: "딸피" },
    old_translations: {},
    game: "pubg",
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

test("같은 글자의 다른 언어 용어는 따로 고치고 지운다", async () => {
  const korean = { ...term("good game"), source_text: "GG" };
  const english = {
    ...korean,
    term_id: "t_2",
    source_lang: "en",
    translations: { ko: "수고", en: "" },
  };
  items = [korean, english];
  reopen();
  await startEditing("수고");
  expect(field("한국어 번역").value).toBe("수고");
  onDelete = () => {
    items = [korean];
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  click("GG 삭제");
  await waitFor(() => expect(words()).toEqual(["GG"]));
  expect(
    server.mock.calls.find(([, init]) => init.method === "DELETE")![0],
  ).toBe(path + "/t_2");
  expect(screen.getByText("good game")).toBeTruthy();
});

test("방의 게임과 맵으로 기본 용어를 한 번만 읽고, 방에서 고친 용어는 방 묶음에만 보여 준다", async () => {
  defaults = defaultTerms;
  await screen.findByText("아직 고친 용어가 없어요.");
  items = [{ ...term("lid"), source_text: "뚝 배기" }];
  server.mockClear();
  reopen("ko", "erangel");
  await screen.findByRole("heading", { name: "이 방 1" });
  const asked = () =>
    server.mock.calls.filter(([url]) => url.startsWith("/api/v1/glossary"));
  expect(asked().map(([url]) => url)).toEqual([
    "/api/v1/glossary?game=pubg&map=erangel",
  ]);
  expect(screen.getByRole("heading", { name: "배틀그라운드 1" })).toBeTruthy();
  expect(words()).toEqual(["뚝 배기", "개피"]);

  search("뚝배기");
  search("");
  expect(asked()).toHaveLength(1);
});

test("기본 용어는 내가 쓰는 언어의 번역만 보여 주고, 다른 언어로도 찾는다", async () => {
  defaults = defaultTerms;
  reopen("zh");
  await screen.findByText("头盔");
  expect(screen.queryByText(/helmet/)).toBeNull();
  search("HELMET");
  expect(words()).toEqual(["뚝배기"]);
  // 보이지 않는 번역과 같은 말도 이미 있는 용어다.
  click("추가");
  expect(field("한국어 용어").value).toBe("");

  // 내 언어의 번역이 없으면 있는 번역을 보여 준다.
  reopen("ja");
  await screen.findByText("helmet · 头盔");
});

test("기본 용어를 처음 고치면 보이던 번역과 비교하고, 뜻도 방에 함께 등록한다", async () => {
  defaults = defaultTerms;
  reopen();
  await startEditing("뚝배기");
  expect(field("뜻").value).toBe("머리에 쓰는 방어구");
  expect(field("영어 번역").value).toBe("helmet");
  // 방에서 고친 적이 없으면 지우거나 되돌릴 것이 없다.
  expect(screen.queryByRole("button", { name: /삭제|되돌리기/ })).toBeNull();
  change("영어 번역", "lid");
  const saved = {
    ...term("lid"),
    source_text: "뚝배기",
    meaning: "머리에 쓰는 방어구",
  };
  onSave = () => {
    items = [saved];
    return Promise.resolve(Response.json(saved, { status: 201 }));
  };
  submit();
  await screen.findByRole("heading", { name: "이 방 1" });
  expect(saves()).toEqual([
    {
      source_text: "뚝배기",
      source_lang: "ko",
      meaning: "머리에 쓰는 방어구",
      translations: { en: "lid" },
      old_translations: { en: "helmet", zh: "头盔" },
      game: "pubg",
    },
  ]);

  // 지우면 기본 번역으로 돌아간다.
  await startEditing("뚝배기");
  expect(screen.getByTitle("helmet").textContent).toBe("기본 번역 helmet");
  onDelete = () => {
    items = [];
    return Promise.resolve(new Response(null, { status: 204 }));
  };
  click("뚝배기 되돌리기");
  await screen.findByText("helmet");
  expect(screen.getByRole("heading", { name: "이 방 0" })).toBeTruthy();
  expect(document.activeElement).toBe(row("뚝배기"));
});

test("기본 용어를 고치는 사이 다른 사람이 먼저 고쳤으면, 그 번역을 보여 준다", async () => {
  defaults = defaultTerms;
  reopen();
  await startEditing("뚝배기");
  change("영어 번역", "lid");
  items = [{ ...term("pot"), source_text: "뚝배기", meaning: "냄비" }];
  onSave = conflict;
  submit();
  await screen.findByText("지금 번역: pot");
  expect(field("영어 번역").value).toBe("lid");
  submit();
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()[1]).toMatchObject({ old_translations: { en: "pot" } });
  // 손대지 않은 뜻은 보내지 않아 다른 사람이 쓴 뜻을 남긴다.
  expect(saves()[1]).not.toHaveProperty("meaning");
});

test("기본 용어를 읽지 못해도 방 용어는 고칠 수 있고, 다시 불러올 수 있다", async () => {
  await screen.findByText("아직 고친 용어가 없어요.");
  items = [term("finish him")];
  defaults = { items: [{ source_text: "" }] };
  reopen();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "게임 기본 용어를 불러오지 못했어요",
  );
  expect(words()).toEqual(["확킬"]);
  defaults = defaultTerms;
  click("다시 불러오기");
  await screen.findByRole("heading", { name: "배틀그라운드 2" });
  expect(screen.queryByRole("alert")).toBeNull();
});

test("줄을 누르면 고르고, 고른 줄을 한 번 더 누르면 펼치고, 펼친 줄을 누르면 접는다", async () => {
  defaults = defaultTerms;
  reopen();
  await screen.findByRole("heading", { name: "배틀그라운드 2" });
  const state = () => [
    row("뚝배기").getAttribute("aria-pressed"),
    row("뚝배기").getAttribute("aria-expanded"),
  ];
  expect(state()).toEqual(["false", "false"]);
  fireEvent.click(row("뚝배기"));
  expect(state()).toEqual(["true", "false"]);
  fireEvent.click(row("뚝배기"));
  expect(state()).toEqual(["true", "true"]);
  fireEvent.click(row("뚝배기"));
  expect(state()).toEqual(["true", "false"]);

  // 다른 줄을 누르면 펼친 줄은 접히고, 그 줄은 고르기만 한다.
  fireEvent.click(row("뚝배기"));
  fireEvent.click(row("개피"));
  expect(state()).toEqual(["false", "false"]);
  expect(row("개피").getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByLabelText("영어 번역")).toBeNull();
});

test("닫은 칸은 접히는 동안만 남고, 그동안 누르거나 적을 수 없다", async () => {
  reduceMotion(false);
  defaults = defaultTerms;
  reopen();
  await startEditing("뚝배기");
  const closed = field("영어 번역").closest("form")!;
  expect(closed.hasAttribute("inert")).toBe(false);
  await startEditing("개피");
  const forms = [...document.querySelectorAll("form")];
  expect(forms).toHaveLength(2);
  expect(forms.map((form) => form.hasAttribute("inert"))).toEqual([
    false,
    true,
  ]);
  await waitFor(() =>
    expect(document.querySelectorAll("form")).toHaveLength(1),
  );
  expect(field("한국어 번역").value).toBe("개피");
});

test("용어와 번역에서 맞은 것은 단어로, 뜻에서만 맞은 것은 뜻으로 나눠 보여 준다", async () => {
  defaults = {
    items: [
      defaultTerm("3뚝", "level 3 helmet", "가장 좋은 등급의 뚝배기"),
      defaultTerm("뚝배기", "helmet", "머리에 쓰는 방어구"),
      defaultTerm("보급", "airdrop", "하늘에서 떨어지는 상자"),
    ],
  };
  items = [{ ...term("broken pot"), source_text: "뚝배기 깨짐" }];
  reopen();
  await screen.findByRole("heading", { name: "이 방 1" });

  search(" 뚝 배기");
  expect(headings()).toEqual(["단어", "뜻"]);
  expect(words()).toEqual(["뚝배기 깨짐", "뚝배기", "3뚝"]);
  expect(screen.queryByRole("heading", { name: /이 방/ })).toBeNull();

  search("HELMET");
  expect(headings()).toEqual(["단어"]);
  expect(words()).toEqual(["뚝배기", "3뚝"]);

  search("떨어지는");
  expect(headings()).toEqual(["뜻"]);
  expect(words()).toEqual(["보급"]);

  search("  ");
  expect(screen.getByRole("heading", { name: "이 방 1" })).toBeTruthy();
});

test("맞는 용어가 없으면 찾던 말을 지우지 않고 그 자리에서 추가한다", async () => {
  await screen.findByText("아직 고친 용어가 없어요.");
  search("민수집");
  screen.getByText("맞는 용어가 없어요");
  click("‘민수집’ 추가하기");
  expect(field("용어 찾기").value).toBe("민수집");
  expect(field("한국어 용어").value).toBe("민수집");
  expect(document.activeElement).toBe(field("뜻"));
  click("취소");
  screen.getByText("맞는 용어가 없어요");

  click("‘민수집’ 추가하기");
  change("영어 번역", "Minsu's house");
  const saved = { ...term("Minsu's house"), source_text: "민수집" };
  onSave = () => {
    items = [saved];
    return Promise.resolve(Response.json(saved, { status: 201 }));
  };
  submit();
  await waitFor(() => expect(words()).toEqual(["민수집"]));
  // 저장한 용어가 찾던 말과 맞으면 찾기를 그대로 둔다.
  expect(field("용어 찾기").value).toBe("민수집");
});

test("찾던 말로 추가하다 취소하면, 칸이 접히는 동안에도 키보드 위치가 창 안에 남는다", async () => {
  reduceMotion(false);
  await screen.findByText("아직 고친 용어가 없어요.");
  search("민수집");
  click("‘민수집’ 추가하기");
  click("취소");
  expect(document.activeElement).toBe(field("용어 찾기"));
  await screen.findByText("맞는 용어가 없어요");
  expect(document.activeElement).toBe(field("용어 찾기"));
});

test("찾던 말과 다른 용어로 저장하면 찾기를 비우고 그 용어를 보여 준다", async () => {
  await screen.findByText("아직 고친 용어가 없어요.");
  search("yellow");
  click("‘yellow’ 추가하기");
  // 영어로 찾았으면 영어 용어로 시작한다.
  expect(field("영어 용어").value).toBe("yellow");
  choose("한국어");
  change("한국어 용어", "확킬");
  change("영어 번역", "finish him");
  onSave = () => {
    items = [term("finish him")];
    return Promise.resolve(Response.json(items[0], { status: 201 }));
  };
  submit();
  await screen.findByRole("heading", { name: "이 방 1" });
  expect(field("용어 찾기").value).toBe("");
  expect(row("확킬").getAttribute("aria-pressed")).toBe("true");
});

test("찾은 결과가 있을 때도 추가할 수 있고, 이미 있는 말은 새 용어에 채우지 않는다", async () => {
  defaults = defaultTerms;
  reopen();
  await screen.findByRole("heading", { name: "배틀그라운드 2" });
  search("뚝");
  click("추가");
  expect(field("한국어 용어").value).toBe("뚝");
  search("뚝배기");
  expect(screen.queryByLabelText("한국어 용어")).toBeNull();
  click("추가");
  expect(field("한국어 용어").value).toBe("");
});

const manyDefaults = () => ({
  items: [
    defaultTerm("2뚝", "level 2 helmet"),
    defaultTerm("뚝배기", "helmet"),
    defaultTerm("딸피", "low"),
    defaultTerm("각", "angle"),
    defaultTerm("까다", "break"),
    defaultTerm("보급", "airdrop"),
    defaultTerm("빼다", "pull back"),
    defaultTerm("자기장", "zone"),
    defaultTerm("존버", "camp"),
    defaultTerm("치킨", "chicken dinner"),
  ],
});

test("용어가 많으면 첫 글자로 나누고, 된소리는 예사소리에, 숫자는 맨 뒤에 둔다", async () => {
  defaults = manyDefaults();
  items = [term("finish him")];
  reopen();
  await screen.findByRole("heading", { name: "배틀그라운드 10" });
  // 방 용어는 적어서 제목을 붙이지 않는다.
  expect(headings()).toEqual(["ㄱ", "ㄷ", "ㅂ", "ㅈ", "ㅊ", "#"]);
  expect(words().slice(1, 5)).toEqual(["각", "까다", "딸피", "뚝배기"]);
  expect(words().at(-1)).toBe("2뚝");

  const rail = within(
    screen.getByRole("navigation", { name: "첫 글자로 건너뛰기" }),
  );
  expect(rail.getAllByRole("button").map((b) => b.textContent)).toEqual([
    "방",
    "ㅎ",
    "게임",
    "ㄱ",
    "ㄷ",
    "ㅂ",
    "ㅈ",
    "ㅊ",
    "#",
  ]);
  fireEvent.click(rail.getByRole("button", { name: "게임 용어 ㅂ부터" }));
  expect(
    rail
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-current"))
      .map((b) => b.textContent),
  ).toEqual(["게임", "ㅂ"]);

  // 찾는 동안에는 건너뛸 묶음이 없다.
  search("뚝");
  expect(screen.queryByRole("navigation")).toBeNull();
});

test("영어로 말하는 참여자에게는 영어를 먼저, ABC순으로 보여 준다", async () => {
  defaults = manyDefaults();
  reopen("en");
  await screen.findByRole("heading", { name: "배틀그라운드 10" });
  expect(words().slice(0, 3)).toEqual(["airdrop", "angle", "break"]);
  expect(headings()).toEqual(["A", "B", "C", "H", "L", "P", "Z"]);
  await startEditing("airdrop");
  // 앞에 보이는 말이 번역이어도 어떤 용어를 고치는지 알 수 있다.
  expect(within(row("airdrop")).getByText("보급")).toBeTruthy();
  expect(field("영어 번역").value).toBe("airdrop");
});

test("별명 태그를 고르면 사람만 찾아 고르고, 번역은 서버가 닉네임으로 채운다", async () => {
  const person = (participantId: string, number: number, nickname: string) => ({
    participantId,
    number,
    nickname,
    speakLang: "ko" as const,
  });
  useRoomSession.setState({
    participants: {
      p_1: person("p_1", 1, "나"),
      p_2: person("p_2", 2, "Alex"),
      p_3: person("p_3", 3, "밤티"),
      p_4: person("p_4", 4, "밤티"),
    },
  });
  try {
    const saved = {
      ...term(""),
      source_text: "찬영",
      translations: { en: "Alex", ja: "Alex", zh: "Alex" },
      alias_of: "Alex",
      all_games: true,
    };
    onSave = () => {
      items = [saved];
      return Promise.resolve(Response.json(saved));
    };
    await startAdding();
    change("한국어 용어", "찬영");
    change("영어 번역", "Chan-young");
    const tag = (name: string) =>
      screen.getByRole<HTMLInputElement>("radio", { name });
    const owner = () =>
      screen.getByRole<HTMLInputElement>("combobox", { name: "누구의 별명" });
    const found = () =>
      screen.queryAllByRole("option").map((it) => it.textContent);
    expect(tag("단어").checked).toBe(true);
    fireEvent.click(tag("별명"));
    expect(screen.queryByLabelText("영어 번역")).toBeNull();
    // 잘못 눌렀다가 돌아와도 적던 번역은 남는다.
    fireEvent.click(tag("단어"));
    expect(field("영어 번역").value).toBe("Chan-young");
    fireEvent.click(tag("별명"));
    submit();
    expect(screen.getByText("누구인지 골라 주세요.")).toBeTruthy();
    expect(saves()).toHaveLength(0);

    // 검색칸을 누르면 방에 있는 사람이 모두 나온다. 닉네임이 같은 두 사람은 번호로 가린다.
    expect(found()).toEqual([]);
    fireEvent.click(owner());
    expect(found()).toEqual(["나나", "AAlex", "밤3번 밤티", "밤4번 밤티"]);
    // “밤티”를 치는 사이에도 목록이 비지 않는다.
    for (const text of ["ㅂ", "바", "밤", "밤ㅌ", "밤티"]) {
      fireEvent.change(owner(), { target: { value: text } });
      expect(found()).toEqual(["밤3번 밤티", "밤4번 밤티"]);
    }
    fireEvent.change(owner(), { target: { value: "없는 사람" } });
    expect(screen.getByText("찾는 사람이 없어요.")).toBeTruthy();
    // 고르지 않고 엔터를 눌러도 저장하지 않는다.
    fireEvent.keyDown(owner(), { key: "Enter" });
    expect(owner().value).toBe("없는 사람");
    fireEvent.change(owner(), { target: { value: "al" } });
    fireEvent.keyDown(owner(), { key: "Enter" });
    expect(owner().value).toBe("Alex");
    expect(found()).toEqual([]);
    submit();
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]).toMatchObject(aliasRequest);

    const row = (await screen.findByText("찬영")).closest("li")!;
    expect(row.textContent).toBe("찬영Alex별명");
    fireEvent.click(within(row).getByRole("button", { name: "찬영 고치기" }));
    // 지금 방의 Alex는 별명을 등록할 때의 Alex와 다른 사람일 수 있다.
    expect(screen.getByText("지금은 Alex의 별명이에요.")).toBeTruthy();
    expect(owner().value).toBe("");
    submit();
    expect(saves()).toHaveLength(1);

    // 별명을 용어로 바꿀 때 닉네임을 번역으로 이어 쓰지 않는다.
    fireEvent.click(tag("단어"));
    expect(field("영어 번역").value).toBe("");
    expect(screen.getByText("지금은 Alex의 별명이에요.")).toBeTruthy();
    change("뜻", "칭찬");
    expect(screen.queryByText(/번역은 그대로예요/)).toBeNull();
    onPreview = () =>
      Promise.resolve(previewed("compliment", saved.translations));
    fireEvent.click(screen.getByRole("button", { name: "번역 만들기" }));
    await waitFor(() => expect(field("영어 번역").value).toBe("compliment"));
    fireEvent.click(screen.getByRole("radio", { name: "日本語" }));
    expect(field("일본어 번역").value).toBe("");
    fireEvent.click(screen.getByRole("radio", { name: "English" }));
    change("영어 번역", "praise");
    submit();
    await waitFor(() => expect(saves()).toHaveLength(2));
    expect(saves()[1]).toMatchObject({
      source_text: "찬영",
      translations: { en: "praise" },
      old_translations: saved.translations,
    });
    expect(saves()[1]).not.toHaveProperty("alias_participant_id");
  } finally {
    useRoomSession.setState({ participants: {} });
  }
});
