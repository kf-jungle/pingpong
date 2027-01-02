import { useQuery } from "@tanstack/react-query";
import { RotateCw } from "lucide-react";
import { languages, roomMetrics, type RoomSession } from "./roomApi";
import "./roomReport.css";

const reasons = {
  notPlayed: "소리가 나지 않았어요",
  unreported: "듣는 기기가 답하지 않았어요",
  clockUnsynced: "두 기기의 시계를 맞추지 못했어요",
  unmatched: "앞말과 이어져 구분하지 못했어요",
  speechEndUnknown: "말이 끝난 때를 알 수 없었어요",
  forcedEnd: "말이 길어 중간에 나눠 통역했어요",
  endUnknown: "첫 소리만 재고 끝난 때는 알 수 없었어요",
};

function seconds(ms: number | null) {
  return ms === null ? "아직 몰라요" : (ms / 1000).toFixed(2) + "초";
}

/** 이 방에서 말이 끝나고 통역이 들리기까지 걸린 시간. 재지 못한 말은 이유별로 따로 센다. */
export function RoomReport({ session }: { session: RoomSession }) {
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["room-metrics", session.roomId],
    queryFn: ({ signal }) => roomMetrics(session, signal),
    networkMode: "always",
    retry: false,
  });
  return (
    <div className="rr">
      <p>말이 끝난 때부터 듣는 사람의 기기에서 통역이 들린 때까지예요.</p>
      {isError ? (
        <p role="alert">통역 시간을 불러오지 못했어요.</p>
      ) : !data ? (
        <p role="status">불러오고 있어요…</p>
      ) : (
        !data.length && <p>아직 통역한 말이 없어요.</p>
      )}
      {data?.map(({ sourceLang, targetLang, playback }) => {
        const title = languages[sourceLang] + " → " + languages[targetLang];
        const missing = Object.entries(playback?.missing ?? {}).filter(
          ([, times]) => times > 0,
        );
        return (
          <section key={title}>
            {playback ? (
              <>
                <table>
                  <caption>{title}</caption>
                  <thead>
                    <tr>
                      <td />
                      <th scope="col">보통</th>
                      <th scope="col">느린 5%</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">첫 소리가 들리기까지</th>
                      <td>{seconds(playback.firstSound.p50)}</td>
                      <td>{seconds(playback.firstSound.p95)}</td>
                    </tr>
                    <tr>
                      <th scope="row">끝까지 들리기까지</th>
                      <td>{seconds(playback.completed.p50)}</td>
                      <td>{seconds(playback.completed.p95)}</td>
                    </tr>
                  </tbody>
                </table>
                <small>
                  첫 소리는 {playback.firstSound.count}번, 끝은{" "}
                  {playback.completed.count}번 쟀어요.{" "}
                  {missing.length
                    ? "재지 못한 말은 아래에 있어요."
                    : "재지 못한 말은 없어요."}
                </small>
                {!!missing.length && (
                  <ul>
                    {missing.map(([reason, times]) => (
                      <li key={reason}>
                        {reasons[reason as keyof typeof reasons]} · {times}번
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p>{title} · 아직 기기에서 잰 기록이 없어요.</p>
            )}
          </section>
        );
      })}
      {!!data?.length && (
        <small>
          느린 5%는 20번 이상 재고, 재지 못한 말이 적을 때만 보여 드려요.
        </small>
      )}
      <button
        type="button"
        disabled={isFetching}
        onClick={() => void refetch()}
      >
        <RotateCw size={16} aria-hidden="true" />
        {isFetching ? "불러오는 중…" : "새로 고침"}
      </button>
    </div>
  );
}
