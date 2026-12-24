import { people, useDemo } from "../../app/store";
import { PrivateChat } from "../chat/Conversation";
import type { CSSProperties } from "react";
import { Agent } from "../agent/Agent";
import { FoldedControls } from "../call/Controls";
import {
  FriendsRegion2,
  FriendsRegion3,
  FriendsTranscriptPane,
  PartyAccountTools,
} from "../../shared/layouts";
export function VideoScreen() {
  const { peer, privateCaptions, privateChat } = useDemo();
  const [name] = people[peer];
  return (
    <>
      <div
        className="gd"
        style={{
          gridTemplateColumns: "272px minmax(0px, 1fr)",
          gridTemplateRows: "minmax(0px, 1fr)",
          gridTemplateAreas: '"s m"',
        }}
      >
        <FriendsRegion2 />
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
                  <h1>{name}</h1>
                  <span className="sy-total">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ga96d0c3a68" />
                    </svg>
                    2
                  </span>
                  <span className="sy-game">
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#ge5c7a0ac8a" />
                    </svg>
                    개인 통화 3분 12초째
                  </span>
                  <div className="pa-head-tools">
                    <button
                      type="button"
                      className="sy-icon pp-rec idle"
                      data-pp="records"
                      title="대화 기록"
                      aria-label="대화 기록 · 대화 기록"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g6080991edf" />
                      </svg>
                    </button>
                    <button
                      className="sy-icon"
                      type="button"
                      data-pp="camera"
                      aria-label="영상 끄기"
                      title="영상 끄기"
                      aria-pressed="true"
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#g33bb1d2d5a" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="sy-icon"
                      data-cc=""
                      aria-pressed={privateCaptions}
                      title={privateCaptions ? "자막 끄기" : "자막 켜기"}
                      aria-label={privateCaptions ? "자막 끄기" : "자막 켜기"}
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
                      aria-expanded={privateChat}
                    >
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ge3e0458a8d" />
                      </svg>
                    </button>
                    <PartyAccountTools />
                  </div>
                </header>
              </div>
            </section>
            <FriendsRegion3 />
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
                <div className="pp-video-grid">
                  <div className="pp-preview">
                    <span className="av a72">
                      <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                        <svg viewBox="0 0 40 40" aria-hidden="true">
                          <use href="/artwork.svg#g843f3160f8" />
                        </svg>
                      </i>
                    </span>
                    <small>{name} · 카메라 꺼짐</small>
                  </div>
                  <div className="pp-preview">
                    <span className="av a72">
                      <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
                        <svg viewBox="0 0 40 40" aria-hidden="true">
                          <use href="/artwork.svg#g41c20931cc" />
                        </svg>
                      </i>
                    </span>
                    <small>도윤 · 내장 카메라 미리보기</small>
                  </div>
                </div>
                {privateCaptions && <FriendsTranscriptPane />}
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
      {privateChat && <PrivateChat />}
      <Agent />
    </>
  );
}
