import { useState } from "react";
import { Link } from "react-router";
import partial from "../../../../contracts/examples/speech.partial.json";
import final from "../../../../contracts/examples/speech.final.json";
import translation from "../../../../contracts/examples/speech.translation.json";
import { applyFrame, speechFrame, type Caption } from "./speech";
const frames = [partial, final, translation].map((item) =>
  speechFrame.parse(item),
);
export function SpeechDemo() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [rows, setRows] = useState<Caption[]>([]);
  return (
    <main className="dev-page">
      <nav>
        <Link to="/">통화로</Link>
        <Link to="/dev/screens">화면 목록</Link>
      </nav>
      <h1>음성 인식 · 번역 모의 응답</h1>
      <p>
        실제 음성을 녹음하지 않아요. contracts/examples의 샘플을 순서대로
        처리합니다.
      </p>
      <div className="dev-summary">
        <button
          disabled={paused}
          onClick={() => {
            if (index === frames.length) {
              setRows([]);
              setIndex(0);
              return;
            }
            setRows(applyFrame(rows, frames[index]));
            setIndex(index + 1);
          }}
        >
          {["중간 인식", "최종 인식", "통역 결과", "초기화"][index]}
        </button>
        <button aria-pressed={paused} onClick={() => setPaused(!paused)}>
          {paused ? "통역 다시 시도" : "워커 중단 시연"}
        </button>
        <Link to="/screens/call-fallback">통화 중 장애 화면</Link>
      </div>
      <p role="status">
        {paused
          ? "통역이 중단됐어요. 원음 통화는 유지돼요."
          : "원음 통화 유지 · 모의 워커 정상"}
      </p>
      {rows.map((row) => (
        <section key={row.utteranceId}>
          <code>
            {row.participantId} · {row.utteranceId}
          </code>
          <h2>{row.translation || row.source}</h2>
          <p>
            {row.final ? "최종 인식" : "중간 인식"} · {row.source}
          </p>
        </section>
      ))}
    </main>
  );
}
