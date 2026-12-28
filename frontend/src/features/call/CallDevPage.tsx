import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { z } from "zod";
import { createLiveCall, type CallState } from "./liveCall";

const connectionLabels: Record<CallState["connection"], string> = {
  disconnected: "연결 안 됨",
  connecting: "연결 중",
  connected: "연결됨",
  reconnecting: "다시 연결 중",
  signalReconnecting: "다시 연결 중",
};

const interpretationLabels: Record<CallState["interpretation"], string> = {
  ok: "통역음을 듣고 있어요.",
  failed: "통역이 안 돼서 원음을 들려주고 있어요. 통화는 이어져요.",
  off: "원음을 듣고 있어요.",
};

function readCallData(hash: string) {
  // 함수 밖에 두면 이 화면을 뺀 배포용 빌드에도 스키마가 남는다.
  const participant = z
    .object({
      participant_id: z.string().min(1),
      nickname: z.string(),
      speak_lang: z.string().min(1),
      listen_lang: z.string().min(1),
      interpretation_on: z.boolean(),
    })
    .transform((v) => ({
      participantId: v.participant_id,
      nickname: v.nickname,
      speakLang: v.speak_lang,
      listenLang: v.listen_lang,
      interpretationOn: v.interpretation_on,
    }));
  const callData = z.object({
    entry: z.object({
      participant_id: z.string().min(1),
      livekit_token: z.string().min(1),
    }),
    participants: z.array(participant),
  });
  let json: unknown;
  try {
    json = JSON.parse(decodeURIComponent(hash.slice(1)));
  } catch {
    return null; // 오류 메시지에 주소에 든 토큰이 섞일 수 있어 내용은 남기지 않는다.
  }
  const { data } = callData.safeParse(json);
  const me = data?.participants.find(
    (p) => p.participantId === data.entry.participant_id,
  );
  return data && me
    ? { me, participants: data.participants, token: data.entry.livekit_token }
    : null;
}

export function CallDevPage() {
  const { hash } = useLocation();
  const data = readCallData(hash);
  const url: unknown = import.meta.env.VITE_LIVEKIT_URL;
  return (
    <main className="dev-page">
      <nav>
        <Link to="/">통화로</Link>
        <Link to="/dev/screens">화면 목록</Link>
      </nav>
      <h1>통역 통화 시험</h1>
      {!data ? (
        <p role="alert">
          입장 정보가 없거나 잘못됐어요. ai-worker/scripts/dev_room.py가 출력한
          주소를 그대로 열어 주세요.
        </p>
      ) : typeof url !== "string" || !url ? (
        <p role="alert">
          .env에 VITE_LIVEKIT_URL이 없어요. .env.example을 보고 추가한 뒤 개발
          서버를 다시 켜 주세요.
        </p>
      ) : (
        <Call key={hash} url={url} {...data} />
      )}
    </main>
  );
}

function Call({
  url,
  token,
  me,
  participants,
}: NonNullable<ReturnType<typeof readCallData>> & { url: string }) {
  const [state, setState] = useState<CallState | null>(null);
  const [error, setError] = useState("");
  const [call] = useState(() => createLiveCall(me, participants, setState));
  useEffect(() => () => void call.leave(), [call]);

  const connection = state?.connection ?? "disconnected";
  const joined = connection !== "disconnected" && connection !== "connecting";
  async function setMicrophone(on: boolean) {
    setError("");
    try {
      await call.setMicrophone(on);
    } catch {
      setError("마이크를 켜지 못했어요. 상대 목소리는 계속 들을 수 있어요.");
    }
  }
  async function enter() {
    setError("");
    try {
      await call.join(url, token);
    } catch {
      setError(
        "통화에 연결하지 못했어요. LiveKit이 켜져 있는지, 주소를 만든 지 10분이 지나지 않았는지 확인해 주세요.",
      );
      return;
    }
    await setMicrophone(true);
  }
  return (
    <>
      <div className="dev-summary">
        <button
          disabled={connection !== "disconnected"}
          onClick={() => void enter()}
        >
          입장
        </button>
        <button
          disabled={!joined}
          aria-pressed={joined && !state?.micOn}
          onClick={() => void setMicrophone(!state?.micOn)}
        >
          음소거
        </button>
        <button disabled={!joined} onClick={() => void call.leave()}>
          퇴장
        </button>
        {joined && state?.soundBlocked && (
          <button onClick={() => void call.startSound()}>소리 켜기</button>
        )}
        <span>{connectionLabels[connection]}</span>
      </div>
      {error && <p role="alert">{error}</p>}
      <p role="status">
        {!joined
          ? "입장 전이에요."
          : interpretationLabels[state?.interpretation ?? "off"]}
      </p>
      <table>
        <thead>
          <tr>
            {["참여자", "말하는 언어", "상태", "원음 음량"].map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {participants.map((p) => {
            const isMe = p.participantId === me.participantId;
            const volume = state?.volumes[p.participantId];
            const present = isMe ? joined : volume !== undefined;
            return (
              <tr key={p.participantId} data-participant={p.participantId}>
                <td>
                  {p.nickname}
                  {isMe && " (나)"}
                </td>
                <td>{p.speakLang}</td>
                <td>
                  {!present
                    ? "방에 없음"
                    : state?.speaking.includes(p.participantId)
                      ? "말하는 중"
                      : "듣는 중"}
                </td>
                <td data-volume={volume}>{volume ?? "-"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
