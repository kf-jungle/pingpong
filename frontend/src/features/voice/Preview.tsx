import { useEffect, useRef } from "react";
import { encodeWav } from "./recording";
export function Preview({
  clip,
  index,
}: {
  clip: Float32Array;
  index: number;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(encodeWav([clip]));
    const player = audio.current!;
    player.src = url;
    return () => {
      player.pause();
      URL.revokeObjectURL(url);
    };
  }, [clip]);
  return <audio ref={audio} controls aria-label={`${index + 1}번 녹음 확인`} />;
}
