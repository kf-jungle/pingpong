import { z } from "zod";
import { createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import {
  currentMember,
  noteLoginRequired,
  setMember,
} from "../account/account";
import { sendRoomCommand } from "../room/roomApi";
import { agentReplySchema, langSchema } from "../room/roomSchemas";
import { receiveAgentReply } from "../room/roomSession";
import { useSession } from "../room/session";

const api = createApi(sessionFetch);

export const commandLimit = 200;

/** 앞 공백을 빼고 `/`로 시작하면 어디에 적든 명령이다. */
export const isSlash = (text: string) => text.trimStart().startsWith("/");

/**
 * 적은 글을 명령이나 질문의 답으로 보낸다. 방에 있으면 결과를 음성 명령과 같은 자리에도 넣는다.
 * @param eventId 보내졌는지 모르는 글을 다시 보낼 때 앞의 값을 넘기면 서버가 두 번 실행하지 않는다.
 */
export async function sendCommand(
  text: string,
  {
    commandId = null,
    eventId = crypto.randomUUID(),
  }: { commandId?: string | null; eventId?: string } = {},
) {
  const body = { event_id: eventId, command_id: commandId, text: text.trim() };
  const session = useSession.getState().current;
  if (session) {
    const reply = await sendRoomCommand(session, body);
    receiveAgentReply(session, reply);
    return reply;
  }
  const reply = await api("R129", agentReplySchema, { body }).catch(
    (error: unknown) => {
      noteLoginRequired(error);
      throw error;
    },
  );
  const member = currentMember();
  // 다른 기기에서 동의를 껐다. 다음 글은 보내기 전에 동의부터 묻는다.
  if (reply.code === "CONSENT_REQUIRED" && member)
    setMember({ ...member, aiProcessing: false });
  return reply;
}

const words = z.record(langSchema, z.string().min(1));
const slashCommandsSchema = z
  .object({
    commands: z.array(
      z.object({
        command: z.string(),
        names: words,
        usage: words.nullable(),
        in_room_only: z.boolean(),
        host_only: z.boolean().default(false),
      }),
    ),
  })
  .transform(({ commands }) =>
    commands.map(({ in_room_only, host_only, ...command }) => ({
      ...command,
      inRoomOnly: in_room_only,
      hostOnly: host_only,
    })),
  );
export type SlashCommand = z.infer<typeof slashCommandsSchema>[number];

/** 지금 쓸 수 있는 `/` 명령과 네 언어의 이름. 이름표는 서버에만 둔다. */
export function fetchSlashCommands({ signal }: { signal: AbortSignal }) {
  return api("R151", slashCommandsSchema, { signal });
}
