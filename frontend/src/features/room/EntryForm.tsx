import { partyListPath } from "../party/partyNavigation";
import { AvailableRoom, ElsewhereCheck } from "./RoomRecovery";
import { useMember } from "../account/account";
import { accountNotice } from "../account/accountNotice";
import { GoogleLogin } from "../account/GoogleLogin";
import { restoreAccountVoice, useVoiceOwner } from "../voice/sample";
import { rememberReturnPath } from "../account/returnPath";
import { Capacity, RequiredField } from "./formFields";
import { RoomLanguages } from "./RoomLanguages";
import { ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { flushSync } from "react-dom";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useIsMutating, useQuery } from "@tanstack/react-query";
import { RoomDialog } from "./RoomDialog";
import { servers, switchServer } from "../../app/store";
import { ApiError } from "../../shared/api/client";
import { PrivacyLink } from "../account/PrivacyNotice";
import { ReentryDenied } from "./ReentryDenied";
import { roomEntryNotice } from "../onboarding/roomEntryNotice";
import {
  entryOutcomeUnknown,
  gameName,
  games,
  inRoomElsewhere,
  isReentryDenied,
  languages,
  mapName,
  nameLengthError,
  nicknameLimit,
  roomNameLimit,
  roomEntryError,
  roomError,
  type Preview,
} from "./roomApi";
import {
  entryWarning,
  canRetryInvite,
  needsConfirmation,
} from "./entryWarning";
import { useSession } from "./session";
import { savedLanguages } from "./savedLanguages";
import { roomDraftSchema, type RoomDraft } from "./roomDraft";
import { entryKey, useRoomEntry } from "./useRoomEntry";

function options(list: Record<string, string>) {
  return Object.entries(list).map(([key, name]) => (
    <option key={key} value={key}>
      {name}
    </option>
  ));
}

const glossaryNotice = "게임에 연결된 기본 용어가 있으면 적용해요.";

type FieldName = "room" | "nickname" | "terms_accepted" | "ai_processing";
type FieldErrors = Partial<Record<FieldName, string>>;

function nameError(label: string, value: unknown, limit: number) {
  const text = String(value ?? "");
  return text.trim()
    ? nameLengthError(text, limit)
    : `${label}을 입력해 주세요.`;
}

function entryErrors(data: FormData, settings: boolean): FieldErrors {
  if (settings)
    return { room: nameError("방 이름", data.get("room"), roomNameLimit) };
  const consentError = (name: string) =>
    data.has(name) ? "" : "필수 항목에 동의해 주세요.";
  return {
    nickname: nameError("닉네임", data.get("nickname"), nicknameLimit),
    terms_accepted: consentError("terms_accepted"),
    ai_processing: consentError("ai_processing"),
  };
}

type FieldState = {
  errors: FieldErrors;
  clearError: (...names: FieldName[]) => void;
};

function RoomSettings({
  temporary,
  draft,
  errors,
  clearError,
}: { temporary: boolean; draft?: RoomDraft } & FieldState) {
  const { state } = useLocation();
  const [game, setGame] = useState<string>(
    draft?.game ??
      (typeof state?.game === "string" && Object.hasOwn(games, state.game)
        ? state.game
        : "pubg"),
  );
  const [capacity, setCapacity] = useState(draft?.capacity ?? 4);
  return (
    <fieldset className="room-fields room-settings">
      <legend>방 설정</legend>
      <RequiredField
        label="방 이름"
        name="room"
        placeholder="예) 듀오 연습"
        defaultValue={draft?.name}
        error={errors.room}
        onChange={() => clearError("room")}
      />
      <label>
        게임
        <select
          name="game"
          value={game}
          onChange={(event) => setGame(event.target.value)}
        >
          {options(games)}
        </select>
      </label>
      {draft?.map && draft.game === game && (
        <input type="hidden" name="map" value={draft.map} />
      )}
      <Capacity value={capacity} onChange={setCapacity} />
      {temporary && !draft && !state?.recruit ? (
        <input type="hidden" name="visibility" value="private" />
      ) : (
        <>
          <label className="room-wide">
            공개 범위
            <select
              name="visibility"
              defaultValue={
                draft?.visibility ?? (state?.recruit ? "public" : "private")
              }
            >
              <option value="private">비공개 · 초대만</option>
              <option value="public">공개</option>
            </select>
          </label>
          {!temporary && <p>{glossaryNotice}</p>}
        </>
      )}
    </fieldset>
  );
}

const consentNotices = [
  {
    name: "terms_accepted",
    title: "게스트 이용약관",
    required: true,
    paragraphs: [roomEntryNotice.terms],
  },
  {
    name: "ai_processing",
    title: "음성 사용 및 실시간 AI 통역 처리",
    required: true,
    paragraphs: [
      roomEntryNotice.speech,
      roomEntryNotice.translation,
      roomEntryNotice.additional_transfer,
      roomEntryNotice.ai_text,
      roomEntryNotice.call_text,
      roomEntryNotice.voice_command,
      roomEntryNotice.history,
    ],
  },
  {
    name: "voice_sample",
    title: "내 목소리로 통역하기",
    required: false,
    paragraphs: [
      "마이크를 켜면 최대 1분 동안 내 말소리 3초를 녹음해 이번 방에서만 통역에 사용해요.",
      "내 목소리에서 등록을 취소할 수 있어요. 복제를 끄거나 방을 나가면 녹음과 목소리 특징을 삭제해요.",
    ],
  },
  {
    name: "transcript",
    title: "대화 기록 저장",
    required: false,
    paragraphs: [
      "이 방의 참여자 모두가 동의할 때만 대화 기록을 저장해요. 동의하지 않아도 통화와 통역을 이용할 수 있어요.",
      "입장 후에도 방 설정에서 대화 기록 저장 동의를 변경할 수 있어요.",
    ],
  },
] as const;

/** 창으로 여는 안내. `version`이 없으면 방 입장 안내다. */
type OpenedNotice = {
  title: string;
  paragraphs: readonly string[];
  version?: string;
};
type Consents = Record<(typeof consentNotices)[number]["name"], boolean>;

/** 회원이 여기서 동의하면 계정의 동의가 켜진다. 계정 안내를 보여 준다. */
const memberAiNotice: OpenedNotice = {
  title: "음성 사용 및 실시간 AI 통역 처리",
  paragraphs: [...accountNotice.ai, roomEntryNotice.history],
  version: accountNotice.version,
};

function RoomNickname({
  initialNickname,
  errors,
  clearError,
}: { initialNickname?: string } & FieldState) {
  // 입장 직전 계정명이 갱신돼도 응답 유실 후 같은 본문과 요청 ID로 재시도한다.
  const [nickname] = useState(initialNickname);
  return (
    <RequiredField
      label="닉네임"
      name="nickname"
      defaultValue={nickname}
      error={errors.nickname}
      onChange={() => clearError("nickname")}
    />
  );
}

function Profile({
  includeVoice,
  consents,
  setConsents,
  openNotice,
  errors,
  clearError,
}: {
  includeVoice: boolean;
  consents: Consents;
  setConsents: (consents: Consents) => void;
  openNotice: (item: OpenedNotice) => void;
} & FieldState) {
  const member = useMember();
  // 개발용 화면에서는 계정 게이트를 건너뛰므로 실제 로그인 여부를 확인한다.
  useEffect(() => {
    if (import.meta.env.DEV && !member)
      void restoreAccountVoice().catch(() => {});
  }, [member]);
  const [saved] = useState(() => {
    const local = savedLanguages();
    return {
      speakLang: member?.speakLang ?? local.speakLang,
      listenLang: member?.listenLang ?? local.listenLang,
    };
  });
  const errorId = useId();
  const consentError = errors.terms_accepted || errors.ai_processing;
  return (
    <>
      <fieldset className="room-fields">
        <legend className="sr-only">내 프로필</legend>
        <RoomNickname
          key={member ? `member:${member.userId}` : "guest"}
          initialNickname={member?.nickname}
          errors={errors}
          clearError={clearError}
        />
        <RoomLanguages {...saved} />
      </fieldset>
      <fieldset className="room-consents">
        <legend className="sr-only">통역 및 기록 동의</legend>
        {consentNotices.map((item) => {
          if (item.name === "voice_sample" && !includeVoice) return null;
          // 회원은 계정에 이미 동의한 항목을 다시 묻지 않고 요청에만 넣는다.
          if (
            member &&
            (item.name === "terms_accepted" ||
              (item.name === "ai_processing" && member.aiProcessing === true))
          )
            return (
              <input
                key={item.name}
                type="hidden"
                name={item.name}
                value="on"
              />
            );
          const invalid = item.required && !!errors[item.name];
          return (
            <div className="room-consent-row" key={item.name}>
              <label>
                <input
                  type="checkbox"
                  name={item.name}
                  checked={consents[item.name]}
                  onChange={({ currentTarget: { checked } }) => {
                    setConsents({ ...consents, [item.name]: checked });
                    if (item.required) clearError(item.name);
                  }}
                  required={item.required}
                  aria-invalid={invalid}
                  aria-describedby={invalid ? errorId : undefined}
                />
                {item.required ? <strong>필수</strong> : <span>선택</span>}
                {item.name === "voice_sample" ? (
                  <span className="room-voice-choice">
                    {item.title}
                    <small>통화 중 3초 녹음 · 퇴장 시 삭제</small>
                  </span>
                ) : (
                  item.title
                )}
              </label>
              <button
                type="button"
                aria-label={item.title + " 보기"}
                aria-haspopup="dialog"
                onClick={() =>
                  openNotice(
                    member && item.name === "ai_processing"
                      ? memberAiNotice
                      : item,
                  )
                }
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          );
        })}
        {consentError && (
          <p className="room-error" id={errorId}>
            {consentError}
          </p>
        )}
      </fieldset>
    </>
  );
}

function AllConsents({
  includeVoice,
  consents,
  disabled,
  onChange,
}: {
  includeVoice: boolean;
  consents: Consents;
  disabled?: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const selected = [
    consents.terms_accepted,
    consents.ai_processing,
    consents.transcript,
  ];
  if (includeVoice) selected.push(consents.voice_sample);
  const all = selected.every(Boolean);
  return (
    <label className="room-consent-all">
      <input
        type="checkbox"
        ref={(node) => {
          if (node) node.indeterminate = !all && selected.some(Boolean);
        }}
        checked={all}
        disabled={disabled}
        onChange={onChange}
      />
      전체 동의
    </label>
  );
}

function InviteBanner({ info }: { info: Preview }) {
  return (
    <header className="room-banner">
      <p>임시방에 초대받았어요</p>
      <h1>{info.name}</h1>
      <p>
        {[
          gameName(info.game),
          info.map && mapName(info.game, info.map),
          `현재 ${info.participants}/${info.capacity}명`,
          info.langs.map((lang) => languages[lang]).join(", "),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </header>
  );
}

type Invitation = {
  code: string;
  preview: Preview;
  checking: boolean;
  refreshError: Error | null;
  refresh: () => Promise<{ isSuccess: boolean }>;
};

// 오류는 누른 버튼 위에 끼어들어, 버튼이 화면 맨 아래에 있으면 일부가 화면 밖으로 밀린다.
const reveal = (error: HTMLElement | null) =>
  error?.scrollIntoView?.({ block: "nearest" });

const noConsents: Consents = {
  terms_accepted: false,
  ai_processing: false,
  voice_sample: false,
  transcript: false,
};

export function EntryForm({ invite }: { invite?: Invitation }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const member = useMember();
  const voiceOwner = useVoiceOwner();
  const includeVoice = !member && !voiceOwner;
  const serverDemo = import.meta.env.DEV && !invite && state?.guest !== true;
  const formRef = useRef<HTMLFormElement>(null);
  const [notice, setNotice] = useState<OpenedNotice | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [consents, setConsents] = useState(noConsents);
  // 다른 탭에서 계정을 바꾸면 안내도 달라진다. 앞사람이 체크한 동의를 이어받지 않는다.
  const [asked, setAsked] = useState(member?.userId);
  if (asked !== member?.userId) {
    setAsked(member?.userId);
    setConsents(noConsents);
  }
  // AI 창에서 이미 확인한 방 설정은 채워 두고, 남은 프로필과 동의부터 받는다.
  const [draft] = useState(
    () =>
      (!invite && roomDraftSchema.safeParse(state?.draft).data) || undefined,
  );
  const [step, setStep] = useState<"server" | "settings" | "profile">(
    draft ? "profile" : serverDemo ? "server" : "settings",
  );
  const [server, setServer] = useState("");
  const serverParty = serverDemo && step === "server";
  const settings = !invite && step === "settings";
  const profile = !invite && step === "profile";
  const submitting = useRef(false);
  const advanced = useRef(false);
  const action = invite ? "join" : "create";
  const [confirmation, setConfirmation] = useState<FormData | null>(null);

  const entering = useIsMutating({ mutationKey: entryKey }) > 0;
  const enter = useRoomEntry();
  const errorCode = enter.error instanceof ApiError ? enter.error.code : null;
  const uncertain = enter.isError && entryOutcomeUnknown(enter.error);
  const [recovering, setRecovering] = useState(false);
  const full =
    invite &&
    ((!recovering && invite.preview.participants >= invite.preview.capacity) ||
      errorCode === "ROOM_FULL");
  const recovery = useQuery({
    queryKey: ["room", "retry", invite?.code],
    queryFn: () => (invite ? canRetryInvite(invite.code) : false),
    enabled: !!full && needsConfirmation("join"),
    networkMode: "always",
    gcTime: 0,
    retry: false,
  });
  const invalid =
    errorCode === "INVITE_EXPIRED" || errorCode === "INVITE_NOT_FOUND";
  const busy = entering || enter.isPending || invite?.checking;
  // 요청을 보내면 결과를 모르는 입장으로 먼저 기록된다. 그 값으로 복귀 칸을 숨기면 화면이 밀리므로, 처리 중에는 보내기 전 값을 쓴다.
  const unconfirmed = enter.isPending
    ? enter.variables.unconfirmed
    : needsConfirmation(action);
  const hideProfile =
    (!invite && !profile) || full || invalid || uncertain || !!confirmation;
  const close = () =>
    void navigate(
      serverDemo || member
        ? partyListPath(state?.partySearch)
        : "/screens/login",
      {
        replace: true,
        state: state?.partySearch
          ? { partySearch: state.partySearch }
          : undefined,
      },
    );
  const stage = settings ? 1 : 2;
  useEffect(() => {
    if (invite || serverParty || confirmation || uncertain) return;
    const form = formRef.current;
    form?.closest("dialog")?.scrollTo?.(0, 0);
    form
      ?.querySelector<HTMLElement>(
        settings ? '[name="room"]' : '[name="nickname"]',
      )
      ?.focus({ preventScroll: true });
  }, [invite, serverParty, settings, confirmation, uncertain]);

  if (invite && isReentryDenied(enter.error))
    return <ReentryDenied code={invite.code} error={enter.error} />;

  // 만석 미리보기에서 같은 초대의 응답이 유실된 경우만 재시도를 보호한다.
  // 다른 초대의 경고나 서버가 확정한 거절은 목록 갱신을 막지 않는다.
  const checkPreviousJoin =
    full && !errorCode && unconfirmed && (recovery.isPending || recovery.data);
  if (
    invite &&
    state?.partySearch &&
    (import.meta.env.DEV || member) &&
    !busy &&
    !checkPreviousJoin &&
    !uncertain &&
    (full || invalid)
  )
    return (
      <Navigate
        to={partyListPath(state.partySearch)}
        replace
        state={{
          partySearch: state.partySearch,
          partyError: full ? "ROOM_FULL" : errorCode,
        }}
      />
    );

  const fields: FieldState = {
    errors,
    clearError: (...names) =>
      setErrors((current) => {
        const next = { ...current };
        for (const name of names) delete next[name];
        return next;
      }),
  };

  function submit(data: FormData) {
    if (submitting.current || busy || full || invalid || uncertain) return;
    if (useSession.getState().current) return;
    submitting.current = true;
    setConfirmation(null);
    enter.mutate(
      {
        form: data,
        code: invite?.code,
        unconfirmed: needsConfirmation(action),
      },
      {
        onError() {
          submitting.current = false;
        },
      },
    );
  }
  const form = (
    <form
      className="room-card"
      ref={formRef}
      noValidate
      // "다음"을 빠르게 두 번 누르거나 Enter를 누르고 있으면 다음 입력이 새로 나온 단계의 동의 항목이나 "만들기"에 닿는다.
      onClickCapture={(event) => {
        if (event.detail <= 1) advanced.current = false;
        else if (advanced.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.repeat) event.preventDefault();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (submitting.current || busy || full || invalid || uncertain) return;
        if (confirmation || useSession.getState().current) return;
        if (import.meta.env.DEV && serverParty) {
          if (!servers.includes(server)) return;
          switchServer(server);
          void navigate("/screens/party-confirm");
          return;
        }
        const form = event.currentTarget;
        const data = new FormData(form);
        const found = entryErrors(data, settings);
        const wrong = Object.entries(found).find(([, error]) => error)?.[0];
        // 화면 낭독기가 이유까지 읽도록 오류를 먼저 그린 뒤 초점을 옮긴다.
        flushSync(() => setErrors(found));
        if (wrong) {
          form.querySelector<HTMLElement>(`[name="${wrong}"]`)?.focus();
          return;
        }
        if (settings) {
          advanced.current = true;
          setStep("profile");
          return;
        }
        if (needsConfirmation(action)) setConfirmation(data);
        else submit(data);
      }}
    >
      {!entering &&
        !uncertain &&
        !confirmation &&
        needsConfirmation(action) && (
          <p role="status">{entryWarning[action]}</p>
        )}
      {import.meta.env.DEV && serverDemo && (serverParty || settings) && (
        <div>
          <label className="room-type">
            <input
              type="checkbox"
              aria-describedby="room-type-help"
              checked={settings}
              disabled={busy}
              onChange={(event) =>
                setStep(event.target.checked ? "settings" : "server")
              }
            />
            임시방으로 만들기
          </label>
          <p id="room-type-help">
            {settings
              ? "서버 가입 없이 링크나 코드로 참여해요."
              : "서버에서 파티원을 모집해요. 시연용으로만 동작해요."}
          </p>
        </div>
      )}
      {!invite && !serverParty && !uncertain && !confirmation && (
        <div className="room-step" role="status">
          <span>{stage} / 2</span>
          {settings ? "방 설정" : "프로필과 동의"}
          <span className="room-progress" aria-hidden="true">
            {[1, 2].map((index) => (
              <i
                key={index}
                className={index <= stage ? "active" : undefined}
              />
            ))}
          </span>
        </div>
      )}
      {import.meta.env.DEV && serverParty && (
        <fieldset className="room-fields" disabled={busy}>
          <label className="room-wide">
            서버 선택
            <select
              required
              value={server}
              onChange={(event) => setServer(event.target.value)}
            >
              <option value="" disabled>
                게임 서버를 선택하세요
              </option>
              {servers.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
      )}
      {invite &&
        !invalid &&
        !uncertain &&
        !confirmation &&
        !unconfirmed &&
        !inRoomElsewhere(enter.error) && (
          <AvailableRoom key={invite.code} code={invite.code} disabled={busy} />
        )}
      {invite && !full && !invalid && !uncertain && !confirmation && (
        <header>
          <h2>이 방에서 쓸 프로필</h2>
          {state?.partySearch ? (
            <p>참여할 때 빈자리를 다시 확인해요.</p>
          ) : (
            !member && <p>가입 없이 초대받은 방에 입장할 수 있어요.</p>
          )}
          {!import.meta.env.DEV && !member && (
            <>
              <GoogleLogin returnTo={"/i/" + invite.code}>
                Google로 로그인하고 입장
              </GoogleLogin>
              <Link
                className="btn big blk"
                to="/screens/login"
                onClick={() => rememberReturnPath("/i/" + invite.code)}
              >
                이메일로 로그인하고 입장
              </Link>
            </>
          )}
        </header>
      )}
      {entering && !enter.isPending && (
        <p role="status">
          이전 파티 입장 요청을 처리하고 있어요. 잠시 기다려 주세요.
        </p>
      )}
      {!invite && (
        // 검증을 마친 방 설정은 프로필 제출 시에도 FormData에 포함한다.
        <fieldset
          className="room-inputs"
          hidden={!settings}
          disabled={busy || (!settings && !profile)}
        >
          <RoomSettings temporary={!serverDemo} draft={draft} {...fields} />
        </fieldset>
      )}
      <fieldset
        className="room-inputs"
        hidden={hideProfile}
        disabled={busy || hideProfile}
      >
        <Profile
          includeVoice={includeVoice}
          consents={consents}
          setConsents={setConsents}
          openNotice={setNotice}
          {...fields}
        />
      </fieldset>
      {confirmation && !full && !invalid ? (
        <>
          <p role="alert">{entryWarning[action]}</p>
          <button
            type="button"
            disabled={busy}
            onClick={(event) => {
              if (event.detail <= 1) submit(confirmation);
            }}
          >
            {invite ? "그래도 입장하기" : "그래도 방 만들기"}
          </button>
          <div>
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmation(null)}
            >
              취소
            </button>
          </div>
        </>
      ) : uncertain ? (
        <>
          <p role="alert">{entryWarning[action]}</p>
          <button type="button" onClick={close}>
            {serverDemo || member ? "홈으로" : "로그인 화면으로"}
          </button>
          <div>
            <button type="button" onClick={() => enter.reset()}>
              입력 내용 다시 보기
            </button>
          </div>
        </>
      ) : full && invite ? (
        <>
          <p role="alert">
            {invite.refreshError
              ? roomError(invite.refreshError)
              : "방이 가득 찼어요. 자리가 생기면 다시 입장해 주세요."}
          </p>
          {recovery.data && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setRecovering(true);
                enter.reset();
              }}
            >
              이전 입장 다시 시도
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              const result = await invite.refresh();
              if (result.isSuccess) enter.reset();
            }}
          >
            {invite.checking ? "확인 중…" : "빈자리 다시 확인"}
          </button>
        </>
      ) : (
        <>
          {enter.isError && (
            <p role="alert" ref={reveal}>
              {roomEntryError(enter.error)}
            </p>
          )}
          {inRoomElsewhere(enter.error) && (
            <ElsewhereCheck onLeft={() => enter.reset()} />
          )}
          {!invalid && (
            <div className="room-actions">
              {(invite || profile) && !member && (
                <AllConsents
                  includeVoice={includeVoice}
                  consents={consents}
                  disabled={busy}
                  onChange={({ currentTarget: { checked } }) => {
                    setConsents({
                      terms_accepted: checked,
                      ai_processing: checked,
                      voice_sample: includeVoice && checked,
                      transcript: checked,
                    });
                    fields.clearError("terms_accepted", "ai_processing");
                  }}
                />
              )}
              {profile && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    enter.reset();
                    setStep("settings");
                  }}
                >
                  이전
                </button>
              )}
              {(serverParty || settings) && (
                <button type="button" onClick={close}>
                  취소
                </button>
              )}
              <button
                key={step}
                type="submit"
                disabled={busy || (serverParty && !server)}
              >
                {enter.isPending
                  ? "처리 중…"
                  : invite
                    ? "임시방 입장"
                    : serverParty
                      ? "서버 파티 설정"
                      : settings
                        ? "다음"
                        : "만들기"}
              </button>
            </div>
          )}
        </>
      )}
    </form>
  );
  return (
    <>
      {invite ? (
        <>
          <InviteBanner info={invite.preview} />
          {form}
        </>
      ) : (
        <RoomDialog
          title={
            serverParty || state?.recruit ? "파티 만들기" : "임시방 만들기"
          }
          close={close}
        >
          <div className="room-page room-create">{form}</div>
        </RoomDialog>
      )}
      {/* 상세 창의 취소 이벤트가 방 만들기 창으로 전파되지 않도록 나란히 둔다. */}
      {notice && (
        <RoomDialog title={notice.title} close={() => setNotice(null)}>
          <div className="room-consent-notice">
            {notice.paragraphs.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <PrivacyLink />
            <small>
              동의문 버전 {notice.version ?? roomEntryNotice.version}
            </small>
          </div>
          <button
            type="button"
            className="cr-primary"
            onClick={() => setNotice(null)}
          >
            확인
          </button>
        </RoomDialog>
      )}
    </>
  );
}
