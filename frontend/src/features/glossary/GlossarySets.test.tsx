import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import meFixture from "../../../../contracts/account/me.response.json";
import createRequest from "../../../../contracts/glossary/set.create.request.json";
import loadRequest from "../../../../contracts/glossary/set.load.request.json";
import loadResponse from "../../../../contracts/glossary/set.load.response.json";
import setTerms from "../../../../contracts/glossary/set.terms.response.json";
import setsFixture from "../../../../contracts/glossary/sets.response.json";
import { setGuest, setMember } from "../account/account";
import { fetchMe } from "../account/accountApi";
import { RoomGlossary } from "./RoomGlossary";

const room = "/api/v1/rooms/r_7";
const sets = "/api/v1/glossary-sets";
const [shared, mine] = setsFixture.items;
const term = {
  term_id: "t_1",
  source_text: "뒷집",
  source_lang: "ko",
  meaning: null,
  translations: { en: "back house" },
  alias_of: null,
  all_games: false,
  created_by: "p_1",
};
// 서버가 들고 있는 값과, 바꾸는 요청에 돌려줄 응답
let terms: unknown[];
let list: unknown;
let answer: () => Response | Promise<Response>;
let contents: () => Response;
const server = vi.fn(async (url: string, init: RequestInit = {}) => {
  if (init.method && init.method !== "GET") return answer();
  if (url === sets) return Response.json(list);
  if (url.startsWith(sets + "/")) return contents();
  return Response.json({ items: url === room + "/glossary" ? terms : [] });
});
const sent = (method: string) =>
  server.mock.calls
    .filter(([, init]) => init?.method === method)
    .map(([url, init]) => ({
      url,
      body: init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined,
      headers: init?.headers as Record<string, string> | undefined,
    }));
const reads = (url: string) =>
  server.mock.calls.filter(
    ([asked, init]) => asked === url && (init?.method ?? "GET") === "GET",
  ).length;
const refuse = (code: string, status: number) => () =>
  Response.json({ code }, { status });

beforeEach(async () => {
  terms = [term];
  list = setsFixture;
  contents = () => Response.json(setTerms);
  server.mockClear();
  vi.stubGlobal("fetch", async () => Response.json(meFixture));
  setMember(await fetchMe());
  vi.stubGlobal("fetch", server);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
});
afterEach(() => {
  cleanup();
  setGuest();
  vi.unstubAllGlobals();
});

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const status = () => screen.getByRole("status").textContent;
async function open(host = true) {
  const client = new QueryClient();
  const at = (game: string) => (
    <QueryClientProvider client={client}>
      <RoomGlossary
        session={{ roomId: "r_7", roomToken: "token" }}
        speakLang="ko"
        game={game}
        map={null}
        host={host}
      />
    </QueryClientProvider>
  );
  const { rerender } = render(at("valorant"));
  if (terms.length) await screen.findByText("뒷집");
  else await screen.findByText("아직 고친 용어가 없어요.");
  click("저장·불러오기");
  return { play: (game: string) => rerender(at(game)) };
}

test("불러오면 넣은 수, 그대로 둔 수, 숨긴 수를 알리고 방 용어를 다시 읽는다", async () => {
  answer = () => Response.json(loadResponse);
  await open();
  await screen.findByText(shared.name);
  expect(
    screen.getByText("치킨 헌터스 서버 · 배틀그라운드 · 용어 12개"),
  ).toBeDefined();
  expect(screen.getByText("내 용어집 · 용어 3개")).toBeDefined();

  click(shared.name + " 불러오기");
  await waitFor(() =>
    expect(status()).toBe(
      "9개를 불러왔어요. 다음 말부터 써요. 2개는 방의 게임을 배틀그라운드로 바꾸면 보여요. 1개는 이 방에 이미 있어서 그대로 뒀어요.",
    ),
  );
  expect(sent("POST")).toEqual([
    {
      url: room + "/glossary-sets",
      body: loadRequest,
      headers: expect.objectContaining({ Authorization: "Bearer token" }),
    },
  ]);
  await waitFor(() => expect(reads(room + "/glossary")).toBe(2));
});

test("모두 방에 있던 용어면 불러왔다고 하지 않는다", async () => {
  answer = () => Response.json({ added: 0, kept: 3, hidden: 0 });
  await open();
  await screen.findByText(mine.name);
  click(mine.name + " 불러오기");
  await waitFor(() =>
    expect(status()).toBe("모두 이 방에 이미 있는 용어라 그대로 뒀어요."),
  );
});

test("내 용어집이나 저장 권한이 있는 서버를 골라 저장하고 목록을 다시 읽는다", async () => {
  answer = () => Response.json(shared, { status: 201 });
  await open();
  const places = await screen.findByLabelText<HTMLSelectElement>("저장할 곳");
  await waitFor(() =>
    expect([...places.options].map((option) => option.text)).toEqual([
      "내 용어집",
      "새벽 스크림 서버",
    ]),
  );
  // 이름을 적기 전에는 보내지 않는다.
  click("저장");
  expect(sent("POST")).toEqual([]);

  const name = screen.getByLabelText<HTMLInputElement>("용어집 이름");
  fireEvent.change(name, { target: { value: " " + createRequest.name + " " } });
  fireEvent.change(places, { target: { value: "s_2" } });
  click("저장");
  await waitFor(() =>
    expect(status()).toBe("‘우리 팀 콜’ 용어집으로 저장했어요."),
  );
  expect(name.value).toBe("");
  expect(sent("POST").map(({ url, body }) => [url, body])).toEqual([
    [sets, { ...createRequest, server_id: "s_2", game: "valorant" }],
  ]);
  await waitFor(() => expect(reads(sets)).toBe(2));
});

test("저장하는 사이 서버 권한을 잃으면 이유를 알리고 내 용어집으로 돌아간다", async () => {
  answer = () => {
    list = { ...setsFixture, save_to: [] };
    return refuse("FORBIDDEN", 403)();
  };
  await open();
  const places = await screen.findByLabelText<HTMLSelectElement>("저장할 곳");
  await screen.findByText("새벽 스크림 서버");
  fireEvent.change(screen.getByLabelText("용어집 이름"), {
    target: { value: "우리 팀 콜" },
  });
  fireEvent.change(places, { target: { value: "s_2" } });
  click("저장");
  expect((await screen.findByRole("alert")).textContent).toBe(
    "이 서버에 용어집을 저장할 권한이 없어요.",
  );
  await waitFor(() => expect(places.options).toHaveLength(1));
  expect(places.value).toBe("");
  expect(screen.getByLabelText<HTMLInputElement>("용어집 이름").value).toBe(
    "우리 팀 콜",
  );
});

test("화면을 연 사이 게임이 바뀌었으면 한 번 알린 뒤에 새 게임의 용어로 저장한다", async () => {
  answer = refuse("ROOM_GAME_CHANGED", 409);
  const { play } = await open();
  fireEvent.change(await screen.findByLabelText("용어집 이름"), {
    target: { value: "발로란트 콜" },
  });
  play("pubg");
  click("저장");
  await screen.findByRole("alert");
  answer = () => Response.json(mine, { status: 201 });
  click("저장");
  await waitFor(() => expect(status()).toContain("저장했어요"));
  expect(sent("POST").map(({ body }) => body)).toEqual([
    expect.objectContaining({ game: "valorant" }),
    expect.objectContaining({ game: "pubg" }),
  ]);
});

test("다른 이유로 저장하지 못한 사이 게임이 바뀌었으면 알리기 전에는 새 게임의 용어로 저장하지 않는다", async () => {
  answer = refuse("INTERNAL_ERROR", 500);
  const { play } = await open();
  fireEvent.change(await screen.findByLabelText("용어집 이름"), {
    target: { value: "발로란트 콜" },
  });
  play("pubg");
  click("저장");
  await screen.findByRole("alert");
  click("저장");
  await waitFor(() => expect(sent("POST")).toHaveLength(2));
  expect(sent("POST").map(({ body }) => body)).toEqual([
    expect.objectContaining({ game: "valorant" }),
    expect.objectContaining({ game: "valorant" }),
  ]);
});

test("방장이 아니고 지울 권한이 없어도 이름을 누르면 안의 용어를 본다", async () => {
  await open(false);
  await screen.findByText(shared.name);
  const url = sets + "/" + shared.glossary_set_id;
  expect(reads(url)).toBe(0);

  click(shared.name);
  const words = await screen.findByRole("list", {
    name: shared.name + "의 용어",
  });
  expect([...words.children].map((word) => word.textContent)).toEqual([
    "개피one shot체력이 거의 없음",
    "뒷집back house",
    "찬영Alex별명",
  ]);
  click(shared.name);
  expect(screen.queryByText("one shot")).toBeNull();
  expect(reads(url)).toBe(1);

  // 접어 둔 사이 지워졌으면 전에 읽은 용어를 보여 주지 않는다.
  contents = refuse("NOT_FOUND", 404);
  await new Promise((done) => setTimeout(done));
  click(shared.name);
  expect(screen.queryByText("one shot")).toBeNull();
  await screen.findByRole("alert");
  expect(screen.queryByText("one shot")).toBeNull();
});

test("안의 용어를 읽지 못하면 알리고 다시 읽을 수 있다", async () => {
  contents = refuse("NOT_FOUND", 404);
  await open();
  await screen.findByText(shared.name);
  click(shared.name);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "용어를 읽지 못했어요.",
  );
  contents = () => Response.json(setTerms);
  click("다시 읽기");
  expect(await screen.findByText("one shot")).toBeDefined();
});

test("방장이 아니면 불러오기 없이 저장만 한다", async () => {
  await open(false);
  await screen.findByText(mine.name);
  expect(screen.queryByRole("button", { name: /불러오기$/ })).toBeNull();
  expect(screen.getByText("불러오기는 방장만 할 수 있어요.")).toBeDefined();
  expect(screen.getByRole("button", { name: "저장" })).toBeDefined();
});

test("지울 수 있는 용어집만 한 번 더 확인하고 지운다", async () => {
  answer = () => {
    list = { ...setsFixture, items: [shared] };
    return new Response(null, { status: 204 });
  };
  await open();
  await screen.findByText(mine.name);
  expect(
    screen.queryByRole("button", { name: shared.name + " 삭제" }),
  ).toBeNull();
  click(mine.name + " 삭제");
  expect(sent("DELETE")).toEqual([]);
  click(mine.name + " 정말 삭제");
  await waitFor(() => expect(screen.queryByText(mine.name)).toBeNull());
  expect(sent("DELETE").map(({ url }) => url)).toEqual([
    sets + "/" + mine.glossary_set_id,
  ]);
  expect(status()).toBe(
    "용어집을 지웠어요. 이미 불러온 방의 용어는 그대로예요.",
  );
});

test("누른 버튼이 지운 줄과 함께 사라져도 키보드 위치가 창 안에 남는다", async () => {
  answer = () => {
    list = { ...setsFixture, items: [shared] };
    return new Response(null, { status: 204 });
  };
  await open(false);
  await screen.findByText(mine.name);
  click(mine.name + " 삭제");
  screen.getByRole("button", { name: mine.name + " 정말 삭제" }).focus();
  click(mine.name + " 정말 삭제");
  await waitFor(() => expect(screen.queryByText(mine.name)).toBeNull());
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "용어 목록" }),
    ),
  );
});

test.each([
  ["FORBIDDEN", 403, "방 연결이 끝났어요. 초대 코드로 다시 들어와 주세요."],
  [
    "ROOM_GAME_CHANGED",
    409,
    "방의 게임이 바뀌어 저장하지 않았어요. 지금 게임의 용어로 저장하려면 다시 저장해 주세요.",
  ],
])(
  "내 용어집에 저장하지 못하면 %s의 이유를 알린다",
  async (code, httpStatus, message) => {
    answer = refuse(code, httpStatus);
    await open();
    fireEvent.change(await screen.findByLabelText("용어집 이름"), {
      target: { value: "우리 팀 콜" },
    });
    click("저장");
    expect((await screen.findByRole("alert")).textContent).toBe(message);
  },
);

test.each([
  ["NOT_FOUND", 404, "지워졌거나 볼 수 없게 된 용어집이에요."],
  ["FORBIDDEN", 403, "방장만 용어집을 불러올 수 있어요."],
])("불러오지 못하면 %s의 이유를 알린다", async (code, httpStatus, message) => {
  answer = refuse(code, httpStatus);
  await open();
  await screen.findByText(mine.name);
  click(mine.name + " 불러오기");
  expect((await screen.findByRole("alert")).textContent).toBe(message);
  expect(status()).toBe("");
});

test("저장할 용어가 없으면 저장 칸 대신 이유를 보여 주고, 불러오기는 할 수 있다", async () => {
  terms = [];
  await open();
  await screen.findByText(mine.name);
  expect(screen.queryByLabelText("용어집 이름")).toBeNull();
  expect(
    screen.getByText("이 방에서 고친 용어가 있어야 저장할 수 있어요."),
  ).toBeDefined();
  expect(
    screen.getByRole("button", { name: mine.name + " 불러오기" }),
  ).toBeDefined();
});

test("게스트에게는 로그인해야 한다고 알리고 목록을 요청하지 않는다", async () => {
  setGuest();
  await open();
  expect(screen.getByText(/^로그인하고 들어온 방에서는/)).toBeDefined();
  expect(reads(sets)).toBe(0);
  click("용어 목록");
  expect(screen.getByText("뒷집")).toBeDefined();
  expect(document.activeElement).toBe(screen.getByLabelText("용어 찾기"));
});
