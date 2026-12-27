import { read, update } from "../../app/store";
import { microphoneError } from "../onboarding/useMicrophone";

export async function toggleMicrophone() {
  const { current, mic, micRequest } = read();
  if (current === null || micRequest) return;
  if (mic) {
    update({ mic: false });
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    update({
      micError:
        "이 환경에서는 마이크를 사용할 수 없어요. 음소거로 계속 참여할 수 있어요.",
    });
    return;
  }
  const request = Symbol();
  update({ micRequest: request, micError: null });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
    // 모의 통화에서는 권한만 확인한다. 요청 중 퇴장한 경우에도 장치를 해제한다.
    stream.getTracks().forEach((track) => track.stop());
    if (read().micRequest === request) update({ mic: true, micRequest: null });
  } catch (error) {
    if (read().micRequest !== request) return;
    const reason = microphoneError(error);
    update({
      micRequest: null,
      micError:
        reason === "denied"
          ? "마이크가 꺼져 있어요. 말하려면 권한을 허용한 뒤 마이크를 다시 켜 주세요."
          : reason === "busy"
            ? "마이크를 사용 중인 앱을 닫고 다시 켜 주세요."
            : "마이크 연결을 확인하고 다시 켜 주세요.",
    });
  }
}
