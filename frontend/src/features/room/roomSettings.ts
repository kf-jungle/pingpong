import { create } from "zustand";
import {
  entryOutcomeUnknown,
  updateRoomSettings,
  type RoomSession,
  type RoomSettingsChange,
} from "./roomApi";
import { setRoomOriginalOnly } from "./roomCall";
import {
  applyRoomSettings,
  onListenCommand,
  refreshRoomSession,
  roomAccessError,
  useRoomSession,
} from "./roomSession";
import type { RoomSettings } from "./roomSchemas";
import { rememberLanguages } from "./savedLanguages";
import { useSession } from "./session";

type Saving = { session: RoomSession; next: RoomSettingsChange };

const idle = { pending: {}, error: "" };

/** `pending`은 아직 저장이 끝나지 않은 선택이다. 저장된 값은 방 세션의 `mySettings`에 있다. */
export const useRoomSettings = create<{
  pending: RoomSettingsChange;
  error: string;
}>(() => idle);

let saving: Saving | null = null;

// 방이나 토큰이 바뀌면 이전 방의 남은 선택을 보내지 않고, 늦은 응답도 버린다.
useSession.subscribe(({ current }, { current: previous }) => {
  if (current?.roomToken === previous?.roomToken) return;
  saving = null;
  useRoomSettings.setState(idle);
});

/** 요청이 겹치면 순서가 뒤바뀔 수 있으므로 하나씩 보낸다. 기다리는 동안 고른 값은 합쳐서 마지막 선택만 보낸다. */
export function saveRoomSettings(change: RoomSettingsChange) {
  const session = useSession.getState().current;
  if (!session || useRoomSession.getState().authErrorCode) return;
  const { pending } = useRoomSettings.getState();
  const next = { ...pending, ...change };
  // 라디오 버튼은 한 번 눌러도 두 번 알릴 수 있다. 이미 저장 중인 값은 다시 보내지 않는다.
  if (
    next.speakLang === pending.speakLang &&
    next.listenLang === pending.listenLang &&
    next.interpretationOn === pending.interpretationOn
  )
    return;
  useRoomSettings.setState({ pending: next, error: "" });
  if (saving) {
    saving.next = { ...saving.next, ...change };
    return;
  }
  saving = { session, next: change };
  void sendChanges(saving);
}

// 명령으로 바꾸는 듣는 언어도 설정 버튼과 같은 길로 저장하고, 끝난 뒤 저장된 값으로 성공을 가린다.
onListenCommand(
  (listenLang) =>
    new Promise((resolve) => {
      saveRoomSettings({ listenLang });
      const settle = ({ pending }: { pending: RoomSettingsChange }) => {
        if (pending.listenLang) return;
        stop();
        resolve(
          useRoomSession.getState().mySettings?.listenLang === listenLang,
        );
      };
      const stop = useRoomSettings.subscribe(settle);
      settle(useRoomSettings.getState());
    }),
);

/** 통역을 끄는 것은 저장을 기다리지 않고 내 기기에서 바로 원음으로 바꾼다. 켜는 것은 저장된 뒤에 바뀐다. */
export function setRoomInterpretationEnabled(enabled: boolean) {
  if (!enabled) setRoomOriginalOnly(true);
  saveRoomSettings({ interpretationOn: enabled });
}

function failureMessage(change: RoomSettingsChange, next: RoomSettingsChange) {
  const failed = (key: keyof RoomSettingsChange) =>
    change[key] !== undefined && next[key] === undefined;
  const messages = [];
  if (failed("speakLang") || failed("listenLang"))
    messages.push(
      "언어를 저장하지 못해 이전 언어를 유지해요. 다시 골라 주세요.",
    );
  if (failed("interpretationOn"))
    messages.push(
      change.interpretationOn
        ? "통역을 켜지 못해 계속 원음으로 들려요. 다시 시도해 주세요."
        : "통역 끄기를 저장하지 못했지만 이 기기에서는 원음으로 들려요. 다른 사람이 듣는 소리는 바뀌지 않아요.",
    );
  return messages.join(" ");
}

function isSaved(change: RoomSettingsChange, settings: RoomSettings) {
  return (Object.keys(change) as (keyof RoomSettingsChange)[]).every(
    (key) => change[key] === settings[key],
  );
}

/** 저장이 확인된 뒤에 할 일 */
function settle(
  mine: Saving,
  change: RoomSettingsChange,
  settings: RoomSettings,
) {
  if (change.speakLang || change.listenLang)
    rememberLanguages(settings.speakLang, settings.listenLang);
  // 켜는 사이에 다시 껐으면 원음을 유지한다.
  if (change.interpretationOn && mine.next.interpretationOn === undefined)
    setRoomOriginalOnly(false);
}

async function sendChanges(mine: Saving) {
  while (Object.keys(mine.next).length > 0) {
    const change = mine.next;
    mine.next = {};
    try {
      const settings = await updateRoomSettings(mine.session, change);
      if (saving !== mine) return;
      applyRoomSettings(settings);
      settle(mine, change, settings);
    } catch (error) {
      if (saving !== mine) return;
      const rejected = roomAccessError(error);
      if (rejected) mine.next = {};
      // 권한이 끝났거나 응답만 잃었을 수 있으므로 서버에 저장된 값을 다시 확인한다.
      if (rejected || entryOutcomeUnknown(error)) await refreshRoomSession();
      if (saving !== mine) return;
      const saved = useRoomSession.getState().mySettings;
      if (saved && !rejected && isSaved(change, saved)) {
        settle(mine, change, saved);
      } else {
        // 실패한 항목을 그새 다시 골랐으면 마지막 선택의 결과만 알린다.
        const message = failureMessage(change, mine.next);
        if (message) useRoomSettings.setState({ error: message });
      }
    }
    useRoomSettings.setState({ pending: mine.next });
  }
  saving = null;
}
