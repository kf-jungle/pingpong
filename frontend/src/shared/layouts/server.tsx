import { useState } from "react";
import { update } from "../../app/store";
import { useDemo } from "../../app/store";
import type { CSSProperties } from "react";
import { CallCorner } from "../../features/call/Controls";
import { ChannelNavigation, ChannelSeH } from "./channel";
import { GuestBoardMain } from "./common";
import { OnboardingTwo } from "./onboarding";
import { PartyAccountTools, InviteMemberList } from "./party";
import { ServerSidebar } from "../../features/workspace/ServerSidebar";
export function ServerRegion() {
  return (
    <>
      <section
        className="rg t-n vt"
        data-k="st.hub"
        data-r="설정 목록"
        style={{
          gridRowStart: "s",
          gridColumnStart: "s",
          gridRowEnd: "s",
          gridColumnEnd: "s",
        }}
      >
        <div className="in">
          <aside className="sy-side">
            <div className="sy-server">
              <button
                type="button"
                data-ui="servers"
                aria-expanded="false"
                aria-label="서버 전환, PingPong 길드"
              >
                <img className="sy-mark" src="/pingpong.svg" alt="PingPong" />
                <b className="t">PingPong 길드</b>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ge28539fde2" />
                </svg>
              </button>
              <button
                type="button"
                className="sy-icon"
                data-ui="fold"
                aria-label="사이드바 접기"
                title="사이드바 접기"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g6d1ee012bc" />
                </svg>
              </button>
            </div>
            <div className="sy-menu t-r" hidden>
              <button type="button" className="sy-item" data-go="home">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g9ff3f65f70" />
                </svg>
                홈 · 파티 찾기
              </button>
              <button type="button" className="sy-item" data-go="mention">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ge9b45222a1" />
                </svg>
                받은 알림
              </button>
              <hr />
              <button
                type="button"
                className="sy-item"
                data-server="0"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g5216a89c75" />
                </svg>
                <span className="t">배틀그라운드</span>
              </button>
              <button
                type="button"
                className="sy-item"
                data-server="1"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#geaf987d837" />
                </svg>
                <span className="t">오버워치 2</span>
              </button>
              <button
                type="button"
                className="sy-item"
                data-server="2"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g84c68bf0c0" />
                </svg>
                <span className="t">발로란트</span>
              </button>
              <button
                type="button"
                className="sy-item"
                data-server="3"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#gc37b9970f6" />
                </svg>
                <span className="t">리그 오브 레전드</span>
              </button>
              <button
                type="button"
                className="sy-item"
                data-server="4"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#geaf987d837" />
                </svg>
                <span className="t">로스트아크</span>
              </button>
              <button
                type="button"
                className="sy-item"
                data-server="5"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g01faa9503e" />
                </svg>
                <span className="t">마인크래프트</span>
              </button>
              <button
                type="button"
                className="sy-item"
                data-server="6"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g5216a89c75" />
                </svg>
                <span className="t">새벽 배그단</span>
                <small>관리자</small>
              </button>
              <button
                type="button"
                className="sy-item"
                data-server="7"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g84c68bf0c0" />
                </svg>
                <span className="t">어센트 연구소</span>
                <small>3</small>
              </button>
              <button
                type="button"
                className="sy-item"
                data-server="8"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#g01faa9503e" />
                </svg>
                <span className="t">Night Owls</span>
              </button>
              <button
                type="button"
                className="sy-item"
                data-server="9"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#geaf987d837" />
                </svg>
                <span className="t">주말 원정대</span>
              </button>
              <button
                type="button"
                className="sy-item"
                data-server="10"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#gc37b9970f6" />
                </svg>
                <span className="t">开黑小队</span>
              </button>
              <button
                type="button"
                className="sy-item"
                data-server="11"
                data-tab="board"
                data-go="channel-text"
              >
                <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                  <use href="/artwork.svg#gc37b9970f6" />
                </svg>
                <span className="t">PingPong 길드</span>
                <small>관리자</small>
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g614b95e7d4" />
                </svg>
              </button>
              <hr />
              <button
                type="button"
                className="sy-item"
                data-go="server-options"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g1fe29a4cd7" />
                </svg>
                서버 설정 및 규칙
              </button>
              <button type="button" className="sy-item" data-go="members">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#ga96d0c3a68" />
                </svg>
                멤버 관리
              </button>
              <button
                type="button"
                className="sy-item"
                data-go="server-invites"
              >
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#geaa34c8adf" />
                </svg>
                서버에 초대
              </button>
              <hr />
              <button type="button" className="sy-item" data-go="server-create">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#gf1600a2ef8" />
                </svg>
                서버 만들기
              </button>
              <button type="button" className="sy-item" data-go="explore">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <use href="/artwork.svg#g39194eed8c" />
                </svg>
                게임별 서버 찾기
              </button>
            </div>
            <ChannelNavigation />
            <CallCorner />
          </aside>
        </div>
      </section>
    </>
  );
}
export function ServerLayout() {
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
        <GuestBoardMain />
      </div>
    </>
  );
}
export function ServerLayout2() {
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
        <GuestBoardMain />
      </div>
    </>
  );
}
export function ServerDialog() {
  const {
    inviteCode,
    inviteTtl,
    inviteActive,
    inviteUntil,
    server,
    rooms,
    preview,
  } = useDemo();
  const party =
    rooms.find((r) => r.id === preview && r.listed) ??
    rooms.find((r) => r.id === 8);
  const link = "pingpong.example/s/room/9/" + inviteCode;
  const [locale, setLocale] = useState(0);
  const invitation = [
    server +
      " 서버에 초대합니다! " +
      link +
      " 서버 안에서 함께할 파티를 골라 보세요.",
    "Join " + server + " and choose a party. " + link,
    server + " サーバーでパーティーを選んでください。 " + link,
    "加入 " + server + " 并选择队伍。 " + link,
  ][locale];
  return (
    <>
      <section
        className="dlg t-r w6"
        role="dialog"
        aria-label="서버에 초대하기"
      >
        <header className="dlg-h">
          <div className="grow">
            <h2>서버에 초대하기</h2>
            <p className="mut">
              {server} 서버에 입장한 뒤 원하는 파티를 선택할 수 있어요.
            </p>
          </div>
          <button
            className="ib"
            type="button"
            aria-label="닫기"
            data-return=""
            data-go="channel-text"
            data-tab="board"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#ga233ce88ca" />
            </svg>
          </button>
        </header>
        <div className="dlg-b">
          {party && (
            <div className="pp-invite">
              <b>{party.title}</b>
              <span>
                {party.name} · {party.members.length}/{party.capacity}명 ·{" "}
                {party.access ?? "서버 멤버 누구나"}
              </span>
            </div>
          )}
          <InviteMemberList />
          <div className="fld">
            <span className="lb">받을 사람이 쓰는 언어</span>
            <div className="seg">
              {["한국어", "English", "日本語", "中文"].map((lang, i) => (
                <button
                  key={lang}
                  aria-pressed={locale === i}
                  className={locale === i ? "on" : ""}
                  onClick={() => setLocale(i)}
                >
                  {lang}
                </button>
              ))}
            </div>
          </div>
          <div className="qt" lang={["ko", "en", "ja", "zh"][locale]}>
            {invitation}
          </div>
          <button
            className="btn pri big blk"
            type="button"
            disabled={!inviteActive}
            data-copy={invitation}
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g12a9dc8c10" />
            </svg>
            초대 문구 복사
          </button>
          <div className="two ivc">
            <div className="fld">
              <span className="lb">서버 초대 링크</span>
              <div className="inp">
                <button
                  type="button"
                  className="t pa-link"
                  data-visit=""
                  title={link}
                  disabled={!inviteActive}
                >
                  {link}
                </button>
                <button
                  className="btn"
                  type="button"
                  data-copy={link}
                  disabled={!inviteActive}
                >
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href="/artwork.svg#g84bed30459" />
                  </svg>
                  링크 복사
                </button>
              </div>
            </div>
            <div className="fld">
              <span className="lb">초대 코드</span>
              <div className="inp">
                <span className="grow t">
                  <span className="num">{inviteCode}</span>
                </span>
              </div>
            </div>
          </div>
          <p className="mut sy-codehint">O, 0, I, i는 사용하지 않습니다</p>
          <div className="pp-ticket" data-ticket="9">
            <div className="pp-row">
              <select
                className="rev-input"
                name="ttl"
                aria-label="초대 유효기간"
                value={inviteTtl}
                onChange={(e) => {
                  const ttl = e.target.value;
                  update({
                    inviteTtl: ttl,
                    inviteUntil:
                      ttl === "0" ? null : Date.now() + Number(ttl) * 3600000,
                  });
                }}
              >
                <option value="0">만료 없음</option>
                <option value="1">1시간</option>
                <option value="24">24시간</option>
                <option value="168">7일</option>
              </select>
              <button type="button" className="btn qui" data-pp="reissue">
                코드 재발급
              </button>
              <button type="button" className="btn qui dg" data-pp="revoke">
                링크 끄기
              </button>
            </div>
            <p className="pp-note">
              {!inviteActive
                ? "링크 비활성화 완료"
                : inviteUntil
                  ? new Date(inviteUntil).toLocaleString("ko-KR") + "까지"
                  : inviteTtl === "0"
                    ? "만료 없음"
                    : "발급 후 24시간 동안 유효해요."}
            </p>
          </div>
        </div>
        <footer className="dlg-f">
          <button
            type="button"
            className="btn"
            data-tab="board"
            data-go="channel-text"
          >
            서버로 이동
          </button>
          <button className="btn pri" type="button" data-go="party-call">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g439b60590d" />
            </svg>
            음성방으로
          </button>
        </footer>
      </section>
    </>
  );
}
export function ServerRegion2() {
  return (
    <>
      <section
        className="rg t-m sqr"
        data-k="pg.main"
        data-r="본문"
        style={{
          gridRowStart: "m",
          gridColumnStart: "m",
          gridRowEnd: "m",
          gridColumnEnd: "m",
        }}
      >
        <div className="in">
          <div className="se se-one">
            <div className="se-m">
              <ChannelSeH />
              <div className="se-b">
                <div className="pp-stack">
                  <div className="pp-row">
                    <div>
                      <b>PingPong 길드 서버</b>
                      <p className="pp-note">관리자 · 길드 운영 템플릿</p>
                    </div>
                    <button className="btn" type="button" data-go="members">
                      <svg
                        className="ic"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <use href="/artwork.svg#ga96d0c3a68" />
                      </svg>
                      멤버 관리
                    </button>
                  </div>
                  <div className="pp-row">
                    <div>
                      <b>대표 게임</b>
                      <p className="pp-note">
                        판타지 RPG 게임 모드 · 자동 용어집 적용
                      </p>
                    </div>
                    <button type="button" className="btn" data-pp="game">
                      게임 변경
                    </button>
                  </div>
                  <div className="pp-row">
                    <div>
                      <b>서버 규칙</b>
                      <p className="pp-note">
                        서로 존중하고 팀 일정을 지켜 주세요.
                      </p>
                    </div>
                    <button type="button" className="btn" data-pp="rules">
                      수정
                    </button>
                  </div>
                  <div className="pp-row">
                    <div>
                      <b>환영 메시지</b>
                      <p className="pp-note">
                        환영합니다. 함께할 파티를 골라 보세요.
                      </p>
                    </div>
                    <button type="button" className="btn" data-pp="welcome">
                      수정
                    </button>
                  </div>
                  <div className="pp-row">
                    <div>
                      <b>채팅 카테고리</b>
                      <p className="pp-note">
                        위아래로 순서를 바꾸거나 채널을 분류할 수 있어요.
                      </p>
                    </div>
                    <button type="button" className="btn" data-pp="new-cat">
                      카테고리 추가
                    </button>
                  </div>
                  <div className="pp-info" data-catid="0">
                    <div className="pp-row">
                      <div>
                        <b>채팅 채널</b>
                        <p className="pp-note">일반 · 잡담</p>
                      </div>
                      <div className="pp-inline">
                        <button
                          type="button"
                          className="btn"
                          data-pp="cat-down"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="btn"
                          data-pp="cat-edit"
                        >
                          편집
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="pp-info" data-catid="1">
                    <div className="pp-row">
                      <div>
                        <b>길드 운영</b>
                        <p className="pp-note">훈련 일정 · 운영 회의</p>
                      </div>
                      <div className="pp-inline">
                        <button type="button" className="btn" data-pp="cat-up">
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn"
                          data-pp="cat-edit"
                        >
                          편집
                        </button>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="sy-item"
                    data-go="server-invites"
                  >
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g84bed30459" />
                    </svg>
                    초대 링크 관리
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
export function GuestDeviceCheck() {
  return (
    <>
      <div className="gt gt-c wide stp">
        <section className="gt-l t-b">
          <p className="brand">
            <img className="pp-lockup" src="/wordmark.svg" alt="PingPong" />
          </p>
          <div className="x-gp" />
        </section>
        <section className="gt-r t-m">
          <div className="gt-in">
            <header>
              <h1>마이크와 스피커 점검</h1>
            </header>
            <p className="pp-note">
              처음 한 번만 확인해요. 통역을 위한 음성 처리에 동의하면 입장할 수
              있어요.
            </p>
            <OnboardingTwo />
            <label className="pp-check">
              <input type="checkbox" name="audio-consent" defaultValue="on" />
              AI 음성 처리에 동의하기
            </label>
            <p className="sy-feedback" role="alert" />
            <div className="gt-f">
              <button className="btn qui" type="button" data-pp="guest-cancel">
                취소
              </button>
              <button
                className="btn pri big"
                type="button"
                data-pp="guest-ready"
              >
                점검 완료 · 음성방 입장
              </button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
export function ServerServerParty() {
  return (
    <>
      <article className="server-party" data-listing="5">
        <div className="party-description">
          <div>
            <h3>랭크 스쿼드</h3>
            <small>
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g455d43c93b" />
              </svg>
              스쿼드 1
            </small>
          </div>
          <p>짧게 브리핑하면서 같이 순위를 올려 봐요.</p>
          <div className="pp-post">
            <button
              type="button"
              className="pp-link"
              data-pp="original"
              aria-expanded="false"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#gaf9882b168" />
              </svg>
              원문
            </button>
            <p>Ranked squad · Let’s keep comms short and climb together.</p>
          </div>
        </div>
        <div className="party-members">
          <span className="av a32">
            <i style={{ "--h": "var(--hue-5)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g6df2d0b1a3" />
              </svg>
            </i>
          </span>
          <span className="av a32">
            <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g1d0dc15627" />
              </svg>
            </i>
          </span>
          <span className="av a32">
            <i style={{ "--h": "var(--hue-2)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g2738321280" />
              </svg>
            </i>
          </span>
          <span>3/4</span>
        </div>
        <div className="party-options">
          <button
            type="button"
            className="btn qui"
            data-room="5"
            data-go="channel-voice"
          >
            방 보기
          </button>
          <button
            type="button"
            className="btn join-voice"
            data-join="5"
            data-go="party-call"
          >
            바로 합류
          </button>
          <button
            type="button"
            className="sy-icon"
            data-quick=""
            aria-haspopup="menu"
            aria-label="랭크 스쿼드 더 보기"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g8778fd626b" />
            </svg>
          </button>
        </div>
      </article>
    </>
  );
}
export function PartyBoardHeader() {
  const server = useDemo((s) => s.server);
  return (
    <>
      <header className="ph sy-page-head">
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
        <h1>{server} 서버</h1>
        <div className="ph-x">
          <button className="btn qui" type="button" data-go="party-invite">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#geaa34c8adf" />
            </svg>
            서버 초대
          </button>
          <button className="btn pri" type="button" data-go="party-confirm">
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#gf1600a2ef8" />
            </svg>
            파티 만들기
          </button>
        </div>
        <PartyAccountTools />
      </header>
    </>
  );
}
export function ServerServerParty2() {
  return (
    <>
      <article className="server-party" data-listing="8">
        <div className="party-description">
          <div>
            <h3>가볍게 듀오</h3>
            <small>
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g333ab5ea7f" />
              </svg>
              도윤의 파티 · 임시
            </small>
          </div>
          <p>승패 상관없이 편하게 한 판 해요.</p>
          <div className="pp-post" />
        </div>
        <div className="party-members">
          <span className="av a32">
            <i style={{ "--h": "var(--hue-1)" } as CSSProperties}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <use href="/artwork.svg#g843f3160f8" />
              </svg>
            </i>
          </span>
          <span>1/2</span>
        </div>
        <div className="party-options">
          <button
            type="button"
            className="btn qui"
            data-room="8"
            data-go="channel-voice"
          >
            방 보기
          </button>
          <button
            type="button"
            className="btn join-voice"
            data-join="8"
            data-go="party-call"
          >
            바로 합류
          </button>
          <button
            type="button"
            className="sy-icon"
            data-quick=""
            aria-haspopup="menu"
            aria-label="가볍게 듀오 더 보기"
          >
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <use href="/artwork.svg#g8778fd626b" />
            </svg>
          </button>
        </div>
      </article>
    </>
  );
}
