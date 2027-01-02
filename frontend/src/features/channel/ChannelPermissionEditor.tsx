import { useDisplay } from "../../shared/display/language";
import { useState, type ReactNode } from "react";
import { ApiError } from "../../shared/api/client";
import { sameSettings, type PermissionSettings } from "./channelPermissionApi";
import type { ChannelType } from "./serverApi";
import "./channelPermissions.css";

type Action = "read" | "write";
type Target = { id: string; name: string; kind: string };

const actions = [
  ["read", "채널 읽기"],
  ["write", "메시지 쓰기"],
] as const;
// 음성 채널은 볼 수 있으면 들어갈 수 있다. 접속·발언 권한은 따로 정하지 않는다.
const voiceActions = [["read", "채널 보기와 입장"]] as const;
const choices = [
  [false, "거부"],
  [undefined, "상속"],
  [true, "허용"],
] as const;

const defaults = {
  text: "모두 읽고 쓸 수 있습니다.",
  announcement: "모두 읽을 수 있고 소유자만 쓸 수 있습니다.",
  voice: "모두 보고 들어올 수 있습니다.",
} satisfies Record<ChannelType, string>;

// 미설정에서 첫 예외를 추가해도 다른 멤버의 읽기·쓰기까지 사라지지 않도록 기본값을 함께 저장한다.
function effectiveRules(draft: PermissionSettings, type: ChannelType) {
  if (draft.configured) return draft.rules;
  return actions
    .filter(([action]) => type === "text" || action === "read")
    .map(([action]) => ({ target: "everyone", action, allowed: true }));
}

// 이전 설정은 비공개 표시가 없어도 전체 읽기가 허용되지 않을 수 있다.
function everyoneCanRead(settings: PermissionSettings) {
  return (
    !settings.configured ||
    settings.rules.some(
      (r) => r.target === "everyone" && r.action === "read" && r.allowed,
    )
  );
}

function failure(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 403) return "이 채널의 권한을 변경할 수 없습니다.";
    if (error.status === 501)
      return "채널 권한 설정이 아직 활성화되지 않았습니다.";
    if (error.code === "CHANNEL_PERMISSIONS_CHANGED")
      return "다른 곳에서 권한을 변경했습니다. 다시 불러오면 편집 중인 내용이 사라집니다.";
    if (error.code === "INVALID_REQUEST")
      return "대상이나 권한이 유효하지 않습니다. 다시 불러온 뒤 확인해 주세요.";
  }
  return "저장 결과를 확인할 수 없습니다. 다시 불러와 적용 여부를 확인해 주세요.";
}

export function ChannelPermissionEditor({
  initial,
  targets,
  owner,
  save,
  type = "text",
  reload,
  children,
}: {
  initial: PermissionSettings;
  targets: Target[];
  owner: boolean;
  save: (next: PermissionSettings, reset: boolean) => Promise<void>;
  type?: ChannelType;
  reload?: () => void;
  children?: ReactNode;
}) {
  const { t: tr } = useDisplay();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [selected, select] = useState(targets[0]?.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [reset, setReset] = useState(false);
  const blocked = busy || (!!reload && !!error);
  const currentRules = effectiveRules(draft, type);
  const voice = type === "voice";
  const [notice, setNotice] = useState("변경 사항이 없습니다.");
  const dirty = !sameSettings(saved, draft);
  const everyoneReads = everyoneCanRead(draft);
  const savedPrivate = !everyoneCanRead(saved);
  const legacyRestricted = savedPrivate && !saved.privateChannel;
  const everyoneSelected = selected === "everyone";
  const target = targets.find((t) => t.id === selected);
  if (!owner || !target)
    return (
      <div className="se-b">
        <p role="status">
          {tr("서버 소유자만 채널 권한을 설정할 수 있습니다.")}
        </p>
      </div>
    );

  if (
    reload &&
    error instanceof ApiError &&
    (error.status === 403 || error.status === 501)
  )
    return (
      <div role="alert" className="web-empty">
        {tr(failure(error))}
        <button type="button" className="btn" onClick={reload}>
          {tr("다시 불러오기")}
        </button>
      </div>
    );
  function edit(next: PermissionSettings, resetting = false) {
    setReset(resetting);
    setDraft(next);
    setError(undefined);
    setNotice("변경 사항이 없습니다.");
  }
  function setEveryoneRead(allowed: boolean) {
    // 이전 설정에 남은 전체 쓰기 허용이 읽기 공개와 함께 되살아나지 않게 한다.
    const rules = currentRules.filter(
      (r) => r.target !== "everyone" || (r.action === "write" && !r.allowed),
    );
    rules.push({ target: "everyone", action: "read", allowed });
    edit({ privateChannel: !allowed, configured: true, rules });
  }
  // 상속은 거부와 다르다. 해당 대상과 동작의 예외만 제거한다.
  function choose(action: Action, allowed: boolean | undefined) {
    if (everyoneSelected && action === "read") {
      if (allowed !== undefined) setEveryoneRead(allowed);
      return;
    }
    const rules = currentRules.filter(
      (r) => r.target !== selected || r.action !== action,
    );
    if (allowed !== undefined)
      rules.push({ target: selected, action, allowed });
    edit({ ...draft, configured: true, rules });
  }
  function resetPermissions() {
    // 이전 일반 채널을 서버 기본값으로 초기화하면 의도하지 않게 공개된다.
    edit(
      { privateChannel: savedPrivate, configured: savedPrivate, rules: [] },
      !legacyRestricted,
    );
  }
  async function commit() {
    if (!dirty || blocked) return;
    setBusy(true);
    setError(undefined);
    try {
      await save(draft, reset);
      setSaved(draft);
      setReset(false);
      setNotice(reload ? "채널 권한을 저장했습니다." : "시안에 저장했습니다.");
    } catch (cause) {
      setError(cause ?? new Error("저장 실패"));
    } finally {
      setBusy(false);
    }
  }
  const ruleFor = (action: Action) =>
    currentRules.find((r) => r.action === action && r.target === selected)
      ?.allowed;
  return (
    <>
      <div className="se-b">
        {!reload && (
          <p className="mut sm">
            {tr(
              "개발용 미리보기 · 변경 사항은 이 탭을 새로고침하기 전까지만 유지됩니다.",
            )}
          </p>
        )}
        <div className="set" onClick={(e) => e.stopPropagation()}>
          <div className="grow">
            <p>{tr("비공개 채널")}</p>
            <p className="mut sm">
              {tr(
                voice
                  ? !everyoneReads
                    ? "소유자와 따로 허용한 역할·멤버만 보고 들어갈 수 있습니다. 통화 중인 다른 멤버는 저장하는 순간 통화에서 나갑니다."
                    : "기본적으로 모두 보고 들어올 수 있고 개인과 역할별 예외가 우선합니다. 저장하면 들어올 수 없게 된 멤버는 통화에서 나갑니다."
                  : !everyoneReads
                    ? "소유자와 따로 허용한 역할·멤버만 볼 수 있습니다. 비공개를 끄면 모두에게 읽기를 허용합니다."
                    : savedPrivate
                      ? "저장하면 모두에게 읽기를 허용합니다. 해제된 쓰기 허용은 자동 복구되지 않습니다. 개인과 역할별 예외는 그대로 적용됩니다."
                      : "비공개로 바꾸면 모두의 읽기를 거부하고 모두의 쓰기 허용도 해제합니다. 다시 공개해도 쓰기 허용은 자동 복구되지 않습니다.",
              )}
            </p>
          </div>
          <button
            className="sw"
            type="button"
            role="switch"
            aria-checked={!everyoneReads}
            aria-label={tr("비공개 채널")}
            disabled={blocked}
            onClick={() => setEveryoneRead(!everyoneReads)}
          />
        </div>
        <div
          className="channel-permissions"
          onClick={(e) => e.stopPropagation()}
        >
          <div>
            <h2 className="h2">{tr("역할과 멤버")}</h2>
            <ul>
              {targets.map((t) => (
                <li key={t.id}>
                  <button
                    className={"ch" + (t.id === selected ? " on" : "")}
                    type="button"
                    aria-label={t.name + " " + tr(t.kind)}
                    aria-pressed={t.id === selected}
                    onClick={() => select(t.id)}
                  >
                    <span className="grow t">{t.name}</span>
                    <span className="mut sm">{tr(t.kind)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="h2">
              {target.name} {tr("권한")}
            </h2>
            {(voice ? voiceActions : actions).map(([action, label]) => (
              <div className="set" key={action}>
                <p className="grow">{tr(label)}</p>
                <div role="group" aria-label={tr(label)} className="seg">
                  {choices.map(([value, text]) => {
                    const everyoneRead = everyoneSelected && action === "read";
                    if (everyoneRead && value === undefined) return null;
                    const active =
                      (everyoneRead ? everyoneReads : ruleFor(action)) ===
                      value;
                    return (
                      <button
                        type="button"
                        key={text}
                        className={active ? "on" : ""}
                        aria-pressed={active}
                        disabled={
                          blocked ||
                          (value === true &&
                            action === "write" &&
                            !everyoneReads &&
                            everyoneSelected)
                        }
                        onClick={() => {
                          if (
                            !active ||
                            (everyoneRead &&
                              !draft.privateChannel &&
                              !everyoneReads)
                          )
                            choose(action, value);
                        }}
                      >
                        {tr(text)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <p className="mut sm">
              {tr(
                "상속을 선택하면 이 대상의 예외를 지웁니다. 개인 설정이 우선하며 여러 역할 중 하나가 허용하면 허용합니다.",
              )}
            </p>
            <p className="mut sm">
              {tr(
                voice
                  ? "적용할 규칙이 없으면 거부합니다."
                  : "적용할 규칙이 없으면 거부합니다. 읽기와 쓰기를 모두 허용해야 메시지를 쓸 수 있습니다.",
              )}
            </p>
            {!everyoneReads && everyoneSelected && (
              <p role="status">
                {tr(
                  voice
                    ? "모두의 입장을 허용하면 비공개가 해제됩니다."
                    : "모두의 읽기를 허용하면 비공개가 해제됩니다. 쓰기 허용은 별도로 설정하세요.",
                )}
              </p>
            )}
            {draft.configured &&
              !draft.rules.some((r) => r.action === "read" && r.allowed) && (
                <p role="status">
                  {tr("저장하면 소유자만 채널을 볼 수 있습니다.")}
                </p>
              )}
            {!draft.configured && (
              <p role="status">
                {tr("서버 기본 권한을 사용합니다.")} {tr(defaults[type])}
              </p>
            )}
          </div>
        </div>
        <div className="set" onClick={(e) => e.stopPropagation()}>
          <div className="grow">
            <p>{tr("권한 초기화")}</p>
            <p className="mut sm">
              {legacyRestricted
                ? tr(
                    "이전 설정에서 모두의 읽기가 제한되어 있습니다. 초기화하면 비공개로 저장하고 소유자만 접근할 수 있습니다.",
                  )
                : savedPrivate
                  ? tr(
                      "저장된 비공개 상태를 유지하고 소유자만 접근할 수 있게 합니다.",
                    )
                  : tr(
                      "초기화하면 모두에게 읽기를 허용하고 역할과 개인별 예외를 지웁니다.",
                    )}{" "}
              {tr("변경 저장을 눌러야 적용됩니다.")}
            </p>
          </div>
          <button
            className="btn qui"
            type="button"
            disabled={blocked}
            onClick={resetPermissions}
          >
            {tr("초기화")}
          </button>
        </div>
        {children}
      </div>
      <div
        className="se-sv channel-permissions-save"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="grow" role={error ? "alert" : "status"}>
          {error
            ? reload
              ? tr(failure(error))
              : tr("저장하지 못했습니다. 변경 내용을 확인하고 다시 시도하세요.")
            : busy
              ? tr("저장 중…")
              : dirty
                ? tr("저장하지 않은 변경이 있습니다.")
                : tr(notice)}
        </span>
        {reload && error ? (
          <button type="button" className="btn pri" onClick={reload}>
            {tr("다시 불러오기")}
          </button>
        ) : (
          <>
            <button
              className="btn qui"
              type="button"
              disabled={!dirty || blocked}
              onClick={() => edit(saved)}
            >
              {tr("되돌리기")}
            </button>
            <button
              className="btn pri"
              type="button"
              disabled={!dirty || blocked}
              onClick={() => void commit()}
            >
              {error ? tr("다시 저장") : tr("변경 저장")}
            </button>
          </>
        )}
      </div>
    </>
  );
}
