import { ConsentList } from "./ConsentList";
import { useDemo } from "../../app/store";
import type { CSSProperties } from "react";
import { AudioMode, FoldedControls } from "../call/Controls";
import { Transcript } from "../call/Transcript";
import { CallAccountTools, RecordsQuickSlot } from "../../shared/layouts";
import { ServerSidebar } from "../workspace/ServerSidebar";
export function RecJoinScreen() {
  const roomName = useDemo(
    (s) => s.rooms.find((r) => r.id === s.current)?.name ?? "로비",
  );
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "272px minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"s m"',
        }}
        inert
      >
        <section
          className="rg t-n vt"
          data-k="ch.hub"
          data-r="서버와 채널"
          style={{
            gridRowStart: "s",
            gridColumnStart: "s",
            gridRowEnd: "s",
            gridColumnEnd: "s",
          }}
        >
          <div className="in">
            <ServerSidebar />
          </div>
        </section>
        <div
          className="rg mn t-m"
          style={{
            gridRowStart: "m",
            gridColumnStart: "m",
            gridRowEnd: "m",
            gridColumnEnd: "m",
          }}
        >
          <div
            className="gd"
            style={{
              gridTemplateColumns: "minmax(0px, 1fr)",
              gridTemplateRows: "76px 94px minmax(0px, 1fr) 86px",
              gridTemplateAreas: '"h" "p" "c" "k"',
            }}
          >
            <section
              className="rg t-m"
              data-k="hd.session"
              data-r="통화 헤더"
              style={{
                gridRowStart: "h",
                gridColumnStart: "h",
                gridRowEnd: "h",
                gridColumnEnd: "h",
              }}
            >
              <div className="in">
                <header className="sy-head">
                  <button
                    type="button"
                    className="sy-icon sy-open"
                    data-ui="fold"
                    aria-label="사이드바 열기"
                    title="사이드바 열기"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g380a0dac06" />
                    </svg>
                  </button>
                  <h1>로비</h1>
                  <span className="sy-total">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga96d0c3a68" />
                    </svg>
                    3
                  </span>
                  <span className="sy-game">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ge5c7a0ac8a" />
                    </svg>
                    배틀그라운드 게임 중
                  </span>
                  <div className="pa-head-tools">
                    <button
                      type="button"
                      className="sy-icon pp-rec pause"
                      data-pp="records"
                      title="대화 기록"
                      aria-label="대화 기록 · 기록 일시 중지"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g6080991edf" />
                      </svg>
                      <span>기록 일시 중지</span>
                    </button>
                    <button
                      type="button"
                      className="sy-icon"
                      data-cc=""
                      aria-pressed="true"
                      title="자막 끄기"
                      aria-label="자막 끄기"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g87649faa67" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="sy-icon"
                      data-ui="room-chat"
                      title="방 채팅"
                      aria-label="방 채팅"
                      aria-expanded="false"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ge3e0458a8d" />
                      </svg>
                    </button>
                    <CallAccountTools />
                  </div>
                </header>
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="pp.members"
              data-r="참여자"
              style={{
                gridRowStart: "p",
                gridColumnStart: "p",
                gridRowEnd: "p",
                gridColumnEnd: "p",
              }}
            >
              <div className="in">
                <div
                  className="sy-people"
                  role="group"
                  aria-label="통화 참여자"
                >
                  <div className="quick-slot quick-guest" data-user="alex">
                    <button
                      type="button"
                      className="sy-person say"
                      data-person="alex"
                      data-go="call-member"
                      data-gain="1"
                      data-playback="translated"
                      aria-description="Alex · English · 말하는 중"
                    >
                      <span className="av a40">
                        <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g34ac75384b" />
                          </svg>
                        </i>
                      </span>
                      <span>
                        <b>Alex</b>
                        <span className="sy-sub">
                          <span>EN</span>말하는 중
                        </span>
                      </span>
                      <span className="sy-wave" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="quick-more"
                      aria-label="Alex 더 보기"
                      data-quick=""
                      aria-haspopup="menu"
                      aria-expanded="false"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g8778fd626b" />
                      </svg>
                    </button>
                  </div>
                  <div className="quick-slot quick-guest" data-user="haru">
                    <button
                      type="button"
                      className="sy-person"
                      data-person="haru"
                      data-go="call-member"
                      data-gain="1"
                      data-playback="translated"
                      aria-description="Haruto · 日本語 · 온라인"
                    >
                      <span className="av a40">
                        <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                          <svg viewBox="0 0 40 40" aria-hidden="true">
                            <use href="/artwork.svg#g843f3160f8" />
                          </svg>
                        </i>
                      </span>
                      <span>
                        <b>Haruto</b>
                        <span className="sy-sub">
                          <span>JA</span>듣는 중
                        </span>
                      </span>
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g6a881dcd08" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="quick-more"
                      aria-label="Haruto 더 보기"
                      data-quick=""
                      aria-haspopup="menu"
                      aria-expanded="false"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g8778fd626b" />
                      </svg>
                    </button>
                  </div>
                  <RecordsQuickSlot />
                </div>
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="cp.script"
              data-r="실시간 통역"
              style={{
                gridRowStart: "c",
                gridColumnStart: "c",
                gridRowEnd: "c",
                gridColumnEnd: "c",
              }}
            >
              <div className="in">
                <div className="rev-conversation">
                  <section className="sy-script">
                    <header>
                      <h2>실시간 통역</h2>
                      <AudioMode />
                    </header>
                    <Transcript />
                  </section>
                </div>
              </div>
            </section>
            <section
              className="rg t-m"
              data-k="ct.controls"
              data-r="통화 제어"
              style={{
                gridRowStart: "k",
                gridColumnStart: "k",
                gridRowEnd: "k",
                gridColumnEnd: "k",
              }}
            >
              <div className="in">
                <FoldedControls />
              </div>
            </section>
          </div>
        </div>
      </div>
      <div className="pp-floater t-r" inert>
        <button
          type="button"
          className="pp-launch"
          data-pp="agent"
          aria-label="PingPong AI 열기"
          title="PingPong AI · F7"
          aria-haspopup="dialog"
          aria-expanded="false"
          aria-keyshortcuts="F7"
        >
          <svg
            className="pp-robot"
            viewBox="0 0 28 28"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <use href="/artwork.svg#ga4ac249f42" />
          </svg>
        </button>
      </div>
      <div className="pa-screen scrim">
        <section
          className="dlg t-r pa-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="대화 기록"
        >
          <header className="dlg-h">
            <h2 className="grow">대화 기록</h2>
            <button
              type="button"
              className="ib"
              aria-label="닫기"
              data-dismiss=""
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </button>
          </header>
          <div className="dlg-b">
            <div className="pp-stack">
              <div className="pp-row">
                <div>
                  <b>{roomName}</b>
                  <p className="pp-note">
                    새 참여자의 동의를 기다리는 동안에는 기록하지 않아요.
                  </p>
                </div>
                <b className="pp-phase-label">기록 일시 중지</b>
              </div>
              <p className="pp-note">
                원음은 저장하지 않아요. 동의를 거절해도 통화는 계속할 수 있어요.
                동의 철회, 기록 중지 또는 퇴장 시 임시 기록을 지워요.
              </p>
              <ConsentList />
              <div className="pp-row">
                <button type="button" className="btn qui" data-pp="later">
                  중간 참여 예시
                </button>
                <button type="button" className="btn qui dg" data-pp="erase">
                  기록 삭제
                </button>
              </div>
            </div>
          </div>
          <footer className="dlg-f">
            <button type="button" className="btn qui" data-dismiss="">
              닫기
            </button>
            <button type="button" className="btn pri" data-confirm="">
              요청 취소
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
