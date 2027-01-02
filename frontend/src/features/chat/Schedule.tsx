import { useId, useEffect, useRef, useState } from "react";
import { CalendarClock, Clock3, Paperclip, X } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
import { PlanDialog } from "./PlanDialog";
import {
  cancelSchedule,
  loadFile,
  reservations,
  saveSchedule,
  uploadFile,
  type Reservation,
} from "./planningApi";
import { draftFromMessage, messageBody, updateDraft } from "./mentionDraft";
const assets = [
  { id: "gif_bounce", src: "/chat/bounce.gif", label: "GIF", alt: "통통 GIF" },
  {
    id: "sticker_nice",
    src: "/chat/nice.svg",
    label: "스티커",
    alt: "최고 스티커",
  },
];
const clock = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
});
function localInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
function next(minutes: number) {
  const now = new Date();
  if (!minutes) {
    now.setDate(now.getDate() + 1);
    now.setHours(9, 0, 0, 0);
  } else now.setMinutes(now.getMinutes() + minutes);
  return localInput(now);
}
const dayLabel = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
});
const zoneLabel = new Intl.DateTimeFormat("ko-KR", { timeZoneName: "long" });
const two = (n: number) => String(n).padStart(2, "0");

function ScheduleTime({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [day, time] = value.split("T");
  const [hour, minute] = time.split(":").map(Number);
  const period = hour >= 12 ? 12 : 0;
  const changeTime = (h: number, m: number) =>
    onChange(day + "T" + two(h) + ":" + two(m));
  const now = new Date();
  const zone = zoneLabel
    .formatToParts(new Date(value))
    .find((part) => part.type === "timeZoneName")?.value;
  return (
    <div className="plan-timing">
      <div className="plan-fields">
        <label>
          발송 날짜
          <select
            value={day}
            onChange={(e) => onChange(e.target.value + "T" + time)}
          >
            {Array.from({ length: 31 }, (_, i) => {
              const d = new Date(now);
              d.setHours(12, 0, 0, 0);
              d.setDate(now.getDate() + i);
              const key = localInput(d).slice(0, 10);
              return (
                <option key={key} value={key}>
                  {i === 0 ? "오늘, " : i === 1 ? "내일, " : ""}
                  {dayLabel.format(d)}
                </option>
              );
            })}
          </select>
        </label>
        <div className="plan-clock" role="group" aria-label="발송 시간">
          <span>발송 시간</span>
          <select
            aria-label="오전 또는 오후"
            value={period}
            onChange={(e) =>
              changeTime(Number(e.target.value) + (hour % 12), minute)
            }
          >
            <option value={0}>오전</option>
            <option value={12}>오후</option>
          </select>
          <select
            aria-label="시"
            value={hour % 12 || 12}
            onChange={(e) =>
              changeTime(period + (Number(e.target.value) % 12), minute)
            }
          >
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}시
              </option>
            ))}
          </select>
          <select
            aria-label="분"
            value={minute}
            onChange={(e) => changeTime(hour, Number(e.target.value))}
          >
            {Array.from({ length: 60 }, (_, i) => (
              <option key={i} value={i}>
                {two(i)}분
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="plan-quick">
        {[10, 60, 0].map((n, i) => (
          <button key={n} type="button" onClick={() => onChange(next(n))}>
            {["10분 뒤", "1시간 뒤", "내일 오전 9시"][i]}
          </button>
        ))}
      </div>
      <small>{zone} 기준으로 전송됩니다.</small>
    </div>
  );
}
export function Attachment({ file }: { file: { id: string; name: string } }) {
  const builtin = assets.find((a) => a.id === file.id);
  const [error, setError] = useState(false);
  if (builtin)
    return <img className="plan-media" src={builtin.src} alt={builtin.alt} />;
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          const detail = await loadFile(file.id);
          if (detail.status !== "ready" || !detail.download_url)
            throw new Error();
          window.open(detail.download_url, "_blank", "noopener,noreferrer");
        } catch {
          setError(true);
        }
      }}
    >
      <Paperclip size={14} />
      {file.name}
      {error && " · 다운로드 다시 시도"}
    </button>
  );
}

type EditorProps = {
  channel: string;
  title: string;
  initial: string;
  prior?: Reservation;
  names: ReadonlyMap<string, string>;
  close: () => void;
  done: () => void;
};
export function ScheduleEditor({
  channel,
  title,
  initial,
  prior,
  names,
  close,
  done,
}: EditorProps) {
  const editor = useId();
  const [draft, change] = useState(() => draftFromMessage(initial, names));
  const [at, time] = useState(() =>
    prior?.state === "pending" ? localInput(new Date(prior.at)) : next(10),
  );
  const [requestId] = useState(() => crypto.randomUUID());
  const [files, setFiles] = useState(() => prior?.files ?? []);
  const [picking, pick] = useState(false);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [problem, warn] = useState("");
  const [saving, save] = useState(false);
  const [uploading, upload] = useState(false);
  const [fileError, setFileError] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const text = messageBody(draft);
  const date = new Date(at);
  const client = useQueryClient();
  async function attach(file: File) {
    const task = new AbortController();
    controller.current = task;
    setFileError("");
    upload(true);
    warn("");
    try {
      const id = await uploadFile(file, task.signal);
      setFiles((old) => [...old, id]);
      setLabels((old) => ({ ...old, [id]: file.name }));
    } catch (e) {
      if (!task.signal.aborted)
        setFileError(
          e instanceof ApiError && e.status === 501
            ? "파일 업로드 서비스가 아직 연결되지 않았어요."
            : "첨부를 확인할 수 없어요. 파일을 다시 선택해 주세요.",
        );
    } finally {
      upload(false);
    }
  }
  async function submit() {
    if (fileError || uploading || saving) return;
    if (
      !Number.isFinite(date.getTime()) ||
      date.getTime() <= Date.now() ||
      date.getTime() > Date.now() + 30 * 86400000 ||
      localInput(date) !== at
    ) {
      warn("지금부터 30일 이내의 미래 시각을 선택해 주세요.");
      return;
    }
    save(true);
    warn("");
    try {
      await saveSchedule(
        channel,
        text,
        date.toISOString(),
        files,
        requestId,
        prior,
      );
      await client.invalidateQueries({ queryKey: ["my-schedules"] });
      done();
    } catch (e) {
      warn(
        e instanceof ApiError && e.status === 403
          ? "이 대화에 메시지를 보낼 수 없어요."
          : e instanceof ApiError && e.status === 404
            ? "이미 처리된 예약이에요. 목록을 다시 확인해 주세요."
            : e instanceof ApiError && e.status === 429
              ? "대기 중인 예약은 50건까지 가능해요."
              : e instanceof ApiError && e.status === 422
                ? "내용과 예약 시각, 첨부 상태를 확인해 주세요. 다른 기기에서 수정한 예약은 목록에서 다시 열어 주세요."
                : "예약 여부를 확인하지 못했어요. 내 예약을 확인하거나 같은 내용으로 다시 시도해 주세요.",
      );
    } finally {
      save(false);
    }
  }
  return (
    <PlanDialog
      title={prior ? "예약 수정" : "예약 전송"}
      close={close}
      busy={saving}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={saving} className="plan-editor">
          <div className="plan-message">
            <label htmlFor={editor}>{title}</label>
            <div className="plan-input">
              <textarea
                id={editor}
                aria-label="예약 메시지"
                rows={3}
                value={draft.text}
                maxLength={4000}
                placeholder="예약할 메시지를 입력하세요"
                onChange={(e) =>
                  change(
                    updateDraft(draft, e.target.value, e.target.selectionStart),
                  )
                }
              />
              <div className="plan-attachments">
                <button
                  type="button"
                  className="plan-add"
                  aria-label="첨부"
                  aria-expanded={picking}
                  onClick={() => pick(!picking)}
                >
                  <Paperclip size={16} /> 첨부
                </button>
                {files.map((id, i) => {
                  const asset = assets.find((a) => a.id === id);
                  const label =
                    asset?.label ?? labels[id] ?? "첨부파일 " + (i + 1);
                  return (
                    <button
                      type="button"
                      key={id}
                      aria-label={label + " 삭제"}
                      title={label + " 삭제"}
                      onClick={() => setFiles(files.filter((f) => f !== id))}
                    >
                      {asset ? (
                        <img
                          width="24"
                          height="24"
                          src={asset.src}
                          alt={asset.alt}
                        />
                      ) : (
                        <span>{label}</span>
                      )}
                      <X size={14} />
                    </button>
                  );
                })}
              </div>
            </div>
            {picking && (
              <div className="plan-picker" role="group" aria-label="첨부 선택">
                <label>
                  <Paperclip size={16} />
                  파일 첨부
                  <input
                    aria-label="파일 첨부"
                    type="file"
                    disabled={uploading || files.length >= 10}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        pick(false);
                        void attach(f);
                      }
                      e.target.value = "";
                    }}
                  />
                </label>
                {assets.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    aria-label={a.label}
                    disabled={
                      uploading || files.length >= 10 || files.includes(a.id)
                    }
                    onClick={() => {
                      setFiles([...files, a.id]);
                      pick(false);
                    }}
                  >
                    <img width="20" height="20" alt="" src={a.src} />
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {uploading && (
            <small role="status">파일을 업로드하고 확인하는 중이에요.</small>
          )}
          {fileError && (
            <div role="alert">
              {fileError}{" "}
              <button type="button" onClick={() => setFileError("")}>
                실패한 첨부 제외
              </button>
            </div>
          )}
          <ScheduleTime
            value={at}
            onChange={(value) => {
              time(value);
              warn("");
              pick(false);
            }}
          />
          {problem && <p role="alert">{problem}</p>}
          <footer>
            <button type="button" onClick={close}>
              닫기
            </button>
            <button
              className="plan-primary"
              disabled={
                saving ||
                uploading ||
                !!fileError ||
                (!text && !files.length) ||
                text.length > 4000 ||
                files.length > 10 ||
                !at
              }
            >
              {saving ? "저장 중…" : prior ? "수정 저장" : "예약하기"}
            </button>
          </footer>
        </fieldset>
      </form>
    </PlanDialog>
  );
}

export function MySchedules({
  user,
  channel,
  names,
  title,
}: {
  user: string;
  channel: string;
  names: ReadonlyMap<string, string>;
  title: string;
}) {
  const [open, show] = useState(false);
  const [editing, edit] = useState<Reservation>();
  const [cancel, ask] = useState<string>();
  const [problem, warn] = useState("");
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["my-schedules", user],
    queryFn: ({ signal }) => reservations(signal),
    enabled: open,
    gcTime: 0,
    retry: false,
    refetchInterval: open ? 5000 : false,
  });
  const list = query.data?.items;
  return (
    <>
      <button
        type="button"
        className="plan-history"
        title="내 예약"
        aria-label="내 예약"
        onClick={() => {
          show(true);
          warn("");
          ask(undefined);
        }}
      >
        <CalendarClock size={14} />내 예약
      </button>
      {editing ? (
        <ScheduleEditor
          prior={editing}
          title={
            editing.channel === channel
              ? title
              : (editing.destination ?? "예약한 대화")
          }
          channel={editing.channel}
          names={editing.channel === channel ? names : new Map()}
          initial={editing.text}
          close={() => edit(undefined)}
          done={() => edit(undefined)}
        />
      ) : (
        open && (
          <PlanDialog title="내 예약" close={() => show(false)} busy={busy}>
            {query.isError ? (
              <button onClick={() => void query.refetch()}>
                예약 다시 불러오기
              </button>
            ) : !list ? (
              <p>불러오는 중…</p>
            ) : !list.length ? (
              <p>대기 중인 예약이 없어요.</p>
            ) : (
              list.map((item) => (
                <section key={item.id}>
                  <small>
                    <Clock3 size={14} />{" "}
                    {item.channel === channel
                      ? title
                      : (item.destination ?? "다른 대화")}{" "}
                    · {clock.format(new Date(item.at))}
                  </small>
                  {item.state === "failed" && (
                    <p role="alert">
                      발송하지 못했어요. 권한과 첨부를 확인하고 다시 예약해
                      주세요.
                    </p>
                  )}
                  <p>{item.text}</p>
                  {item.files.map((id) => (
                    <span key={id}>
                      {assets.find((a) => a.id === id)?.label ??
                        "첨부파일"}{" "}
                    </span>
                  ))}
                  <footer>
                    {cancel === item.id ? (
                      <>
                        <span>예약을 취소할까요?</span>
                        <button disabled={busy} onClick={() => ask(undefined)}>
                          유지
                        </button>
                        <button
                          disabled={busy}
                          className="plan-danger"
                          onClick={async () => {
                            setBusy(true);
                            warn("");
                            try {
                              await cancelSchedule(item);
                              ask(undefined);
                            } catch {
                              warn(
                                "예약을 취소하지 못했어요. 처리 상태를 다시 확인해 주세요.",
                              );
                            } finally {
                              await query.refetch();
                              setBusy(false);
                            }
                          }}
                        >
                          취소 확정
                        </button>
                      </>
                    ) : (
                      <>
                        <button disabled={busy} onClick={() => edit(item)}>
                          수정
                        </button>
                        <button disabled={busy} onClick={() => ask(item.id)}>
                          예약 취소
                        </button>
                      </>
                    )}
                  </footer>
                </section>
              ))
            )}
            {problem && <p role="alert">{problem}</p>}
          </PlanDialog>
        )
      )}
    </>
  );
}
