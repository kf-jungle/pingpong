import { ChannelGtL } from "../../shared/layouts";
export function DraftsScreen() {
  return (
    <>
      <div className="gt gt-c wide stp">
        <ChannelGtL />
        <section className="gt-r t-m">
          <div className="gt-in">
            <header>
              <h1>새 서버 만들기</h1>
            </header>
            <div className="pa-fields pa-server">
              <div className="row g16">
                <span className="rb" data-server-img="">
                  <svg className="em" viewBox="0 0 40 40" aria-hidden="true">
                    <use href="/artwork.svg#g5216a89c75" />
                  </svg>
                </span>
                <label className="btn">
                  아이콘 올리기
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    name="server-icon"
                  />
                </label>
              </div>
              <label>
                서버 템플릿
                <select
                  className="rev-input"
                  name="template"
                  defaultValue="길드 운영"
                >
                  <option value="기본">기본</option>
                  <option value="친구들과 게임">친구들과 게임</option>
                  <option value="길드 운영">길드 운영</option>
                </select>
              </label>
              <label>
                서버 이름
                <input
                  className="rev-input"
                  maxLength={30.0}
                  name="server-name"
                  placeholder="예: 새벽 배그단"
                  defaultValue="PingPong 길드"
                />
              </label>
              <label>
                대표 게임
                <select
                  className="rev-input"
                  name="server-game"
                  defaultValue="미등록 게임"
                >
                  <option value="배틀그라운드">배틀그라운드</option>
                  <option value="오버워치 2">오버워치 2</option>
                  <option value="발로란트">발로란트</option>
                  <option value="리그 오브 레전드">리그 오브 레전드</option>
                  <option value="로스트아크">로스트아크</option>
                  <option value="마인크래프트">마인크래프트</option>
                  <option value="미등록 게임">미등록 게임</option>
                </select>
              </label>
              <div className="pa-draft">
                <input
                  className="rev-input"
                  name="custom-game"
                  aria-label="게임 이름"
                  placeholder="게임 이름"
                  maxLength={35.0}
                  defaultValue="판타지 RPG"
                />
                <div className="pp-drafts" role="status">
                  <b>AI 용어 초안 검토</b>
                  <p className="pp-note">
                    선택한 뜻만 이 서버의 해당 게임에 적용해요.
                  </p>
                  <div className="pa-check">
                    <label>
                      <input
                        type="checkbox"
                        defaultValue="어그로"
                        defaultChecked
                      />
                      어그로
                    </label>
                    <input
                      className="rev-input"
                      aria-label="어그로 뜻"
                      defaultValue="적의 공격이 특정 대상에 집중되는 상태"
                      maxLength={100.0}
                    />
                  </div>
                  <div className="pa-check">
                    <label>
                      <input
                        type="checkbox"
                        defaultValue="딜컷"
                        defaultChecked
                      />
                      딜컷
                    </label>
                    <input
                      className="rev-input"
                      aria-label="딜컷 뜻"
                      defaultValue="공격을 잠시 멈추는 행동"
                      maxLength={100.0}
                    />
                  </div>
                </div>
              </div>
              <div className="pa-auto mut" hidden>
                게임 용어집이 모든 음성방에 자동으로 적용돼요.
              </div>
              <div className="row g16">
                <b>처음 만들 채널</b>
                <label className="pa-check">
                  <input
                    type="checkbox"
                    defaultChecked
                    name="init0"
                    defaultValue="on"
                  />
                  공지
                </label>
                <label className="pa-check">
                  <input
                    type="checkbox"
                    defaultChecked
                    name="init1"
                    defaultValue="on"
                  />
                  파티 모집
                </label>
                <label className="pa-check">
                  <input
                    type="checkbox"
                    defaultChecked
                    name="init2"
                    defaultValue="on"
                  />
                  로비
                </label>
              </div>
              <p className="sy-feedback" role="alert" />
            </div>
            <div className="gt-f">
              <button
                className="btn qui"
                type="button"
                data-return=""
                data-go="home"
              >
                취소
              </button>
              <button type="button" className="btn pri big" data-new-server="">
                서버 만들기
              </button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
