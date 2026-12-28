import type { ScreenId } from "../../app/screens";
export const settings = {
  "set-profile": "프로필",
  "set-server-profile": "서버별 프로필",
  "set-account": "계정과 로그인",
  "set-privacy": "개인정보와 차단",
  "set-voice": "마이크와 스피커",
  "set-translate": "통역 언어와 자막",
  "set-filter": "번역 표현",
  "set-agent": "AI 에이전트",
  "set-camera": "카메라",
  "set-notify": "알림",
  "set-display": "화면",
  "set-keys": "단축키",
} satisfies Partial<Record<ScreenId, string>>;

export type Page = {
  title: string;
  empty?: string;
  search?: string;
  fields?: string[];
  submit?: string;
  links?: ScreenId[];
  chat?: boolean;
  room?: boolean;
};

// 목록은 비워 두고, 연결 전인 작성·저장 작업은 서버에 보내지 않는다.
export const panels = {
  home: { title: "파티 찾기" },
  "party-invite": {
    title: "서버 초대 보내기",
    search: "친구 검색",
    empty: "초대할 서버와 친구를 선택해 주세요.",
    submit: "초대 보내기",
  },
  "party-confirm": {
    title: "파티 설정 확인",
    room: true,
    empty: "파티방을 만들면 설정을 확인할 수 있어요.",
  },
  "call-member": {
    title: "팀원별 통역과 소리",
    empty: "현재 조절할 음성 참여자가 없어요.",
    links: ["party-call"],
  },
  "call-queue": {
    title: "긴급 지시와 재생 순서",
    empty: "대기 중인 발화가 없어요.",
    links: ["party-call"],
  },
  "call-fix": {
    title: "오역 바로잡기",
    fields: ["발화 원문", "수정할 번역"],
    submit: "수정 요청",
  },
  "share-pick": {
    title: "화면 공유 고르기",
    empty: "공유할 화면을 선택하지 않았어요.",
    submit: "화면 공유",
  },
  watch: {
    title: "방송 보기",
    empty: "현재 시청할 방송이 없어요.",
    links: ["viewers", "share-pick"],
  },
  viewers: {
    title: "방송 시청자 목록",
    empty: "표시할 시청자가 없어요.",
    links: ["watch"],
  },
  overlay: {
    title: "게임 오버레이",
    fields: ["표시 위치", "자막 크기"],
    submit: "적용",
  },
  desktop: {
    title: "데스크톱 앱",
    empty: "데스크톱 앱을 준비하고 있어요.",
    submit: "다운로드",
  },
  video: {
    title: "영상 통화",
    empty: "진행 중인 영상 통화가 없어요.",
    links: ["friends"],
  },
  "channel-edit": {
    title: "메시지 고치기와 서식",
    fields: ["메시지"],
    submit: "수정",
    links: ["channel-text"],
  },
  "channel-delete": {
    title: "채널 삭제",
    fields: ["채널 이름"],
    submit: "채널 삭제",
    links: ["channel-settings"],
  },
  "voice-warning": {
    title: "발언자 경고",
    fields: ["발언자", "경고 사유"],
    submit: "경고 보내기",
  },
  "bulk-delete": {
    title: "메시지 한꺼번에 삭제",
    fields: ["기간", "대상"],
    submit: "삭제",
  },
  sanction: {
    title: "타임아웃, 내보내기, 차단",
    fields: ["대상", "사유"],
    submit: "적용",
    links: ["members"],
  },
  "room-chat": { title: "음성방 채팅", chat: true, links: ["party-call"] },
  slash: { title: "슬래시 명령어", fields: ["명령어"], submit: "실행" },
  plugin: { title: "전적 조회 연결", fields: ["게임 계정"], submit: "연결" },
  "rec-start": {
    title: "기록 요청",
    empty: "대화 기록은 참여자의 동의가 필요해요.",
    submit: "기록 요청",
    links: ["rec-query"],
  },
  "rec-delete": {
    title: "기록 삭제",
    empty: "삭제할 대화 기록이 없어요.",
    submit: "삭제",
  },
  "rec-end": {
    title: "기록 중지",
    empty: "진행 중인 기록이 없어요.",
    submit: "기록 중지",
  },
  meaning: {
    title: "통역 확인",
    empty: "선택한 발화가 없어요.",
    links: ["call-fix"],
  },
  "terms-panel": {
    title: "방 용어집",
    empty: "방에서 용어집을 확인할 수 있어요.",
    links: ["glossary", "term-add"],
  },
  "term-recommend": {
    title: "추천 용어",
    empty: "표시할 추천 용어가 없어요.",
    links: ["glossary"],
  },
  "server-menu": {
    title: "서버 전환",
    empty: "참여 중인 서버가 없어요.",
    links: ["explore", "server-options"],
  },
  "game-edit": {
    title: "대표 게임 변경",
    fields: ["게임 이름"],
    submit: "변경",
  },
  drafts: {
    title: "용어 초안 검토",
    empty: "검토할 용어가 없어요.",
    links: ["glossary"],
  },
  "text-new": {
    title: "채팅방 만들기",
    fields: ["채팅방 이름"],
    submit: "채팅방 만들기",
  },

  explore: { title: "게임별 서버 찾기" },
  friends: {
    title: "친구",
    search: "이름이나 번호로 찾기",
    empty: "아직 추가한 친구가 없어요.",
    links: ["friend-requests", "dm-group", "blocked"],
  },
  "friend-requests": {
    title: "친구 요청",
    fields: ["이름 또는 사용자 번호"],
    submit: "친구 요청 보내기",
    empty: "받은 친구 요청이 없어요.",
    links: ["friends"],
  },
  blocked: {
    title: "차단 목록",
    empty: "차단한 사용자가 없어요.",
    links: ["friends"],
  },
  "profile-card": {
    title: "프로필",
    empty: "선택한 사용자가 없어요.",
    links: ["friends"],
  },
  "status-menu": {
    title: "내 상태 바꾸기",
    fields: ["상태 메시지"],
    submit: "상태 저장",
  },
  search: {
    title: "대화 찾기",
    search: "메시지 검색",
    empty: "검색할 대화가 없어요.",
    links: ["dm", "channel-text"],
  },
  dm: {
    title: "개인 메시지",
    chat: true,
    links: ["friends", "dm-group", "dm-call", "video"],
  },
  "dm-group": {
    title: "그룹 대화 만들기",
    search: "친구 검색",
    empty: "그룹에 추가할 친구가 없어요.",
    submit: "그룹 만들기",
  },
  "dm-call": {
    title: "개인 음성 통화",
    empty: "통화할 친구를 선택해 주세요.",
    links: ["friends"],
  },
  "party-call": {
    title: "파티 통화",
    room: true,
    empty: "참여 중인 파티방이 없어요.",
  },
  "party-board": {
    title: "파티 모집",
    search: "파티 찾기",
    empty: "표시할 모집 글이 없어요.",
    room: true,
    links: ["channel-text", "channel-voice"],
  },
  "channel-text": {
    title: "텍스트 채널",
    chat: true,
    links: [
      "channel-notice",
      "channel-forum",
      "channel-voice",
      "channel-create",
      "server-options",
    ],
  },
  "channel-notice": {
    title: "공지 채널",
    empty: "등록된 공지가 없어요.",
    links: ["channel-text"],
  },
  "channel-forum": {
    title: "포럼 채널",
    search: "게시글 검색",
    empty: "등록된 게시글이 없어요.",
    links: ["channel-text"],
  },
  "channel-voice": {
    title: "음성 채널",
    room: true,
    links: ["channel-stage", "party-board"],
  },
  "channel-stage": {
    title: "스테이지 채널",
    empty: "진행 중인 스테이지가 없어요.",
    links: ["channel-voice"],
  },
  "channel-create": {
    title: "채널 만들기",
    fields: ["채널 이름", "채널 설명"],
    submit: "채널 만들기",
    links: ["channel-settings"],
  },
  "channel-settings": {
    title: "채널 권한",
    fields: ["채널 이름", "접근 권한"],
    submit: "변경사항 저장",
    links: ["channel-text"],
  },
  "server-options": {
    title: "서버 설정 및 규칙",
    fields: ["서버 이름", "서버 소개", "서버 규칙"],
    submit: "저장",
    links: [
      "server-invites",
      "glossary",
      "members",
      "roles",
      "automod",
      "audit",
    ],
  },
  "server-invites": {
    title: "초대 링크 관리",
    empty: "발급된 서버 초대 링크가 없어요.",
    submit: "초대 링크 만들기",
    links: ["server-options"],
  },
  glossary: {
    title: "용어집",
    search: "용어 검색",
    empty: "등록된 서버 용어가 없어요.",
    links: ["term-add", "server-options"],
  },
  "term-add": {
    title: "용어 추가",
    fields: ["원문", "번역"],
    submit: "추가",
    links: ["glossary"],
  },
  members: {
    title: "멤버 관리",
    search: "멤버 검색",
    empty: "표시할 멤버가 없어요.",
    links: ["roles", "bans", "server-options"],
  },
  roles: {
    title: "역할 만들기",
    fields: ["역할 이름", "권한"],
    submit: "역할 만들기",
    links: ["members"],
  },
  automod: {
    title: "자동 관리",
    fields: ["금지 단어", "예외 단어"],
    submit: "저장",
    links: ["review", "bans"],
  },
  report: { title: "신고", fields: ["신고 사유"], submit: "신고하기" },
  review: {
    title: "신고 검토",
    empty: "접수된 신고가 없어요.",
    links: ["server-options"],
  },
  bans: {
    title: "차단 목록",
    empty: "차단된 멤버가 없어요.",
    links: ["members"],
  },
  audit: {
    title: "감사 로그",
    empty: "표시할 변경 내역이 없어요.",
    links: ["server-options"],
  },
  thread: { title: "메시지 스레드", chat: true, links: ["channel-text"] },
  upload: { title: "파일 올리기", submit: "업로드", links: ["channel-text"] },
  schedule: {
    title: "예약 전송",
    fields: ["메시지", "예약 시간"],
    submit: "예약",
    links: ["channel-text"],
  },
  "rec-query": {
    title: "기록에 질문",
    empty: "조회할 대화 기록이 없어요.",
    fields: ["질문"],
    submit: "질문하기",
  },
  "round-report": {
    title: "이번 판 통역",
    empty: "표시할 통역 기록이 없어요.",
    links: ["rec-query", "rec-start"],
  },
} satisfies Partial<Record<ScreenId, Page>>;

// 실제 세션이 필요한 결과·오류 화면에서는 가짜 완료 상태를 만들지 않는다.
export const parents = {
  "dm-warning": "dm",
  "call-fallback": "party-call",
  "call-reconnect": "party-call",
  "call-leave": "party-call",
  mention: "channel-text",
  "preview-text": "dm",
  "preview-voice": "dm-call",
  clarify: "slash",
  shared: "set-agent",
  "rec-wait": "rec-start",
  "rec-live": "rec-start",
  "rec-sample": "rec-start",
  "rec-join": "rec-start",
  "rec-stop": "rec-end",
  "rec-alex": "rec-start",
  "rec-me": "rec-start",
  "rec-refuse": "rec-start",
  "no-cc": "party-call",
  "no-cc-chat": "room-chat",
  reported: "meaning",
  correction: "call-fix",
  corrected: "meaning",
  "my-meaning": "meaning",
  "my-corrected": "meaning",
  "options-admin": "server-options",
  "invite-active": "server-invites",
  "invite-reset": "server-invites",
  "invite-off": "server-invites",
  "invite-ended": "server-invites",
  "guest-board": "party-board",
  "post-original": "party-board",
  "chat-casual": "channel-text",
  "block-confirm": "blocked",
  "error-closed": "party-board",
  "error-private": "party-board",
  "error-friends": "friends",
  "error-fix": "call-fix",
  "error-sync": "set-account",
  "error-upload": "upload",
  "error-text": "channel-text",
  "error-draft": "drafts",
  "error-term": "glossary",
} satisfies Partial<
  Record<ScreenId, keyof typeof panels | keyof typeof settings>
>;
