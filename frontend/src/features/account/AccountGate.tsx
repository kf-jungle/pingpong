import { useDisplay } from "../../shared/display/language";
import { useEffect, type ReactNode } from "react";
import {
  checkAccount,
  retryAccount,
  useAccount,
  watchAccount,
} from "./account";

/**
 * 로그인 확인이 끝난 뒤에 화면을 연다.
 * 서버가 이 응답에서 세션 ID를 바꿀 수 있어, 다른 세션 요청이 먼저 나가면 거절될 수 있다.
 */
export function AccountGate({ children }: { children: ReactNode }) {
  const { t: tr } = useDisplay();
  const status = useAccount((s) => s.status);
  useEffect(() => {
    void checkAccount();
    return watchAccount();
  }, []);
  if (status === "member" || status === "guest") return children;
  return (
    <div id="big" className="web">
      <main className="sc t-b v2">
        <div className="gt gt-c">
          <section className="gt-l t-b">
            <p className="brand">
              <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
            </p>
          </section>
          <section className="gt-r t-m">
            <div className="gt-in">
              {status === "checking" ? (
                <p role="status">{tr("로그인 상태를 확인하고 있어요.")}</p>
              ) : (
                <>
                  <p role="alert">
                    {tr(
                      "로그인 상태를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.",
                    )}
                  </p>
                  <button
                    type="button"
                    className="btn pri big blk"
                    onClick={retryAccount}
                  >
                    {tr("다시 시도")}
                  </button>
                </>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
