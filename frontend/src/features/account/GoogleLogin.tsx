import type { ReactNode } from "react";
import { googleLoginUrl } from "./accountApi";
import { rememberReturnPath } from "./returnPath";

/** Google 로그인은 여러 사이트를 거치는 주소 이동이므로 요청 대신 링크로 연다. */
export function GoogleLogin({
  returnTo,
  children,
}: {
  /** 로그인한 뒤 돌아올 초대 화면의 경로. */
  returnTo?: string;
  children: ReactNode;
}) {
  return (
    <a
      className="btn big blk"
      href={googleLoginUrl()}
      // 초대 화면의 주소에는 초대 코드가 있어 이전 주소를 넘기지 않는다.
      referrerPolicy="no-referrer"
      onClick={() => {
        if (returnTo) rememberReturnPath(returnTo);
      }}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <use href="/game-icons.svg#g4fe74563fe" />
      </svg>
      {children}
    </a>
  );
}
