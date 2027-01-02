import { useMutation, useQueryClient } from "@tanstack/react-query";
import { read, update } from "../../app/store";
import {
  currentMember,
  noteEntryLanguages,
  prepareMemberEntry,
} from "../account/account";
import { ApiError } from "../../shared/api/client";
import { clearReturnPath } from "../account/returnPath";
import { useInvitation } from "../onboarding/invitation";
import {
  type VoiceTarget,
  enterRoom,
  requireRoomConnection,
  roomProfile,
} from "./roomApi";
import { rememberLanguages, savedLanguages } from "./savedLanguages";
import { useSession } from "./session";

export const entryKey = ["room", "entry"];

/** 방을 만들거나 초대로 입장한다. 방 만들기 창과 AI 창이 함께 쓴다. */
export function useRoomEntry() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: entryKey,
    networkMode: "always",
    retry: false,
    mutationFn: async ({
      form,
      code,
      voice,
      consentConfirmed,
      requestId,
    }: {
      form: FormData;
      code?: string;
      voice?: VoiceTarget & { openedBy: string };
      consentConfirmed?: boolean;
      requestId?: string;
      unconfirmed: boolean;
    }) => {
      requireRoomConnection();
      const before = currentMember();
      if (voice && before?.userId !== voice.openedBy)
        throw new ApiError("LOGIN_REQUIRED", 0);
      await prepareMemberEntry(!voice || consentConfirmed === true);
      if (voice) {
        const latest = currentMember();
        if (!latest || latest.userId !== before?.userId)
          throw new ApiError("LOGIN_REQUIRED", 0);
        const local = savedLanguages();
        form.set("nickname", latest.nickname);
        form.set("speak_lang", latest.speakLang ?? local.speakLang);
        form.set("listen_lang", latest.listenLang ?? local.listenLang);
      }
      return enterRoom(form, code, voice, requestId);
    },
    // 요청 중 다른 화면으로 이동해도 서버에서 확정한 입장 정보는 보존한다.
    onSuccess(current, { code, form, voice }) {
      const profile = roomProfile(form);
      rememberLanguages(profile.speakLang, profile.listenLang);
      noteEntryLanguages(profile);
      clearReturnPath();
      useSession.setState({
        current: {
          ...current,
          entryCode: code,
          entry: { ...profile, session: current },
          ...(voice
            ? {
                freshVoice: true,
                voiceOrigin: {
                  serverId: voice.serverId,
                  channelId: voice.channelId,
                },
              }
            : code
              ? {}
              : { freshHost: true }),
        },
      });
      if (voice) void client.invalidateQueries({ queryKey: ["servers"] });
      if (!code) return;
      if (useInvitation.getState().pending?.code === code) {
        useInvitation.setState({ pending: null });
      }
      if (!import.meta.env.DEV) return;
      const input = read().code;
      if (input === code || input === "/i/" + code) update({ code: "" });
    },
    gcTime: 0,
  });
}
