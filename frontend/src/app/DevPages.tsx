import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { screens, byId } from "./screens";
import { endpoints } from "../shared/api/catalog";
import { parseChecklist } from "../shared/api/checklist";

function ApiTable({ query }: { query: string }) {
  const [owner, setOwner] = useState("전체"),
    [pending, setPending] = useState(false);
  const { data, error } = useQuery({
    queryKey: ["checklist"],
    queryFn: async () => {
      const res = await fetch("/__pingpong/checklist", { cache: "no-store" });
      if (!res.ok) throw new Error("docs/api-integration.md를 읽을 수 없어요.");
      return parseChecklist(await res.text());
    },
    refetchOnWindowFocus: "always",
    retry: false,
  });
  if (error) return <p role="alert">{error.message}</p>;
  if (!data) return <p>연동표 읽는 중…</p>;
  const rows = data.filter(
    (r) =>
      (owner === "전체" || owner === r.owner) &&
      r.text.toLowerCase().includes(query),
  );
  const done = rows.filter((r) => r.complete).length;
  return (
    <>
      <div className="dev-summary">
        <strong>
          연동 {done} / {rows.length}
        </strong>
        <select
          aria-label="담당자"
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
        >
          {["전체", ...new Set(data.map((r) => r.owner))].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <label>
          <input
            type="checkbox"
            checked={pending}
            onChange={(e) => setPending(e.target.checked)}
          />{" "}
          미연동만 보기
        </label>
      </div>
      <p>
        실제 연결을 확인하면 docs/api-integration.md의 첫 칸을 O로 바꾸고 검증
        기록을 남겨 주세요.
      </p>
      <table>
        <thead>
          <tr>
            {["연동", "ID", "담당", "기능 · 경로", "화면"].map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows
            .filter((r) => !pending || !r.complete)
            .map((r) => {
              const endpoint = Object.hasOwn(endpoints, r.id)
                ? endpoints[r.id as keyof typeof endpoints]
                : null;
              const screen = byId.get(endpoint?.screen ?? "");
              return (
                <tr key={r.id}>
                  <td>{r.complete ? "O" : "X"}</td>
                  <td>{r.id}</td>
                  <td>{r.owner}</td>
                  <td>{r.title}</td>
                  <td>
                    {screen && (
                      <Link to={"/screens/" + screen.id}>{screen.title}</Link>
                    )}
                  </td>
                </tr>
              );
            })}
        </tbody>
      </table>
    </>
  );
}
export function DevPages({ api }: { api: boolean }) {
  const [filter, setFilter] = useState(""),
    [kind, setKind] = useState("전체");
  const query = filter.trim().toLowerCase();
  const all = screens
    .filter(
      (s) =>
        (kind === "전체" || (kind === "추가 상태") === s.state) &&
        [s.title, s.id, s.group, s.frame, s.area]
          .join(" ")
          .toLowerCase()
          .includes(query),
    )
    .sort((a, b) => a.frame.localeCompare(b.frame));
  return (
    <main className="dev-page">
      <nav>
        <Link to="/">
          <img src="/pingpong.svg" width={32} alt="PingPong" />
          메인으로
        </Link>
        <Link to="/dev/screens">화면 목록</Link>
        <Link to="/dev/canvas">캔버스 보기</Link>
        <Link to="/dev/api">API 연동표</Link>
        <Link to="/dev/speech">통역 시연</Link>
      </nav>
      <h1>{api ? "API 연동표" : "PingPong v1.5"}</h1>
      <input
        type="search"
        aria-label="검색"
        placeholder={
          api ? "API, 담당자, 화면 검색" : "화면 이름, ID, Figma 번호 검색"
        }
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {api ? (
        <ApiTable query={query} />
      ) : (
        <>
          <div className="dev-summary">
            {["전체", "기본 화면", "추가 상태"].map((label, i) => (
              <button
                key={label}
                aria-pressed={kind === label}
                onClick={() => setKind(label)}
              >
                {label}{" "}
                {
                  [
                    screens.length,
                    screens.filter((s) => !s.state).length,
                    screens.filter((s) => s.state).length,
                  ][i]
                }
              </button>
            ))}
            <span>M 키로 목록 열기</span>
          </div>
          {all.map((s) => (
            <Link key={s.id} className="dev-row" to={"/screens/" + s.id}>
              <small>{s.frame}</small>
              <strong>{s.title}</strong>
              <code>{s.id}</code>
              <span>{s.state ? "추가 상태" : s.group}</span>
            </Link>
          ))}
        </>
      )}
    </main>
  );
}
