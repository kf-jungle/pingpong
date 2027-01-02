import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import codeRequest from "../../../../contracts/account/email-code.request.json";
import codeResponse from "../../../../contracts/account/email-code.response.json";
import autoSignupRequest from "../../../../contracts/account/email-signup-auto-voice.request.json";
import signupRequest from "../../../../contracts/account/email-signup.request.json";
import verifyRequest from "../../../../contracts/account/email-verify.request.json";
import me from "../../../../contracts/account/me.response.json";
import loginRequest from "../../../../contracts/account/password-login.request.json";
import resetRequest from "../../../../contracts/account/password-reset.request.json";
import pending from "../../../../contracts/account/signup-pending.response.json";
import codeInvalid from "../../../../contracts/error.code_invalid.json";
import loginFailed from "../../../../contracts/error.login_failed.json";
import loginRequired from "../../../../contracts/error.login_required.json";
import passwordNotAllowed from "../../../../contracts/error.password_not_allowed.json";
import resetRequired from "../../../../contracts/error.password_reset_required.json";
import tooMany from "../../../../contracts/error.too_many_requests.json";
import { App } from "../../App";
import * as roomApi from "../room/roomApi";
import { currentMember, setGuest, useAccount } from "./account";
import { clearSignup, useSignup } from "./signupDraft";

const email = codeRequest.email;
const password = "correct horse 42";
const code = "012345";

type Reply = [status: number, body?: unknown];
let replies: Record<string, Reply[]>;
let sent: { call: string; body: unknown; credentials?: string }[];

/** 주소마다 서버가 차례로 줄 응답을 정한다. 정하지 않은 요청에는 500을 준다. */
function server(answers: Record<string, Reply[]>) {
  replies = { "GET /me": [[401, loginRequired]], ...answers };
}

beforeEach(() => {
  sent = [];
  vi.stubEnv("DEV", false);
  vi.spyOn(roomApi, "currentRoomSession").mockResolvedValue({ state: "none" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const call = `${init.method} ${url.replace("/api/v1", "")}`;
      const [status, body] = replies[call]?.shift() ?? [
        500,
        { code: "UNEXPECTED " + call },
      ];
      if (call !== "GET /me")
        sent.push({
          call,
          body: init.body ? JSON.parse(String(init.body)) : undefined,
          credentials: init.credentials,
        });
      return status === 204
        ? new Response(null, { status })
        : Response.json(body, { status });
    }),
  );
});

afterEach(() => {
  cleanup();
  clearSignup();
  setGuest();
  useAccount.setState({ status: "checking" }, true);
  history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open(path: string) {
  history.replaceState(null, "", path);
  render(<App />);
}

async function type(label: string | RegExp, value: string) {
  fireEvent.change(await screen.findByLabelText(label), { target: { value } });
}

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

const alertText = async () => (await screen.findByRole("alert")).textContent;

/** 예시와 필드가 같고 세션 쿠키를 함께 보내는지 확인한다. */
function expectSent(...calls: [call: string, body?: unknown][]) {
  expect(sent).toEqual(
    calls.map(([call, body]) => ({ call, body, credentials: "include" })),
  );
}

test("인증번호를 확인하고 가입하면 공용 예시와 같은 요청을 보내고 회원이 된다", async () => {
  server({
    "POST /auth/email/code": [[202, codeResponse]],
    "POST /auth/email/verify": [[422, codeInvalid], [204]],
    "GET /auth/google/signup": [
      [200, pending],
      [200, pending],
    ],
    "POST /auth/signup": [
      [422, passwordNotAllowed],
      [201, { ...me, has_password: true }],
    ],
  });
  open("/screens/login-code");
  await type("이메일", email);
  click("인증번호 받기");
  await type("인증번호 6자리", code);
  click("확인");
  expect(await alertText()).toContain("인증번호가 맞지 않거나 만료됐어요");
  // 틀린 뒤에도 같은 화면에서 다시 입력한다.
  await type("인증번호 6자리", code);
  click("확인");

  const join = async (value: string) => {
    await type("비밀번호", value);
    await type("닉네임", signupRequest.nickname);
    click("다음");
    await type(/^내가 말할 언어/, signupRequest.speak_lang);
    await type(/^통역을 들을 언어/, signupRequest.listen_lang);
    for (const box of await screen.findAllByRole("checkbox", { name: /필수/ }))
      fireEvent.click(box);
    const voice = screen.getByRole<HTMLInputElement>("checkbox", {
      name: /내 목소리로 통역하기/,
    });
    expect(voice.checked).toBe(false);
    if (value === password) fireEvent.click(voice);
    click("가입하기");
  };
  await join("password1234");
  // 서버가 거절한 비밀번호는 입력하던 화면으로 돌아가 이유와 함께 보여 준다.
  expect(await alertText()).toContain("쓸 수 없는 비밀번호예요");
  expect(location.pathname).toBe("/screens/profile-setup");
  await join(password);
  await vi.waitFor(() => expect(currentMember()?.hasPassword).toBe(true));
  expect(currentMember()?.email).toBe(me.email);
  expect(useSignup.getState().password).toBe("");

  const verify = { ...verifyRequest, code };
  expect(sent.slice(0, 7).map(({ call, body }) => [call, body])).toEqual([
    ["POST /auth/email/code", codeRequest],
    ["POST /auth/email/verify", verify],
    ["POST /auth/email/verify", verify],
    ["GET /auth/google/signup", undefined],
    ["POST /auth/signup", { ...signupRequest, password: "password1234" }],
    ["GET /auth/google/signup", undefined],
    ["POST /auth/signup", { ...autoSignupRequest, password }],
  ]);
  expect(sent.every((s) => s.credentials === "include")).toBe(true);
});

test("인증번호를 너무 자주 요청하면 기다리라고 알리고 이미 받은 번호를 입력할 수 있다", async () => {
  server({ "POST /auth/email/code": [[429, tooMany]] });
  open("/screens/password");
  await type("이메일", email);
  click("인증번호 받기");
  expect(await alertText()).toContain("1분 뒤에 다시 받아 주세요");
  click("받은 인증번호 입력하기");
  await screen.findByLabelText("인증번호 6자리");
  expectSent([
    "POST /auth/email/code",
    { ...codeRequest, purpose: "password_reset" },
  ]);
});

test("로그인이 거절되면 무엇이 틀렸는지 알리지 않고, 잠기면 비밀번호 찾기로 안내하고, 맞으면 회원이 된다", async () => {
  server({
    "POST /auth/password/login": [
      [401, loginFailed],
      [403, resetRequired],
      [200, { ...me, has_password: true }],
    ],
  });
  open("/screens/login");
  const login = async () => {
    await type("이메일", email);
    await type("비밀번호", password);
    click("로그인");
  };
  await login();
  expect(await alertText()).toBe("이메일 또는 비밀번호가 맞지 않아요.");
  await login();
  await screen.findByText(/5번 틀려 로그인을 잠갔어요/);
  expect(
    screen
      .getByRole("link", { name: "비밀번호 찾기로 이동" })
      .getAttribute("href"),
  ).toBe("/screens/password");
  expect(currentMember()).toBeNull();
  await login();
  await vi.waitFor(() => expect(currentMember()?.email).toBe(me.email));
  const body = { ...loginRequest, password };
  expect(sent.slice(0, 3)).toEqual(
    Array.from({ length: 3 }, () => ({
      call: "POST /auth/password/login",
      body,
      credentials: "include",
    })),
  );
});

test("비밀번호 찾기에서 거절된 칸을 고쳐 다시 보내고, 바꾸면 새 비밀번호로 로그인하게 한다", async () => {
  server({
    "POST /auth/email/code": [[202, codeResponse]],
    "POST /auth/password/reset": [
      [422, codeInvalid],
      [422, passwordNotAllowed],
      [204],
    ],
  });
  open("/screens/password");
  await type("이메일", email);
  click("인증번호 받기");
  await type("인증번호 6자리", code);
  await type("새 비밀번호", password);
  click("비밀번호 바꾸기");
  expect(await alertText()).toContain("인증번호가 맞지 않거나 만료됐어요");
  expect(
    screen.getByLabelText("인증번호 6자리").getAttribute("aria-invalid"),
  ).toBe("true");

  await type("새 비밀번호", "password1234");
  click("비밀번호 바꾸기");
  expect(await alertText()).toContain("쓸 수 없는 비밀번호예요");
  expect(
    screen.getByLabelText("새 비밀번호").getAttribute("aria-invalid"),
  ).toBe("true");

  await type("새 비밀번호", password);
  click("비밀번호 바꾸기");
  await screen.findByText(
    "비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.",
  );
  expect(location.pathname).toBe("/screens/login");
  expect(currentMember()).toBeNull();

  const reset = { ...resetRequest, code, new_password: password };
  expectSent(
    ["POST /auth/email/code", { ...codeRequest, purpose: "password_reset" }],
    ["POST /auth/password/reset", reset],
    ["POST /auth/password/reset", { ...reset, new_password: "password1234" }],
    ["POST /auth/password/reset", reset],
  );
});
