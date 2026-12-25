import { useState } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { inScope, serverRooms, notify, update, useDemo } from "../../app/store";
import { useGo } from "../../app/navigation";
const defaults = [
  ["개피", "체력이 거의 없는 상태"],
  ["기절", "아직 살릴 수 있음"],
  ["확킬", "완전히 처치"],
  ["자기장", "줄어드는 안전 구역 바깥"],
  ["밀베", "섬 남쪽 군사 기지"],
  ["뚝배기", "머리 방어구"],
  ["엄호", "동료가 이동할 수 있도록 적을 견제하는 것"],
  ["파밍", "필요한 장비와 아이템을 모으는 것"],
].map(([word, meaning]) => ({ word, meaning, scope: "default" }));
const labels: Record<string, string> = {
  all: "전체",
  room: "이 방",
  server: "서버",
  personal: "나만",
  default: "기본",
};
export function Dictionary() {
  const go = useGo();
  const [query, setQuery] = useState(""),
    [tab, setTab] = useState("all"),
    [suggest, setSuggest] = useState(true);
  const state = useDemo(),
    terms = state.terms.filter((t) => inScope(t, state));
  const results = [
    ...terms,
    ...defaults.filter((d) => !terms.some((t) => t.word === d.word)),
  ].filter(
    (t) =>
      (tab === "all" || tab === t.scope) &&
      (t.word + " " + t.meaning).includes(query.trim()),
  );
  function edit(word: string) {
    update({ editing: word });
    go("term-add");
  }
  return (
    <div className="pa-dict">
      <label className="pa-search">
        <Search className="ic" />
        <input
          type="search"
          placeholder="용어 또는 뜻 검색"
          aria-label="용어 또는 뜻 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="pa-tabs">
        {["all", "room", "server", "personal"].map((key) => (
          <button
            key={key}
            aria-pressed={key === tab}
            onClick={(e) => {
              e.stopPropagation();
              setTab(key);
            }}
          >
            {labels[key]}
          </button>
        ))}
      </div>
      {suggest &&
        !query &&
        tab === "all" &&
        !terms.some((t) => t.word === "딸피") && (
          <div className="pp-suggest">
            <div className="pp-candidate">
              <span>이번 판에 3번 나온 표현</span>
              <b>딸피</b>
              <p className="pp-note">체력이 거의 남지 않은 상태</p>
              <div>
                <button className="btn qui" data-go="term-recommend">
                  뜻 확인
                </button>
                <button className="btn qui" onClick={() => setSuggest(false)}>
                  건너뛰기
                </button>
              </div>
            </div>
          </div>
        )}
      <ul className="pa-words">
        {results.map((t) => (
          <li
            key={t.word}
            data-term={t.scope !== "server" ? t.word : undefined}
            data-word={t.word}
          >
            <div>
              <b>{t.word}</b>
              <p>{t.meaning}</p>
            </div>
            <small>{labels[t.scope]}</small>
            {t.scope !== "server" && (
              <button
                className="sy-icon pa-pencil"
                onClick={() => edit(t.word)}
                aria-label={t.word + " 수정"}
              >
                <Pencil className="ic" />
              </button>
            )}
            {t.scope !== "default" && t.scope !== "server" && (
              <button
                className="sy-icon"
                aria-label={t.word + " 삭제"}
                onClick={() => {
                  update((s) => ({ terms: s.terms.filter((v) => v !== t) }));
                  notify(
                    defaults.some((d) => d.word === t.word)
                      ? "기본 뜻으로 복원했어요."
                      : "용어를 삭제했어요.",
                  );
                }}
              >
                <Trash2 className="ic" />
              </button>
            )}
          </li>
        ))}
        {!results.length && <li>일치하는 용어가 없어요.</li>}
      </ul>
      <div className="pa-bottom">
        <button className="btn pri" onClick={() => edit("")}>
          <Plus className="ic" />
          용어 추가
        </button>
        <small className="mut">서버 용어는 관리자만 편집할 수 있어요.</small>
      </div>
    </div>
  );
}
export function TermFields() {
  const [term, meaning] =
    useGo()
      .command?.split("용어")[1]
      ?.split("=")
      .map((s) => s.trim()) ?? [];
  const state = useDemo(),
    { editing, current } = state,
    terms = state.terms.filter((t) => inScope(t, state)),
    rooms = serverRooms(state);
  const original = [...terms, ...defaults].find((t) => t.word === editing);
  const room = rooms.find((r) => r.id === current);
  return (
    <div className="pa-fields">
      <label>
        한국어 용어
        <input
          className="rev-input"
          name="term"
          maxLength={40}
          defaultValue={term ?? editing}
          placeholder="예: 노란 집"
        />
      </label>
      <label>
        뜻
        <input
          className="rev-input"
          name="meaning"
          maxLength={160}
          defaultValue={meaning ?? original?.meaning}
          placeholder="창문이 많은 2층 건물"
        />
      </label>
      <label>
        적용 범위
        <select
          name="scope"
          className="rev-input"
          defaultValue={
            !room || original?.scope === "personal" ? "personal" : "room"
          }
        >
          {room && <option value="room">이 방 · {room.name}</option>}
          <option value="personal">나만</option>
        </select>
      </label>
    </div>
  );
}
