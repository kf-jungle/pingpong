import { useDemo } from "../../app/store";
import { textRoom } from "./posts";
import { Translation, Post, PostActivity, MyText } from "./Post";
import type { CSSProperties } from "react";
export function Casual() {
  const room = textRoom(
    useDemo((s) => s.server),
    "잡담",
  );
  return (
    <>
      <ul className="tx-list rev-feed">
        <Post room={room} author="mia" className="rev-message" row="row0">
          <span className="av a36">
            <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g6df2d0b1a3" />
              </svg>
            </i>
          </span>
          <div className="mb">
            <div className="hd1">
              <span className="who">
                <b>Mia</b>
                <span className="lang" data-l="EN">
                  EN
                </span>
              </span>
              <time>20:12</time>
              <button
                type="button"
                className="rev-original"
                aria-pressed="false"
                aria-label="원문 보기"
                title="원문 보기"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gaf9882b168" />
                </svg>
                <span>원문</span>
              </button>
            </div>
            <Translation>다들 게임할 때 음악 들어요?</Translation>
            <span className="ox rev-source" lang="en">
              Do you listen to music while you play?
            </span>
            <PostActivity />
          </div>
          <div className="tools">
            <button
              className="ib"
              type="button"
              data-msg-action="reply"
              aria-label="답장"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gd425323bb8" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="반응 남기기"
              data-react=""
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g567a650be7" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="스레드에서 답하기"
              data-go="thread"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g36d084761a" />
              </svg>
            </button>
            <button type="button" className="tl" data-translate-post="">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gaf9882b168" />
              </svg>
              번역 고치기
            </button>
            <button
              className="ib"
              type="button"
              aria-label="더 보기"
              data-quick=""
              aria-haspopup="menu"
              aria-expanded="false"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g8778fd626b" />
              </svg>
            </button>
          </div>
        </Post>
        <Post room={room} author="ken" className="rev-message" row="row1">
          <span className="av a36">
            <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g1d0dc15627" />
              </svg>
            </i>
          </span>
          <div className="mb">
            <div className="hd1">
              <span className="who">
                <b>Kenji</b>
                <span className="lang" data-l="JA">
                  JA
                </span>
              </span>
              <time>20:15</time>
              <button
                type="button"
                className="rev-original"
                aria-pressed="false"
                aria-label="원문 보기"
                title="원문 보기"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gaf9882b168" />
                </svg>
                <span>원문</span>
              </button>
            </div>
            <Translation>저는 대기할 때만 들어요.</Translation>
            <span className="ox rev-source" lang="ja">
              待っている間だけ聴いています。
            </span>
            <PostActivity />
          </div>
          <div className="tools">
            <button
              className="ib"
              type="button"
              data-msg-action="reply"
              aria-label="답장"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gd425323bb8" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="반응 남기기"
              data-react=""
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g567a650be7" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="스레드에서 답하기"
              data-go="thread"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g36d084761a" />
              </svg>
            </button>
            <button type="button" className="tl" data-translate-post="">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gaf9882b168" />
              </svg>
              번역 고치기
            </button>
            <button
              className="ib"
              type="button"
              aria-label="더 보기"
              data-quick=""
              aria-haspopup="menu"
              aria-expanded="false"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g8778fd626b" />
              </svg>
            </button>
          </div>
        </Post>
        <Post room={room} author="me" className="" row="row2">
          <span className="av a36">
            <i style={{ "--h": "var(--hue-0)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g41c20931cc" />
              </svg>
            </i>
          </span>
          <div className="mb">
            <div className="hd1">
              <span className="who">
                <b>도윤</b>
                <span className="lang" data-l="KO">
                  KO
                </span>
              </span>
              <time>20:29</time>
            </div>
            <MyText>저도요. 게임 시작하면 발소리부터 들어야죠.</MyText>
            <PostActivity />
          </div>
          <div className="tools">
            <button
              className="ib"
              type="button"
              data-msg-action="reply"
              aria-label="답장"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gd425323bb8" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="반응 남기기"
              data-react=""
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g567a650be7" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="스레드에서 답하기"
              data-go="thread"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g36d084761a" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="고치기"
              data-msg-action="edit"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga23a934b75" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="지우기"
              data-msg-action="delete"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gf9001af100" />
              </svg>
            </button>
            <button
              className="ib"
              type="button"
              aria-label="더 보기"
              data-quick=""
              aria-haspopup="menu"
              aria-expanded="false"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g8778fd626b" />
              </svg>
            </button>
          </div>
        </Post>
      </ul>
    </>
  );
}
