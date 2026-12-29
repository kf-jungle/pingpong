// 재동기화 때는 울리지 않고 새 퇴장 알림만 한 번 짧게 재생한다.
export function playDeparture() {
  if (typeof AudioContext === "undefined") return;
  let context: AudioContext | undefined;
  try {
    const audio = (context = new AudioContext());
    if (audio.state !== "running") {
      void audio.close();
      return;
    }
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    tone.frequency.setValueAtTime(620, now);
    tone.frequency.exponentialRampToValueAtTime(360, now + 0.13);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
    tone.connect(gain).connect(audio.destination);
    tone.onended = () => void audio.close();
    tone.start(now);
    tone.stop(now + 0.18);
  } catch {
    // 알림음을 지원하지 않아도 방의 실시간 이벤트 처리는 계속한다.
    void context?.close();
    console.warn("퇴장 알림음을 재생할 수 없어요.");
  }
}
