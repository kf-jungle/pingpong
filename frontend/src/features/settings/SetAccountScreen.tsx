import { Agent } from "../agent/Agent";
import {
  SettingsDiv,
  SettingsRegion2,
  SettingsSeH,
} from "../../shared/layouts";
export function SetAccountScreen() {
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
        <SettingsRegion2 />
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
                <SettingsSeH />
                <div className="se-b">
                  <div>
                    <div className="set">
                      <div className="grow">
                        <p>이메일</p>
                        <p className="mut sm">doyun@example.com</p>
                      </div>
                      <button className="btn" type="button">
                        바꾸기
                      </button>
                    </div>
                    <div className="set">
                      <div className="grow">
                        <p>Google 계정</p>
                        <p className="mut sm">연결됨</p>
                      </div>
                      <button className="btn qui" type="button">
                        연결 끊기
                      </button>
                    </div>
                    <div className="set">
                      <div className="grow">
                        <p>비밀번호</p>
                        <p className="mut sm">3개월 전에 바꿈</p>
                      </div>
                      <button className="btn" type="button" data-go="password">
                        비밀번호 바꾸기
                      </button>
                    </div>
                    <div className="set">
                      <div className="grow">
                        <p>기기 간 설정 맞추기</p>
                        <p className="mut sm">
                          로그인한 모든 기기에서 화면, 알림, 단축키 설정을 함께
                          씁니다.
                        </p>
                      </div>
                      <button
                        className="sw"
                        type="button"
                        role="switch"
                        aria-checked="true"
                        aria-label="기기 간 설정 맞추기"
                        data-pp="sync"
                      />
                    </div>
                    <div className="pp-sync" role="status" />
                  </div>
                  <SettingsDiv />
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <Agent />
    </>
  );
}
