import { useDemo } from "../../app/store";
import { textRoom } from "./posts";
import { Translation, Post, PostActivity, MyText } from "./Post";
import type { CSSProperties } from "react";
export function General() {
  const room = textRoom(
    useDemo((s) => s.server),
    "일반",
  );
  return (
    <>
      <ul className="tx-list rev-feed">
        <Post room={room} author="seo" className="" row="row0">
          <span className="av a36">
            <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g2738321280" />
              </svg>
            </i>
          </span>
          <div className="mb">
            <div className="hd1">
              <span className="who">
                <b>서아</b>
                <span className="lang" data-l="KO">
                  KO
                </span>
              </span>
              <time>20:41</time>
            </div>
            <p>오늘 9시에 로비에서 모여요</p>

            <PostActivity initial={{ "👍": -4, "🔥": 2 }} />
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
        <Post room={room} author="mia" className="rev-message" row="row1">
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
              <time>20:43</time>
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
            <Translation>저는 30분쯤 늦을 것 같아요</Translation>
            <span className="ox rev-source" lang="en">
              I might be 30 minutes late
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
        <Post room={room} author="haru" className="rev-message" row="row2">
          <span className="av a36">
            <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g843f3160f8" />
              </svg>
            </i>
          </span>
          <div className="mb">
            <span className="rp">
              <span className="av a20">
                <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
                  <svg viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g6df2d0b1a3" />
                  </svg>
                </i>
              </span>
              <b>Mia</b>
              <span className="t">저는 30분쯤 늦을 것 같아요</span>
            </span>
            <div className="hd1">
              <span className="who">
                <b>Haruto</b>
                <span className="lang" data-l="JA">
                  JA
                </span>
              </span>
              <time>20:44</time>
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
            <Translation>그럼 먼저 듀오 돌리고 있을게요</Translation>
            <span className="ox rev-source" lang="ja">
              じゃあ先にデュオ回してるね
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
        <Post room={room} author="yu" className="rev-message" row="row3">
          <span className="av a36">
            <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#ge2fe449171" />
              </svg>
            </i>
          </span>
          <div className="mb">
            <div className="hd1">
              <span className="who">
                <b>
                  <span lang="zh">小雨</span>
                </b>
                <span className="lang" data-l="ZH">
                  ZH
                </span>
              </span>
              <time>20:46</time>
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
            <Translation>지난번 그 맵 또 하나요?</Translation>
            <span className="ox rev-source" lang="zh">
              还打上次那张图吗？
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
        <Post room={room} author="me" className="" row="row4">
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
              <time>20:47</time>
            </div>
            <MyText>아니요, 오늘은 에란겔만요</MyText>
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
        <li className="nw">
          <span>여기부터 새 메시지 5개</span>
          <button type="button">읽음으로 표시</button>
        </li>
        <Post room={room} author="alex" className="rev-message" row="row6">
          <span className="av a36">
            <i style={{ "--h": "var(--hue-3)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g34ac75384b" />
              </svg>
            </i>
          </span>
          <div className="mb">
            <div className="hd1">
              <span className="who">
                <b>Alex</b>
                <span className="lang" data-l="EN">
                  EN
                </span>
              </span>
              <time>20:49</time>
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
            <Translation>학교 쪽 동선 그려 뒀어요</Translation>
            <span className="ox rev-source" lang="en">
              I drew the school route
            </span>
            <span className="im">
              <svg
                className="art-s"
                viewBox="0 0 480 270"
                preserveAspectRatio="xMidYMid slice"
                aria-hidden="true"
              >
                <use href="/artwork.svg#g061a9f4d94" />
              </svg>
            </span>

            <PostActivity>
              <span className="fs">
                <span className="av a24">
                  <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#g843f3160f8" />
                    </svg>
                  </i>
                </span>
                <span className="av a24">
                  <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#g2738321280" />
                    </svg>
                  </i>
                </span>
                <span className="av a24">
                  <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <use href="/artwork.svg#ge2fe449171" />
                    </svg>
                  </i>
                </span>
              </span>
            </PostActivity>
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
        <Post room={room} author="ken" className="rev-message" row="row7">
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
              <time>20:52</time>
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
            <Translation>봤어요, 북쪽 다리는 피하죠</Translation>
            <span className="ox rev-source" lang="ja">
              見ました、北の橋は避けよう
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
        <Post room={room} author="seo" className="" row="row8">
          <span className="av a36">
            <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g2738321280" />
              </svg>
            </i>
          </span>
          <div className="mb">
            <div className="hd1">
              <span className="who">
                <b>서아</b>
                <span className="lang" data-l="KO">
                  KO
                </span>
              </span>
              <time>20:55</time>
            </div>
            <p>용어집에 지명을 넣었어요. 통역이 이제 제대로 읽어요</p>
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
        <Post room={room} author="yu" className="rev-message" row="row9">
          <span className="av a36">
            <i style={{ "--h": "var(--hue-4)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#ge2fe449171" />
              </svg>
            </i>
          </span>
          <div className="mb">
            <div className="hd1">
              <span className="who">
                <b>
                  <span lang="zh">小雨</span>
                </b>
                <span className="lang" data-l="ZH">
                  ZH
                </span>
              </span>
              <time>20:58</time>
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
            <Translation>좋아요, 곧 들어갈게요</Translation>
            <span className="ox rev-source" lang="zh">
              好的，马上来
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
        <Post room={room} author="seo" className="ping" row="row10">
          <span className="av a36">
            <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g2738321280" />
              </svg>
            </i>
          </span>
          <div className="mb">
            <div className="hd1">
              <span className="who">
                <b>서아</b>
                <span className="lang" data-l="KO">
                  KO
                </span>
              </span>
              <time>20:59</time>
            </div>
            <p>
              {"로비 열어 뒀어요. "}
              <span className="at">@도윤</span>
              {" 먼저 들어와 있어요"}
            </p>

            <PostActivity initial={{ "👌": 3 }} />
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
