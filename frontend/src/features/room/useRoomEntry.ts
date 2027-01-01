import { useMutation, useQueryClient } from "@tanstack/react-query";
import { read, update } from "../../app/store";
import { noteEntryLanguages, prepareMemberEntry } from "../account/account";
import { clearReturnPath } from "../account/returnPath";
import { useInvitation } from "../onboarding/invitation";
import {
  type VoiceTarget,
  enterRoom,
  requireRoomConnection,
  roomProfile,
} from "./roomApi";
import { rememberLanguages } from "./savedLanguages";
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
    }: {
      form: FormData;
      code?: string;
      voice?: VoiceTarget;
      consentConfirmed?: boolean;
      unconfirmed: boolean;
    }) => {
      requireRoomConnection();
      await prepareMemberEntry(!voice || consentConfirmed === true);
      return enterRoom(form, code, voice);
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
            ? { resumeTarget: "call" as const }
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
