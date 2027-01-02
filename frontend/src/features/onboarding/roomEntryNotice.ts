// 실제 초대 입장 안내와 시연용 영수증 동의문을 구분한다.
import {
  translation,
  additional_transfer,
} from "../../../../contracts/examples/guest-consent-v6.json";
import type { RoomEntry } from "./consent";

// 서버는 이 버전의 동의만 받는다. 문구를 바꾸면 서버의 버전도 함께 올린다.
export const roomEntryNotice = {
  version: "room-entry-v5",
  terms:
    "실제 통화방에 입장합니다. 닉네임과 말할 언어·들을 언어는 방 참여자 표시와 통역 설정에 사용합니다. 다른 사람을 사칭하거나 대화를 무단 녹음·공유하지 마세요. 약관에 동의하지 않으면 게스트로 입장할 수 없고 입장 후 언제든 퇴장할 수 있습니다.",
  speech:
    "입장하려면 음성 사용과 AI 통역 처리에 동의해야 합니다. 마이크는 직접 켤 때만 권한을 요청합니다. 마이크를 켜면 음성이 통화와 통역을 위해 처리될 수 있습니다. 개인 목소리 등록·복제와 대화 기록 저장은 선택입니다. 기본값은 두 항목 모두 미동의입니다. 두 선택 항목에 동의하지 않아도 기본 목소리로 통역을 이용할 수 있습니다.",
  translation: `${translation} 통역음을 만들 때는 번역문, 들을 언어와 기본 목소리 정보를 음성 합성에 사용합니다.`,
  additional_transfer: `${additional_transfer} 실제 처리 경로의 서버 지역과 원문 로그 보관 여부·기간, 학습 사용 여부는 확인 후 별도로 안내합니다. 확인되지 않은 외부 AI 처리 경로는 실제 참여자 데이터 대신 모의 응답으로 검증합니다. 실제 호출 전 처리 안내와 동의 범위를 확인합니다.`,
  ai_text:
    "AI 기능을 쓰면 직접 적은 글과 방 이름, 게임 정보를 OpenAI로 보내 방 설정 초안, 초대 문구, 용어 번역 같은 결과를 만듭니다. 이 기능에는 음성을 보내지 않습니다.",
  call_text:
    "통화 중에 받아쓴 글과 번역문은 통역을 바로잡기 위해 최대 30분 보관하고, 말한 사람이 방을 나가면 지웁니다. 참여자가 통역 확인을 요청하면 그 말의 글과 번역문을 OpenAI로 보내 역번역과 뜻 후보를 만듭니다. 이때 음성은 보내지 않습니다.",
  voice_command:
    "통화 중에 “핑퐁아”라고 불러 명령하면 그 명령을 받아쓴 글과 방 참여자의 닉네임, 용어집에 등록된 참여자의 별명을 OpenAI로 보내 무엇을 바꿀지 알아냅니다. 이때 음성은 보내지 않습니다.",
  history:
    "방별 동의 변경 이력은 게스트 24시간, 회원 최대 30일 보관한 뒤 자동 삭제합니다. 일시적인 재접속에서는 동의 상태를 유지하고 기존 참여 세션이 끝난 후 다시 입장하면 동의를 다시 확인합니다.",
};

export function entryNoticeBody(entry: RoomEntry) {
  return {
    notice_version: roomEntryNotice.version,
    terms_accepted: entry.termsAccepted,
  };
}
