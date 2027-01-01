import type { NavigateFunction } from "react-router";
import { channelPath } from "../channel/serverApi";
import type { VoiceTarget } from "../room/roomApi";
import { useInvitation } from "../onboarding/invitation";

export type PartySearch = {
  game: string;
  lang: string;
  serverId?: string;
  channelId?: string;
};

export function partyListPath(search?: Partial<PartySearch>) {
  if (!search?.serverId || typeof search.serverId !== "string")
    return "/screens/home";
  const params = new URLSearchParams({ server_id: search.serverId });
  if (typeof search.channelId === "string")
    params.set("channel_id", search.channelId);
  return "/screens/party-board?" + params;
}

export type PartyDestination = {
  partySearch: PartySearch;
  originKey: string;
  code?: string;
  voice?: VoiceTarget & { serverId: string };
};

// 초대 코드는 메모리에만 보관한다. 입장 화면이 최신 정원과 수신 권한을 다시 확인한다.
export function openPartyEntry(
  navigate: NavigateFunction,
  { partySearch, originKey, code, voice }: PartyDestination,
) {
  if (voice) {
    void navigate(
      channelPath(voice.serverId, {
        type: "voice",
        channelId: voice.channelId,
      }),
      { state: { openVoice: voice } },
    );
    return;
  }
  if (!code) {
    void navigate("/rooms/new", {
      state: {
        partySearch,
        game: partySearch.game,
        guest: true,
        recruit: true,
      },
    });
    return;
  }
  useInvitation.setState({ pending: { code, originKey }, failure: null });
  void navigate("/rooms/join", {
    state: { inviteFrom: originKey, partySearch },
  });
}
