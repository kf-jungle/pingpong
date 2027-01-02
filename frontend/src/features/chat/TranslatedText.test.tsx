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
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import requested from "../../../../contracts/chat/translations.request.json";
import translated from "../../../../contracts/chat/translations.response.json";
import edited from "../../../../contracts/websocket/message.updated.json";
import { setGuest, setMember } from "../account/account";
import type { Navigation } from "../workspace/serverRooms";
import { ChannelChat } from "./ChannelChat";
import { emitChange, parseChange } from "./messageApi";
import { TranslationLimit } from "./TranslatedText";

const CHANNEL = "c_41";
const member = {
  userId: "u_reader",
  nickname: "나",
  tag: "1234",
  email: null,
  hasPassword: false,
  speakLang: "en" as const,
  listenLang: "en" as const,
  aiProcessing: true,
};
const nav = {
  direct: true,
  channelId: CHANNEL,
  query: { data: undefined },
} as unknown as Navigation;

function message(id: string, text: string, author = "u_writer", seq = "1") {
  return {
    ...edited.data.message,
    message_id: id,
    channel_id: CHANNEL,
    channel_seq: seq,
    author: {
      user_id: author,
      nickname: author === "u_writer" ? "하루" : "나",
    },
    text,
    edited_at: null as string | null,
  };
}
type Reply = { status: string; text: string | null };
const ok = (text: string): Reply => ({ status: "ok", text });
const failed: Reply = { status: "failed", text: null };

/** 대화 조회에는 `items`를 주고, 번역 요청은 모아 두었다가 `translate`로 답한다. */
function open(
  items: object[],
  translate: (ids: string[]) => Promise<Response> | Response,
) {
  const requests: { message_ids: string[]; lang: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).endsWith("/channels/" + CHANNEL + "/translations"))
        return Promise.resolve(
          Response.json({
            items,
            through: String(items.length),
            direct_can_write: true,
            next_before: null,
            next_after: null,
          }),
        );
      const body = JSON.parse(String(init?.body)) as (typeof requests)[0];
      requests.push(body);
      return Promise.resolve(translate(body.message_ids));
    }),
  );
  setMember(member);
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <ChannelChat nav={nav} mentionsOnly={false} showAll={vi.fn()} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return requests;
}
function reply(ids: string[], by: (id: string) => Reply) {
  return Response.json({
    items: ids.map((id) => ({ message_id: id, ...by(id) })),
  });
}
function edit(id: string, text: string, at = "2027-01-02T03:04:05.000001Z") {
  const updated = { ...message(id, text), edited_at: at };
  act(() =>
    emitChange(
      member.userId,
      parseChange({ ...edited, data: { message: updated } }),
    ),
  );
}
const button = (name: string) => screen.findByRole("button", { name });

afterEach(() => {
  cleanup();
  setGuest();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("서버와 함께 쓰는 예시대로 한 번에 요청하고 번역·실패·건너뜀을 나눠 보인다", async () => {
  const texts = [
    "9시에 모여요 <@u_2>",
    "실패할 글",
    "번역하지 않을 글",
    "한도를 넘긴 글",
  ];
  const requests = open(
    requested.message_ids.map((id, i) =>
      message(id, texts[i], "u_writer", String(i + 1)),
    ),
    () => Response.json(translated),
  );

  const first = (await button("원문 보기")).closest("article")!;
  expect(within(first).getByText(/Let's meet at 9/)).toBeTruthy();
  expect(first.querySelector("mark")?.textContent).toBe("@멤버");
  const second = screen.getByText("실패할 글").closest("article")!;
  expect(
    within(second).getByRole("button", { name: "다시 번역" }),
  ).toBeTruthy();
  const third = screen.getByText("번역하지 않을 글").closest("article")!;
  expect(third.querySelector(".chat-translation")).toBeNull();
  const last = screen.getByText("한도를 넘긴 글").closest("article")!;
  expect(last.querySelector(".chat-translation")).toBeNull();
  expect(requests).toEqual([requested]);
});

test("오늘 횟수를 다 쓰면 원문을 두고 안내는 한 번만 보이며, 화면을 열어 둔 채 자정이 지나면 다시 번역할 수 있다", async () => {
  vi.useFakeTimers({
    now: new Date("2027-02-01T23:59:00+09:00"),
    shouldAdvanceTime: true,
  });
  let answer: Reply = { status: "limited", text: null };
  open([message("m_1", "하나"), message("m_2", "둘", "u_other", "2")], (ids) =>
    reply(ids, () => answer),
  );

  await screen.findByText("하나");
  await waitFor(() => expect(screen.queryByText("번역 중…")).toBeNull());
  expect(screen.getAllByText(/오늘 번역을 다 썼어요/)).toHaveLength(1);
  expect(screen.getByText("하나")).toBeTruthy();
  expect(screen.getByText("둘")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "다시 번역" })).toBeNull();
  // 같은 브라우저에서 계정을 바꾼 회원에게는 보이지 않는다.
  const other = render(<TranslationLimit user="u_someone" />);
  expect(other.container.textContent).toBe("");

  act(() => vi.advanceTimersByTime(61_000));

  expect(screen.queryByText(/오늘 번역을 다 썼어요/)).toBeNull();
  answer = ok("One");
  fireEvent.click(screen.getAllByRole("button", { name: "다시 번역" })[0]);
  expect(await screen.findByText("One")).toBeTruthy();
});

test("원문과 번역을 오가며 본다", async () => {
  open([message("m_1", "안녕하세요")], (ids) => reply(ids, () => ok("Hello")));

  fireEvent.click(await button("원문 보기"));
  expect(screen.getByText("안녕하세요")).toBeTruthy();
  expect(screen.queryByText("Hello")).toBeNull();

  fireEvent.click(await button("번역 보기"));
  expect(screen.getByText("Hello")).toBeTruthy();
  expect(screen.queryByText("안녕하세요")).toBeNull();
});

test("내 언어로 쓴 글과 내가 쓴 글은 번역을 요청하지 않는다", async () => {
  const requests = open(
    [
      message("m_1", "See you at 9", "u_writer", "1"),
      message("m_2", "내가 쓴 글", member.userId, "2"),
      message("m_3", "번역할 글", "u_writer", "3"),
    ],
    (ids) => reply(ids, () => ok("To translate")),
  );

  await screen.findByText("To translate");
  expect(requests).toEqual([{ message_ids: ["m_3"], lang: "en" }]);
  expect(screen.getByText("See you at 9")).toBeTruthy();
  expect(screen.getByText("내가 쓴 글")).toBeTruthy();
});

test.each([
  ["글 하나의 실패", () => reply(["m_1"], () => failed)],
  [
    "서버 오류",
    () => Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }),
  ],
  ["시간 초과", () => Promise.reject(new DOMException("", "TimeoutError"))],
])("%s에는 원문이 남고 눌러서 다시 번역한다", async (_, failure) => {
  let tries = 0;
  const requests = open([message("m_1", "느린 글")], (ids) =>
    tries++ ? reply(ids, () => ok("Slow text")) : failure(),
  );

  const retry = await button("다시 번역");
  expect(screen.getByText("느린 글")).toBeTruthy();
  expect(requests).toHaveLength(1);

  fireEvent.click(retry);
  expect(await screen.findByText("Slow text")).toBeTruthy();
  expect(screen.queryByText("느린 글")).toBeNull();
});

test("글을 고치면 옛 번역이 바로 사라지고 새 글의 번역으로 바뀐다", async () => {
  let text = "Meet at 9";
  const requests = open([message("m_1", "9시에 만나")], (ids) =>
    reply(ids, () => ok(text)),
  );
  await screen.findByText("Meet at 9");

  text = "Meet at 10";
  edit("m_1", "10시에 만나");

  expect(screen.queryByText("Meet at 9")).toBeNull();
  expect(screen.getByText("10시에 만나")).toBeTruthy();
  expect(await screen.findByText("Meet at 10")).toBeTruthy();
  expect(requests).toHaveLength(2);
});

test("고친 뒤에 도착한 옛 글의 번역은 보이지 않는다", async () => {
  const answers: ((response: Response) => void)[] = [];
  const requests = open(
    [message("m_1", "9시에 만나")],
    () => new Promise((resolve) => answers.push(resolve)),
  );
  await waitFor(() => expect(requests).toHaveLength(1));
  edit("m_1", "10시에 만나");
  await waitFor(() => expect(requests).toHaveLength(2));

  await act(async () => answers[1](reply(["m_1"], () => ok("Meet at 10"))));
  await screen.findByText("Meet at 10");
  await act(async () => answers[0](reply(["m_1"], () => ok("Meet at 9"))));

  expect(screen.getByText("Meet at 10")).toBeTruthy();
  expect(screen.queryByText("Meet at 9")).toBeNull();
});

test("지운 글은 원문과 번역이 모두 사라지고 늦게 온 번역도 나타나지 않는다", async () => {
  const answers: ((response: Response) => void)[] = [];
  const requests = open(
    [message("m_1", "지울 글"), message("m_2", "남길 글", "u_writer", "2")],
    () => new Promise((resolve) => answers.push(resolve)),
  );
  await waitFor(() => expect(requests).toHaveLength(1));
  act(() => emitChange(member.userId, { channelId: CHANNEL, id: "m_1" }));

  await act(async () =>
    answers[0](
      reply(["m_1", "m_2"], (id) => ok(id === "m_1" ? "Gone" : "Kept")),
    ),
  );

  await screen.findByText("Kept");
  expect(screen.queryByText("지울 글")).toBeNull();
  expect(screen.queryByText("Gone")).toBeNull();
});

/** 화면에 보이고 사라지는 것을 시험이 정한다. */
function stubVisibility() {
  const shown = new Map<Element, (visible: boolean) => void>();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      notify: (entries: { isIntersecting: boolean }[]) => void;
      observed: Element[] = [];
      constructor(notify: (entries: { isIntersecting: boolean }[]) => void) {
        this.notify = notify;
      }
      observe(element: Element) {
        this.observed.push(element);
        shown.set(element, (isIntersecting) =>
          this.notify([{ isIntersecting }]),
        );
      }
      disconnect() {
        for (const element of this.observed) shown.delete(element);
      }
    },
  );
  // 브라우저처럼 한 번에 보인 글을 같은 순간에 알린다.
  return (texts: string[], visible: boolean) => {
    const rows = texts.map((text) => screen.getByText(text).closest("article"));
    act(() => {
      for (const [element, notify] of [...shown])
        if (rows.includes(element.closest("article"))) notify(visible);
    });
  };
}

test("화면에 잠깐 머문 글만 번역하고, 한 번에 20개씩 나눠 요청한다", async () => {
  const view = stubVisibility();
  const texts = Array.from({ length: 23 }, (_, i) => "글 번호 " + (i + 1));
  const requests = open(
    texts.map((text, i) =>
      message("m_" + (i + 1), text, "u_writer", String(i + 1)),
    ),
    (ids) => reply(ids, (id) => ok("Number " + id)),
  );
  await screen.findByText("글 번호 1");

  // 첫 글은 스쳐 지나가고 마지막 글은 아직 보이지 않는다.
  view([texts[0]], true);
  view([texts[0]], false);
  view(texts.slice(1, 22), true);

  // 0.3초 머문 뒤에 요청하므로, 느린 컴퓨터에서도 기다릴 여유를 둔다.
  await screen.findByText("Number m_22", {}, { timeout: 5000 });
  expect(requests.map((r) => r.message_ids.length)).toEqual([20, 1]);
  expect(requests.flatMap((r) => r.message_ids)).not.toContain("m_1");
  expect(requests.flatMap((r) => r.message_ids)).not.toContain("m_23");
});

test("지나간 글을 고치면 다시 보일 때 번역한다", async () => {
  const view = stubVisibility();
  const requests = open([message("m_1", "9시")], (ids) =>
    reply(ids, () => ok("Translated " + requests.length)),
  );
  await screen.findByText("9시");
  view(["9시"], true);
  await screen.findByText("Translated 1", {}, { timeout: 5000 });
  view(["Translated 1"], false);

  edit("m_1", "10시");
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(requests).toHaveLength(1);

  view(["10시"], true);
  expect(
    await screen.findByText("Translated 2", {}, { timeout: 5000 }),
  ).toBeTruthy();
});

test("위로 지나간 글이 번역되어 길어지면 그만큼 내려 읽던 글이 밀리지 않는다", async () => {
  // 목록은 화면의 100px부터다. 첫 글은 번역되기 전에 90px에서 끝나고, 둘째 글은 목록 안에 보인다.
  const passed = (element: Element) =>
    /지나간 글|Passed by/.test(element.textContent ?? "");
  const grown = (element: Element) =>
    /Passed by|Reading/.test(element.textContent ?? "") ? 40 : 0;
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
    function (this: HTMLElement) {
      return 20 + grown(this);
    },
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const bottom = (passed(this) ? 90 : 300) + grown(this);
      return { top: 100, bottom } as DOMRect;
    },
  );
  const answers: ((response: Response) => void)[] = [];
  const requests = open(
    [message("m_1", "지나간 글"), message("m_2", "읽는 글", "u_other", "2")],
    () => new Promise((resolve) => answers.push(resolve)),
  );
  await waitFor(() => expect(requests).toHaveLength(1));
  const list = screen.getByRole("log");
  Object.defineProperty(list, "scrollHeight", { value: 2000 });
  Object.defineProperty(list, "clientHeight", { value: 500 });
  list.scrollTop = 700;
  fireEvent.scroll(list);

  await act(async () =>
    answers[0](
      reply(["m_1", "m_2"], (id) => ok(id === "m_1" ? "Passed by" : "Reading")),
    ),
  );

  await screen.findByText("Passed by");
  expect(list.scrollTop).toBe(740);
});
