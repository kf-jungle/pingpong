// 브라우저에서 실제 SDK의 로컬 캡처와 트랙 교체를 사용하고 서버 발행만 대체한다.
import { Room, type LocalAudioTrack } from "livekit-client";
import { bindAudio, microphone } from "../src/features/call/audioSettings";

export async function checkMicrophone() {
  const room = new Room({ webAudioMix: true });
  const ctx = new AudioContext();
  await room.localParticipant.setAudioContext(ctx);
  const unbind = bindAudio(room, () => {});
  const published: LocalAudioTrack[] = [];
  Object.assign(room.localParticipant, {
    publishTrack: async (track: LocalAudioTrack) => {
      published.push(track);
    },
  });
  try {
    await microphone(room, true);
    const [track] = published;
    const first = track.mediaStreamTrack;
    const attached = track.getProcessor()?.processedTrack === first;
    await track.mute();
    await track.unmute();
    await track.restartTrack();
    const second = track.mediaStreamTrack;
    const restarted =
      track.getProcessor()?.processedTrack === second &&
      second !== first &&
      second.readyState === "live";
    track.stop();
    return {
      count: published.length,
      attached,
      restarted,
      oldState: first.readyState,
      newState: second.readyState,
    };
  } finally {
    for (const track of published) if (!track.isStopped) track.stop();
    unbind();
    await ctx.close();
    await room.disconnect();
  }
}
