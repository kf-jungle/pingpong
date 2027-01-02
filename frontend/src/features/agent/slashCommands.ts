import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Lang } from "../room/roomSchemas";
import { useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import {
  commandLimit,
  fetchSlashCommands,
  sendCommand,
  type SlashCommand,
} from "./agentApi";
import { openAgentWindow, useAgentWindow } from "./agentWindow";

// 서버가 이름을 견줄 때와 같게 맞춘다.
const plain = (name: string) => name.normalize("NFKC").toLowerCase();
const typedName = (text: string) => /^\s*[/／](\S*)$/.exec(text)?.[1];

/** 이름을 적는 동안 고를 수 있는 명령. 어느 언어의 이름으로 찾아도 된다. */
export function matchSlash(
  commands: SlashCommand[],
  text: string,
  { inRoom, isHost }: { inRoom: boolean; isHost: boolean },
) {
  const typed = typedName(text);
  if (typed === undefined) return [];
  return commands.filter(
    ({ names, inRoomOnly, hostOnly }) =>
      (inRoom || !inRoomOnly) &&
      (isHost || !hostOnly) &&
      Object.values(names).some((name) => plain(name).startsWith(plain(typed))),
  );
}

/** 입력창에 `/`를 적으면 뜨는 명령 목록. 목록을 불러오지 못해도 명령은 직접 적어 보낼 수 있다. */
export function useSlashList(
  text: string,
  fill: (text: string) => void,
  lang: Lang = "ko",
) {
  const id = useId();
  const inRoom = useSession((s) => !!s.current);
  const isHost = useRoomSession(
    (s) => !!s.room && s.room.hostParticipantId === s.myParticipantId,
  );
  const { data } = useQuery({
    queryKey: ["agent", "commands"],
    queryFn: fetchSlashCommands,
    enabled: typedName(text) !== undefined,
    staleTime: Infinity,
  });
  const [closed, setClosed] = useState<string>();
  const [moved, setMoved] = useState({ text, index: 0 });
  const items =
    data && closed !== text ? matchSlash(data, text, { inRoom, isHost }) : [];
  // 고르는 사이 방장이 바뀌면 목록이 짧아진다.
  const active =
    moved.text === text
      ? Math.min(moved.index, Math.max(items.length - 1, 0))
      : 0;
  const choose = (item: SlashCommand) => fill(`/${item.names[lang]} `);

  /** 목록이 쓴 키이면 true. 입력창은 그 키로 다른 일을 하지 않는다. */
  function onKeyDown(event: KeyboardEvent) {
    if (!items.length || event.nativeEvent.isComposing || event.keyCode === 229)
      return false;
    const item = items[active];
    if (event.key === "Escape") setClosed(text);
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      const step = event.key === "ArrowUp" ? items.length - 1 : 1;
      setMoved({ text, index: (active + step) % items.length });
    } else if (event.shiftKey) return false;
    else if (event.key === "Enter") {
      // 뒤에 적을 값이 없는 명령을 끝까지 적었으면 바로 보낸다.
      const typed = plain(typedName(text) ?? "");
      if (
        !item.usage &&
        Object.values(item.names).some((name) => plain(name) === typed)
      )
        return false;
      choose(item);
    } else if (event.key === "Tab") choose(item);
    else return false;
    event.preventDefault();
    // 목록만 닫고, 목록을 띄운 창까지 닫지 않는다.
    event.stopPropagation();
    return true;
  }
  return {
    popup: { id, lang, items, active, choose },
    onKeyDown,
    inputProps: items.length
      ? { "aria-controls": id, "aria-activedescendant": `${id}-${active}` }
      : {},
  };
}

/** 채팅 입력창에 적은 명령. 채팅으로 올리지 않고 따로 보내며, 고쳐 적어야 할 때만 글을 남긴다. */
export function useChatCommand(text: string, clear: () => void) {
  const latest = useRef(text);
  useEffect(() => {
    latest.current = text;
  }, [text]);
  const unsent = useRef<{ sentence: string; eventId: string }>(null);
  const busy = useRef(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState({ text: "", reason: "" });

  async function submit() {
    const sentence = text.trim();
    if (busy.current) return;
    const stay = (reason: string) => setProblem({ text, reason });
    if (sentence.length > commandLimit)
      return stay(`명령은 ${commandLimit}자까지 보낼 수 있어요.`);
    // 보내졌는지 모르는 명령을 다시 보내면 서버가 앞의 요청과 같은 것으로 알게 한다.
    const eventId =
      unsent.current?.sentence === sentence
        ? unsent.current.eventId
        : crypto.randomUUID();
    unsent.current = null;
    busy.current = true;
    setSending(true);
    stay("");
    useAgentWindow.setState({ chatCommand: "sending" });
    const session = useSession.getState().current;
    const { turn } = useAgentWindow.getState();
    let chatCommand = null;
    try {
      const reply = await sendCommand(sentence, { eventId });
      if (
        reply.code === "COMMAND_NOT_FOUND" ||
        reply.code === "INVALID_REQUEST"
      ) {
        chatCommand = { commandId: reply.commandId };
        stay(reply.text ?? "그런 명령은 없어요.");
      } else if (
        !session &&
        (useSession.getState().current ||
          useAgentWindow.getState().turn !== turn)
      ) {
        // 기다리는 사이 방에 들어갔거나 AI 창에서 다른 글을 보냈으면 그 자리를 빼앗지 않는다.
        stay(
          "다른 일을 하는 사이라 초안을 보여 주지 못했어요. 다시 보내 주세요.",
        );
      } else {
        if (latest.current === text) clear();
        // 방 안의 결과는 화면 아래 알림에 나온다. 방 밖에서는 방 초안을 AI 창에서 이어서 확인한다.
        if (!session)
          openAgentWindow({
            text: sentence,
            eventId,
            commandId: null,
            status: "answered",
            reply,
          });
      }
    } catch {
      unsent.current = { sentence, eventId };
      stay("명령을 보내지 못했어요. 다시 보내 주세요.");
    } finally {
      busy.current = false;
      setSending(false);
      useAgentWindow.setState({ chatCommand });
    }
  }
  return { submit, sending, problem: problem.text === text && problem.reason };
}
