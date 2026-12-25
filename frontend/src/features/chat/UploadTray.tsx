import { useState } from "react";

type FileItem = {
  name: string;
  status: "ready" | "sending" | "failed" | "large";
};
const labels = {
  ready: "업로드 완료",
  sending: "36% 올리는 중",
  failed: "연결이 끊겼어요.",
  large: "25MB를 초과했어요.",
};
export function UploadTray({ failed = false }: { failed?: boolean }) {
  const [items, setItems] = useState<FileItem[]>([
    { name: "착지경로.png", status: "ready" },
    { name: "탄도계산표.xlsx", status: failed ? "failed" : "sending" },
    { name: "연습기록.zip", status: "failed" },
    { name: "치킨장면_풀영상.mp4", status: "large" },
  ]);
  return (
    <div className="pp-upload">
      <div className="pp-row">
        <div>
          <b>파일 올리기</b>
          <p className="pp-note">시연용 · 파일을 실제로 전송하지 않아요.</p>
        </div>
        <label className="btn">
          파일 선택
          <input
            type="file"
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              setItems((old) => [
                ...old,
                ...files.map((f): FileItem => ({
                  name: f.name,
                  status: f.size > 25 * 1024 * 1024 ? "large" : "ready",
                })),
              ]);
              e.target.value = "";
            }}
          />
        </label>
        <button
          type="button"
          className="btn qui"
          data-return=""
          data-go="channel-text"
          aria-label="첨부 닫기"
        >
          닫기
        </button>
      </div>
      {items.map((item, i) => (
        <div data-file={i} className="pp-row" key={i}>
          <div>
            <b className="t">{item.name}</b>
            <small>{labels[item.status]}</small>
            {item.status === "sending" && <progress value={36} max={100} />}
          </div>
          {item.status === "failed" && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                setItems(
                  items.map((f) =>
                    f === item ? { ...f, status: "ready" } : f,
                  ),
                )
              }
            >
              다시 올리기
            </button>
          )}
          <button
            type="button"
            className="btn qui"
            onClick={() => setItems(items.filter((f) => f !== item))}
          >
            {item.status === "sending" ? "취소" : "빼기"}
          </button>
        </div>
      ))}
      <div className="pp-row">
        <input
          className="rev-input"
          name="caption"
          placeholder="설명 쓰기"
          maxLength={160}
        />
        <button
          type="button"
          className="btn pri"
          data-pp="send-files"
          disabled={!items.some((f) => f.status === "ready")}
        >
          보내기
        </button>
      </div>
    </div>
  );
}
