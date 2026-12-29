import { AvailableRoom } from "./RoomRecovery";
import { RoomLanguages } from "./RoomLanguages";
import { ChevronRight } from "lucide-react";
import { covers } from "../party/gameCovers";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useIsMutating, useMutation, useQuery } from "@tanstack/react-query";
import { RoomDialog } from "./RoomDialog";
import { read, servers, switchServer, update } from "../../app/store";
import { ApiError } from "../../shared/api/client";
import { roomEntryNotice } from "../onboarding/roomEntryNotice";
import { useInvitation } from "../onboarding/invitation";
import {
  enterRoom,
  entryOutcomeUnknown,
  gameName,
  games,
  languages,
  nameLengthError,
  nicknameLimit,
  roomNameLimit,
  requireRoomConnection,
  roomEntryError,
  roomError,
  roomProfile,
  type Preview,
} from "./roomApi";
import {
  entryWarning,
  canRetryInvite,
  needsConfirmation,
} from "./entryWarning";
import { useSession } from "./session";
import { langSchema, type Lang } from "./roomSchemas";

function options(list: Record<string, string>) {
  return Object.entries(list).map(([key, name]) => (
    <option key={key} value={key}>
      {name}
    </option>
  ));
}

const glossaryNotice = "게임에 연결된 기본 용어가 있으면 적용해요.";

function RoomSettings({ temporary }: { temporary: boolean }) {
  const { state } = useLocation();
  const game =
    typeof state?.game === "string" && Object.hasOwn(games, state.game)
      ? state.game
      : "pubg";
  return (
    <fieldset className="room-fields room-settings">
      <legend>방 설정</legend>
      <label className="room-wide">
        방 이름
        <input
          name="room"
          onChange={({ currentTarget }) =>
            currentTarget.setCustomValidity(
              nameLengthError(currentTarget.value, roomNameLimit),
            )
          }
          placeholder="예) 듀오 연습"
          required
          pattern=".*\S.*"
          title="공백 외의 문자를 입력해 주세요."
        />
      </label>
      <label>
        게임
        <select name="game" defaultValue={game}>
          {options(games)}
        </select>
      </label>
      <label>
        최대 인원
        <select name="capacity" defaultValue="4">
          {Array.from({ length: 9 }, (_, i) => (
            <option key={i} value={i + 2}>
              {i + 2}명
            </option>
          ))}
        </select>
      </label>
      {temporary ? (
        <input type="hidden" name="visibility" value="private" />
      ) : (
        <>
          <label className="room-wide">
            공개 범위
            <select name="visibility">
              <option value="private">비공개 · 초대만</option>
              <option value="public">공개</option>
            </select>
          </label>
          <p>{glossaryNotice}</p>
        </>
      )}
    </fieldset>
  );
}

const languageKey = "pingpong:room:languages";

function savedLanguages() {
  const defaults = { speakLang: "ko", listenLang: "ko" } as const;
  try {
    const raw = localStorage.getItem(languageKey);
    if (!raw) return defaults;
    const saved = JSON.parse(raw);
    return {
      speakLang: langSchema.parse(saved?.speakLang),
      listenLang: langSchema.parse(saved?.listenLang),
    };
  } catch {
    // 이전 값이 잘못됐거나 저장소가 차단돼도 새로 입장할 수 있다.
    return defaults;
  }
}

function rememberLanguages(speakLang: Lang, listenLang: Lang) {
  try {
    localStorage.setItem(
      languageKey,
      JSON.stringify({ speakLang, listenLang }),
    );
  } catch {
    // 언어 저장 실패로 이미 성공한 입장을 재시도하지 않는다.
    return;
  }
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
      roomEntryNotice.history,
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

type ConsentNotice = (typeof consentNotices)[number];

function Profile({
  creating,
  openNotice,
}: {
  creating: boolean;
  openNotice: (item: ConsentNotice) => void;
}) {
  const [saved] = useState(savedLanguages);

  const [consents, setConsents] = useState({
    terms_accepted: false,
    ai_processing: false,

    transcript: false,
  });
  const selected = Object.values(consents);
  const all = selected.every(Boolean);
  function checkbox(name: keyof typeof consents) {
    return {
      name,
      checked: consents[name],
      onChange: ({ currentTarget }: React.ChangeEvent<HTMLInputElement>) => {
        const checked = currentTarget.checked;
        setConsents({ ...consents, [name]: checked });
      },
    };
  }
  return (
    <>
      <fieldset className="room-fields">
        <legend className="sr-only">내 프로필</legend>
        <label className="room-wide">
          {creating ? "이 방에서 쓸 닉네임" : "닉네임"}
          <input
            name="nickname"
            onChange={({ currentTarget }) =>
              currentTarget.setCustomValidity(
                nameLengthError(currentTarget.value, nicknameLimit),
              )
            }
            placeholder="이 방에서 쓸 이름"
            required
            pattern=".*\S.*"
            title="공백 외의 문자를 입력해 주세요."
          />
        </label>
        <RoomLanguages {...saved} />
        <p>
          기본 목소리로 바로 입장해요. 내 목소리는 입장 후 방 설정에서 등록할 수
          있어요.
        </p>
      </fieldset>
      <fieldset className="room-consents">
        <legend>통역 및 기록 동의</legend>
        <label className="room-consent-all">
          <input
            type="checkbox"
            ref={(node) => {
              if (node) node.indeterminate = !all && selected.some(Boolean);
            }}
            checked={all}
            onChange={({ currentTarget: { checked } }) => {
              setConsents({
                terms_accepted: checked,
                ai_processing: checked,

                transcript: checked,
              });
            }}
          />
          전체 동의 <span>선택 항목 포함</span>
        </label>
        {consentNotices.map((item) => (
          <div
            className="room-consent-row"
            data-required={item.required}
            key={item.name}
          >
            <label>
              <input
                type="checkbox"
                {...checkbox(item.name)}
                required={item.required}
              />
              {item.required ? <strong>필수</strong> : <span>선택</span>}
              {item.title}
            </label>
            <button
              type="button"
              aria-label={item.title + " 보기"}
              aria-haspopup="dialog"
              onClick={() => openNotice(item)}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        ))}
        <p>모두가 동의해야 대화 기록을 저장해요.</p>
      </fieldset>
    </>
  );
}

function Summary({ data }: { data: FormData }) {
  const text = (key: string) => String(data.get(key) ?? "").trim();
  const language = (key: string) =>
    Object.entries(languages).find(([id]) => id === text(key))?.[1];
  const game = text("game");
  return (
    <dl className="room-summary" tabIndex={-1} aria-label="설정 확인">
      <div className="room-summary-game">
        <dt className="sr-only">방 정보</dt>
        <dd>
          {Object.hasOwn(covers, game) && (
            <svg
              width="50"
              height="50"
              viewBox="0 0 480 270"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
            >
              <use
                href={
                  "/game-icons.svg#art-" + covers[game as keyof typeof covers]
                }
              />
            </svg>
          )}
          <div>
            <b>{text("room")}</b>
            <p>
              {gameName(game)} · 최대 {text("capacity")}명
            </p>
          </div>
        </dd>
      </div>
      <div>
        <dt>닉네임</dt>
        <dd>{text("nickname")}</dd>
      </div>
      <div>
        <dt>말하기 / 듣기</dt>
        <dd>
          {language("speak_lang")} / {language("listen_lang")}
        </dd>
      </div>
      <div>
        <dt>통역 음성</dt>
        <dd>기본 목소리</dd>
      </div>
      <div>
        <dt>기록 저장 동의</dt>
        <dd>{data.has("transcript") ? "동의" : "미동의"}</dd>
      </div>
    </dl>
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
          info.map,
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

const entryKey = ["room", "entry"];
// 오류는 누른 버튼 위에 끼어들어, 버튼이 화면 맨 아래에 있으면 일부가 화면 밖으로 밀린다.
const reveal = (error: HTMLElement | null) =>
  error?.scrollIntoView?.({ block: "nearest" });

export function EntryForm({ invite }: { invite?: Invitation }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const serverDemo = import.meta.env.DEV && !invite && state?.guest !== true;
  const formRef = useRef<HTMLFormElement>(null);
  const [notice, setNotice] = useState<ConsentNotice | null>(null);
  const [review, setReview] = useState<FormData | null>(null);
  const [step, setStep] = useState<"server" | "settings" | "profile">(
    serverDemo ? "server" : "settings",
  );
  const [server, setServer] = useState("");
  const serverParty = serverDemo && step === "server";
  const settings = !invite && step === "settings";
  const profile = !invite && step === "profile" && !review;
  const submitting = useRef(false);
  const action = invite ? "join" : "create";
  const [confirmation, setConfirmation] = useState<FormData | null>(null);

  const entering = useIsMutating({ mutationKey: entryKey }) > 0;
  const enter = useMutation({
    mutationKey: entryKey,
    networkMode: "always",
    retry: false,
    mutationFn: async ({
      form,
      code,
    }: {
      form: FormData;
      code?: string;
      unconfirmed: boolean;
    }) => {
      requireRoomConnection();
      return enterRoom(form, code);
    },
    // 요청 중 다른 화면으로 이동해도 서버에서 확정한 입장 정보는 보존한다.
    onSuccess(current, { code, form }) {
      const profile = roomProfile(form);
      rememberLanguages(profile.speakLang, profile.listenLang);
      useSession.setState({
        current: {
          ...current,
          entryCode: code,
          entry: { ...profile, session: current },
          ...(code ? {} : { freshHost: true }),
        },
      });
      if (!code) return;
      if (useInvitation.getState().pending?.code === code) {
        useInvitation.setState({ pending: null });
      }
      if (!import.meta.env.DEV) return;
      const input = read().code;
      if (input === code || input === "/i/" + code) update({ code: "" });
    },
    gcTime: 0,
  });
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
    void navigate(serverDemo ? "/screens/home" : "/screens/login", {
      replace: true,
    });
  const stage = settings ? 1 : profile ? 2 : 3;
  useEffect(() => {
    if (invite || serverParty || confirmation || uncertain) return;
    const form = formRef.current;
    form?.closest("dialog")?.scrollTo?.(0, 0);
    form
      ?.querySelector<HTMLElement>(
        settings
          ? '[name="room"]'
          : profile
            ? '[name="nickname"]'
            : ".room-summary",
      )
      ?.focus({ preventScroll: true });
  }, [invite, serverParty, settings, profile, confirmation, uncertain]);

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
      onSubmit={(event) => {
        event.preventDefault();
        if (submitting.current || busy || full || invalid || uncertain) return;
        if (useSession.getState().current) return;
        if (import.meta.env.DEV && serverParty) {
          if (!servers.includes(server)) return;
          switchServer(server);
          void navigate("/screens/party-confirm");
          return;
        }
        if (settings) {
          setStep("profile");
          return;
        }
        const data = review ?? new FormData(event.currentTarget);
        if (!invite && !review) {
          setReview(data);
          return;
        }
        if (confirmation) return;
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
          <span>{stage} / 3</span>
          {settings ? "방 설정" : profile ? "프로필과 동의" : "설정 확인"}
          <span className="room-progress" aria-hidden="true">
            {[1, 2, 3].map((index) => (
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
      {invite && !invalid && !uncertain && !confirmation && !unconfirmed && (
        <AvailableRoom key={invite.code} code={invite.code} disabled={busy} />
      )}
      {invite && !full && !invalid && !uncertain && !confirmation && (
        <header>
          <h2>이 방에서 쓸 프로필</h2>
          <p>가입 없이 초대받은 방에 입장할 수 있어요.</p>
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
          <RoomSettings temporary={!serverDemo} />
        </fieldset>
      )}
      <fieldset
        className="room-inputs"
        hidden={hideProfile}
        disabled={busy || hideProfile}
      >
        <Profile creating={!invite && !serverDemo} openNotice={setNotice} />
      </fieldset>
      {/* 요약을 접어 직전 제출 버튼을 연속 클릭해도 확인 버튼과 겹치지 않게 한다. */}
      {review && !uncertain && !confirmation && (
        <>
          <Summary data={review} />
          <p className="room-auto-note">
            방을 만들면 초대 코드가 발급되고 마이크를 끈 채 통화에 연결돼요.
          </p>
        </>
      )}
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
            {serverDemo ? "홈으로" : "로그인 화면으로"}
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
          {!invalid && (
            <div className="room-actions">
              {profile && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setStep("settings")}
                >
                  이전
                </button>
              )}
              {(serverParty || settings) && (
                <button type="button" onClick={close}>
                  취소
                </button>
              )}
              {review && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    enter.reset();
                    setReview(null);
                  }}
                >
                  {serverDemo ? "수정" : "이전"}
                </button>
              )}
              <button
                key={review ? "create" : step}
                onClick={(event) => {
                  if (review && event.detail > 1) event.preventDefault();
                }}
                type="submit"
                disabled={busy || (serverParty && !server)}
              >
                {enter.isPending
                  ? "처리 중…"
                  : invite
                    ? "임시방 입장"
                    : review
                      ? "방 만들기"
                      : serverParty
                        ? "서버 파티 설정"
                        : settings
                          ? "다음"
                          : "설정 확인"}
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
          title={serverParty ? "파티 만들기" : "임시방 만들기"}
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
            <small>동의문 버전 {roomEntryNotice.version}</small>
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
