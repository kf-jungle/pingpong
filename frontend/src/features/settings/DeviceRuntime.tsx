import { useEffect, useLayoutEffect, useState } from "react";
import { useMember } from "../account/account";
import { useAudio } from "../call/audioSettings";
import { pauseTalkKey, talkKeyLabel } from "../call/pushToTalk";
import {
  useRoomCall,
  setRoomMicrophone,
  wakeRoomAgent,
  startRoomSound,
} from "../room/roomCall";
import { useRoomSession } from "../room/roomSession";
import {
  useRoomSettings,
  setRoomInterpretationEnabled,
} from "../room/roomSettings";
import {
  accelerator,
  actions,
  effective,
  ids,
  ownerKey,
  readDevice,
  useDevice,
  type Action,
} from "./device";
import "./appearance.css";

export function DeviceRuntime() {
  const member = useMember();
  const { theme, size, keys } = useDevice((s) => s.prefs);
  const editing = useDevice((s) => s.editing);
  const talkKey = useAudio((s) => s.talkKey);
  const sid = useRoomCall((s) =>
    s.call?.connection === "connected"
      ? (s.call.participantSid ?? "connected")
      : null,
  );
  const [status, setStatus] = useState<{ sid: string | null; text: string }>();
  const notice = status?.sid === sid ? status?.text : "";
  useLayoutEffect(() => {
    const owner = ownerKey();
    function load() {
      useDevice.setState({
        owner,
        prefs: readDevice(owner),
        editing: null,
        unavailable: [],
        warning: "",
      });
    }
    load();
    const storage = (e: StorageEvent) => {
      if (e.key === owner || !e.key) load();
    };
    window.addEventListener("storage", storage);
    return () => window.removeEventListener("storage", storage);
  }, [member?.userId]);
  useLayoutEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    const update = () => {
      const root = document.documentElement;
      root.dataset.theme =
        theme === "system" ? (media?.matches ? "dark" : "light") : theme;
      root.dataset.textSize = size;
    };
    update();
    media?.addEventListener?.("change", update);
    return () => media?.removeEventListener?.("change", update);
  }, [theme, size]);
  useLayoutEffect(() => {
    pauseTalkKey(!!editing);
    return () => pauseTalkKey(false);
  }, [editing]);
  useEffect(() => {
    const app = window.pingpongDesktop;
    if (!app?.shortcuts) return;
    let current = true;
    const next = effective(keys, talkKey);
    void app
      .shortcuts(sid ? next : null, false)
      .catch(() => ids.filter((id) => next[id]))
      .then((unavailable) => {
        if (current) useDevice.setState({ unavailable });
      });
    return () => {
      current = false;
    };
  }, [keys, sid, talkKey]);
  useEffect(() => {
    const desktop = window.pingpongDesktop;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let pending = false;
    let microphoneRevision = 0;
    function show(
      kind: "ready" | "press" | "muted" | "busy" | "failed",
      text: string,
      ms = 3000,
    ) {
      if (!active) return;
      clearTimeout(timer);
      desktop?.agentStatus?.(kind, ms);
      setStatus({ sid, text });
      timer = setTimeout(() => setStatus(undefined), ms);
    }
    async function run(id: Action, k: string) {
      const state = useDevice.getState();
      const { call, originalOnly } = useRoomCall.getState();
      if (
        !sid ||
        !call ||
        useRoomSession.getState().leaving ||
        useRoomSession.getState().authErrorCode ||
        (call.participantSid ?? "connected") !== sid ||
        call.connection !== "connected" ||
        state.editing ||
        state.busy ||
        !k ||
        effective(state.prefs.keys, useAudio.getState().talkKey)[id] !== k
      )
        return;
      if (id === "overlay") {
        desktop?.toggleOverlay?.();
        return;
      }
      if (id === "mic") {
        await setRoomMicrophone(!call.micOn);
        return;
      }
      if (id === "listen") {
        if (call.soundBlocked) startRoomSound();
        useAudio.setState((s) => ({
          deafened: call.soundBlocked ? false : !s.deafened,
        }));
        return;
      }
      if (id === "translate") {
        const current = useRoomSession.getState().mySettings;
        if (
          current &&
          useRoomSettings.getState().pending.interpretationOn === undefined
        )
          setRoomInterpretationEnabled(
            !current.interpretationOn || originalOnly,
          );
        return;
      }
      if (id !== "agent" || pending) return;
      if (!call.micOn)
        return show(
          "muted",
          "마이크가 꺼져 있어요. 마이크를 켠 뒤 다시 불러 주세요.",
        );
      pending = true;
      const revision = microphoneRevision;
      const started = performance.now();
      try {
        const response = await wakeRoomAgent();
        const left = 5000 - (performance.now() - started);
        if (
          revision !== microphoneRevision ||
          !active ||
          !useRoomCall.getState().call?.micOn
        )
          return;
        if (response === "busy")
          return show(
            "busy",
            "진행 중인 말이나 응답을 마친 뒤 다시 불러 주세요.",
          );
        if (response !== "ready" || left <= 0) throw new Error();
        const audio = useAudio.getState();
        show(
          audio.transmit === "press" ? "press" : "ready",
          audio.transmit === "press"
            ? talkKeyLabel(audio.talkKey) + " 키를 누른 채 명령을 말씀하세요."
            : "명령을 말씀하세요.",
          left,
        );
      } catch {
        if (revision !== microphoneRevision) return;
        show(
          "failed",
          "에이전트 연결을 확인하지 못했어요. 잠시 뒤 호출어로 다시 시도해 주세요.",
        );
      } finally {
        pending = false;
      }
    }
    function keydown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || useDevice.getState().editing)
        return;
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.code === "KeyF"
      ) {
        const search = document.querySelector<HTMLButtonElement>(
          'button[aria-label="메시지 검색"]:not(:disabled),button[data-ui="search"]',
        );
        if (search && !document.querySelector('[aria-modal="true"]')) {
          e.preventDefault();
          if (!e.repeat) search.click();
        }
        return;
      }
      if (!sid || desktop?.shortcuts) return;
      const k = accelerator(e);
      const current = effective(
        useDevice.getState().prefs.keys,
        useAudio.getState().talkKey,
      );
      const id = ids.find((id) => current[id] === k);
      if (!k || !id || id === "overlay") return;
      e.preventDefault();
      if (!e.repeat) void run(id, k);
    }
    const changed = useRoomCall.subscribe((next, before) => {
      if (
        next.call?.participantSid !== before.call?.participantSid ||
        next.call?.micOn !== before.call?.micOn ||
        next.call?.connection !== before.call?.connection
      ) {
        microphoneRevision++;
        setStatus(undefined);
        desktop?.agentStatus?.(null, 0);
      }
    });
    const stop = desktop?.onShortcut?.((id, key) => void run(id, key));
    window.addEventListener("keydown", keydown);
    return () => {
      changed();
      active = false;
      clearTimeout(timer);
      stop?.();
      window.removeEventListener("keydown", keydown);
    };
  }, [sid]);
  const failed = useDevice((s) => s.unavailable);
  return sid && (notice || failed.length > 0) ? (
    <div className="shortcut-status" role="status">
      {notice ||
        actions[failed[0]] +
          " 단축키를 쓸 수 없어요. 설정에서 다른 키를 지정해 주세요."}
    </div>
  ) : null;
}
