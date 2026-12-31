import { useEffect } from "react";
import "./privacyNotice.css";

// 저장하는 정보나 보관 기간, 보내는 곳이 바뀌면 같은 PR에서 이 글과 날짜를 고친다.
const updatedAt = "2026년 12월 31일";

const stored = [
  [
    "회원 정보",
    "이메일, 비밀번호(원래 값 대신 해시로 저장), Google 계정 번호, 닉네임과 번호, 언어, 동의 여부와 시각",
    "삭제를 요청할 때까지",
  ],
  [
    "가입 중인 정보",
    "가입을 마치지 않은 이메일과 Google 계정 번호",
    "마지막 사용 후 30분, 게스트로 쓰던 브라우저는 24시간",
  ],
  [
    "이메일 인증번호",
    "인증번호와 이메일(해시로 저장), 요청 횟수",
    "인증번호 10분, 요청 횟수 1일",
  ],
  [
    "로그인 실패 횟수",
    "이메일(해시로 저장), 연속으로 틀린 횟수와 마지막 시각",
    "회원은 로그인에 성공하거나 비밀번호를 바꿀 때까지, 가입하지 않은 이메일은 마지막 실패 후 약 30일",
  ],
  [
    "접속 IP",
    "인증번호 요청과 로그인 실패 횟수 제한",
    "인증번호 요청 1일, 로그인 실패 1시간",
  ],
  [
    "방 정보",
    "방 이름, 닉네임, 언어, 통역 설정, 입장·퇴장 시각, 방 용어집",
    "방이 빌 때까지",
  ],
  [
    "목소리 샘플 (선택)",
    "직접 등록한 녹음",
    "방에서 쓰지 않으면 등록 후 1시간, 쓰면 쓰던 방이 모두 빌 때까지. 회원은 최소 1시간",
  ],
  ["방별 동의 기록", "항목별 동의 여부와 시각", "게스트 24시간, 회원 30일"],
  [
    "통역 품질 기록",
    "방 번호, 언어, 말한 시각, 처리 시간과 결과. 말한 내용은 없음",
    "정해진 기간 없음",
  ],
  [
    "로그인 상태",
    "회원과 게스트를 알아보는 쿠키 값",
    "마지막 사용 후 게스트 24시간, 회원 30일",
  ],
  ["AI 사용 횟수", "하루 사용 횟수 제한", "2일"],
  ["서버", "서버와 채널 이름, 소속 회원과 역할", "삭제를 요청할 때까지"],
  [
    "이 브라우저",
    "언어, 마이크와 스피커 설정, 초대 문구 말투",
    "브라우저에서 지울 때까지",
  ],
] as const;

const processed = [
  ["음성 통역", "서울에 있는 PingPong 서버(AWS). 다른 회사의 AI로 보내지 않음"],
  [
    "AI 기능",
    "OpenAI(국외). 직접 적은 글, 방 이름, 게임, 고른 언어와 말투. 음성은 보내지 않음. 모델 학습에 쓰이지 않음. 오남용 확인을 위해 최대 30일 보관될 수 있음",
  ],
  ["Google 로그인", "이메일과 계정 번호를 받음"],
  [
    "계정 메일",
    "서울에 있는 AWS의 메일 서비스(SES). 받는 이메일과 인증번호, 비밀번호 변경 같은 계정 안내를 보냄",
  ],
] as const;

/** 로그인이나 통화와 상관없이 누구나 읽는 화면이다. */
export function PrivacyNotice() {
  useEffect(() => {
    document.title = "개인정보 안내 · PingPong";
  }, []);
  return (
    <main className="privacy">
      <h1>개인정보 안내</h1>
      <p>PingPong은 부트캠프 팀 프로젝트입니다. {updatedAt} 기준.</p>
      <h2 id="privacy-stored">저장하는 정보</h2>
      <table aria-labelledby="privacy-stored">
        <thead>
          <tr>
            <th scope="col">정보</th>
            <th scope="col">내용</th>
            <th scope="col">보관 기간</th>
          </tr>
        </thead>
        <tbody>
          {stored.map(([name, content, period]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{content}</td>
              <td>{period}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>저장하지 않는 정보</h2>
      <p>통화 음성, 통화 중에 받아쓴 글과 번역문</p>
      <h2>처리하는 곳</h2>
      <dl>
        {processed.map(([name, content]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{content}</dd>
          </div>
        ))}
      </dl>
      <h2>삭제 요청</h2>
      <p>
        PingPong 팀원에게 알려 주세요. 아는 팀원이 없으면{" "}
        <a href="https://github.com/kf-jungle/pingpong/issues">GitHub 이슈</a>로
        남겨 주세요. 이슈는 누구나 볼 수 있으니 이메일이나 이름은 적지 마세요.
      </p>
    </main>
  );
}

/** 동의 내용을 읽는 창에 붙인다. 적던 가입·입장 내용이 남도록 새 탭으로 연다. */
export function PrivacyLink() {
  return (
    <a
      className="privacy-link"
      href="/privacy"
      target="_blank"
      rel="noopener noreferrer"
    >
      개인정보 안내<span className="sr-only"> (새 탭)</span>
    </a>
  );
}
