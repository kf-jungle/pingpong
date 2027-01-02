import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import blocks from "../../../../contracts/friend/blocks.response.json";
import friends from "../../../../contracts/friend/friends.response.json";
import requests from "../../../../contracts/friend/requests.response.json";
import { useAccount } from "../account/account";
import { DmNotice } from "../dm/DmTools";
import { BlockList } from "./BlockList";
import { FriendPanel } from "./FriendPanel";

afterEach(() => {
  cleanup();
  useAccount.setState({ status: "checking" }, true);
  vi.unstubAllGlobals();
});

type Reply = () => Response | Promise<Response>;
function open(view: React.ReactNode, routes: Record<string, Reply>) {
  useAccount.setState(
    {
      status: "member",
      member: {
        userId: "u_1",
        nickname: "민수",
        tag: "0427",
        hasPassword: true,
        email: null,
        listenLang: null,
        speakLang: null,
        aiProcessing: null,
      },
    },
    true,
  );
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const key = init.method + " " + url.replace("/api/v1", "");
    calls.push(key);
    return routes[key]();
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{view}</MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}
const done = () => new Response(null, { status: 204 });
const lost = () => Promise.reject(new TypeError("연결 끊김"));

test("친구를 차단하기 전에 결과를 알리고 취소하면 요청하지 않는다", async () => {
  let blocked = false;
  const calls = open(<FriendPanel requests={false} />, {
    "GET /friends": () => Response.json(blocked ? { items: [] } : friends),
    "PUT /blocks/u_2": () => {
      blocked = true;
      return done();
    },
  });
  const ask = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "차단" }));
    return within(
      await screen.findByRole("dialog", {
        name: "Emma #1183님을 차단할까요?",
      }),
    );
  };
  const first = await ask();
  expect(first.getByText(/친구 관계도 끊겨요/)).toBeTruthy();
  fireEvent.click(first.getByRole("button", { name: "취소" }));
  expect(calls).toEqual(["GET /friends"]);
  fireEvent.click((await ask()).getByRole("button", { name: "차단" }));
  await screen.findByText("아직 추가한 친구가 없어요.");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(calls).toEqual(["GET /friends", "PUT /blocks/u_2", "GET /friends"]);
});

test("받은 친구 요청에서 보낸 사람을 바로 차단한다", async () => {
  const request = requests.sent[0];
  let received = [
    { ...request, from_user: request.to_user, to_user: request.from_user },
  ];
  const calls = open(<FriendPanel requests />, {
    "GET /friend-requests": () => Response.json({ received, sent: [] }),
    "PUT /blocks/u_2": () => {
      received = [];
      return done();
    },
  });
  fireEvent.click(await screen.findByRole("button", { name: "차단" }));
  const ask = within(await screen.findByRole("dialog"));
  fireEvent.click(ask.getByRole("button", { name: "차단" }));
  await screen.findByText("받은 친구 요청이 없어요.");
  expect(calls).toContain("PUT /blocks/u_2");
});

test("차단 결과를 모르면 창을 닫지 않고 다시 시도한다", async () => {
  let attempt = 0;
  open(<FriendPanel requests={false} />, {
    "GET /friends": () => Response.json(friends),
    "PUT /blocks/u_2": () => (attempt++ ? done() : lost()),
  });
  fireEvent.click(await screen.findByRole("button", { name: "차단" }));
  const ask = within(await screen.findByRole("dialog"));
  fireEvent.click(ask.getByRole("button", { name: "차단" }));
  expect((await ask.findByRole("alert")).textContent).toBe(
    "결과를 확인하지 못했어요.",
  );
  fireEvent.click(ask.getByRole("button", { name: "다시 시도" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(attempt).toBe(2);
});

test("차단 목록에서 찾고 해제하면 친구 요청을 다시 해야 한다고 알린다", async () => {
  let items = [
    ...blocks.items,
    { ...blocks.items[0], user_id: "u_3", nickname: "지우", tag: "0003" },
  ];
  const calls = open(
    <>
      <BlockList />
      <DmNotice />
    </>,
    {
      "GET /blocks": () => Response.json({ items }),
      "DELETE /blocks/u_2": () => {
        items = [];
        return done();
      },
    },
  );
  await screen.findByText("지우");
  fireEvent.change(screen.getByLabelText("차단한 사용자 검색"), {
    target: { value: "emma" },
  });
  expect(screen.queryByText("지우")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "차단 해제" }));
  await screen.findByText(
    "차단을 해제했어요. 친구가 되려면 다시 요청해 주세요.",
  );
  fireEvent.change(screen.getByLabelText("차단한 사용자 검색"), {
    target: { value: "" },
  });
  expect(screen.getByText("차단한 사용자가 없어요.")).toBeTruthy();
  expect(calls).toEqual(["GET /blocks", "DELETE /blocks/u_2", "GET /blocks"]);
});

test("해제와 목록 조회가 실패하면 각각 다시 시도할 수 있다", async () => {
  let online = false;
  let blocked = true;
  open(<BlockList />, {
    "GET /blocks": () =>
      online ? Response.json(blocked ? blocks : { items: [] }) : lost(),
    "DELETE /blocks/u_2": () => {
      if (!online) return lost();
      blocked = false;
      return done();
    },
  });
  await screen.findByText(/차단 목록을 불러오지 못했어요/);
  online = true;
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  await screen.findByText("Emma");
  online = false;
  fireEvent.click(screen.getByRole("button", { name: "차단 해제" }));
  await screen.findByText(/결과를 확인하지 못했어요/);
  expect(screen.getByText("Emma")).toBeTruthy();
  online = true;
  fireEvent.click(screen.getAllByRole("button", { name: "다시 시도" })[0]);
  await screen.findByText("차단한 사용자가 없어요.");
});
