import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Member } from "../account/accountApi";
import { useServers } from "../channel/serverApi";
import { nicknameLimit } from "../room/roomApi";
import { ProfileForm } from "./ProfileForm";
import {
  bioLimit,
  getServerProfile,
  saveServerProfile,
  serverProfileError,
} from "./profileApi";

/** 서버마다 다르게 보일 닉네임과 소개를 정한다. */
export function ServerProfileSettings({ member }: { member: Member }) {
  const servers = useServers();
  const [chosen, choose] = useState("");
  const list = servers.data;
  if (!list)
    return servers.isError ? (
      <p role="alert">
        서버 목록을 불러오지 못했어요.{" "}
        <button
          type="button"
          className="btn"
          disabled={servers.isFetching}
          onClick={() => void servers.refetch()}
        >
          다시 시도
        </button>
      </p>
    ) : (
      <p role="status">서버 목록을 불러오는 중이에요.</p>
    );
  if (!list.length)
    return (
      <p className="mut">서버에 들어가면 서버별 프로필을 정할 수 있어요.</p>
    );
  const { serverId } = list.find((s) => s.serverId === chosen) ?? list[0];
  return (
    <div className="web-settings">
      <label className="fld">
        서버
        <select
          className="rev-input"
          value={serverId}
          onChange={(event) => choose(event.currentTarget.value)}
        >
          {list.map((server) => (
            <option key={server.serverId} value={server.serverId}>
              {server.name}
            </option>
          ))}
        </select>
      </label>
      {/* 앞 서버에서 입력한 내용이 다른 서버나 다른 계정에 저장되지 않게 새로 만든다. */}
      <ServerProfile
        key={JSON.stringify([member.userId, serverId])}
        member={member}
        serverId={serverId}
      />
    </div>
  );
}

function ServerProfile({
  member,
  serverId,
}: {
  member: Member;
  serverId: string;
}) {
  const client = useQueryClient();
  const queryKey = ["server-profile", member.userId, serverId];
  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => getServerProfile(serverId, signal),
    networkMode: "always",
    retry: false,
    gcTime: 0,
  });
  if (!data)
    return error ? (
      <p role="alert">
        {serverProfileError(error, "서버별 프로필을 불러오지 못했어요.")}{" "}
        <button
          type="button"
          className="btn"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          다시 시도
        </button>
      </p>
    ) : (
      <p role="status">서버별 프로필을 불러오는 중이에요.</p>
    );
  return (
    <ProfileForm
      fields={{
        nickname: {
          label: "서버 닉네임",
          limit: nicknameLimit,
          saved: data.nickname,
          placeholder: member.nickname,
        },
        bio: {
          label: "서버 소개",
          limit: bioLimit,
          saved: data.bio,
          multiline: true,
          placeholder: member.bio ?? undefined,
        },
      }}
      save={async (change) => {
        const saved = await saveServerProfile(serverId, member.userId, change);
        // 저장하기 전에 시작한 조회가 늦게 끝나 옛 값으로 되돌리지 않게 한다.
        await client.cancelQueries({ queryKey });
        client.setQueryData(queryKey, saved);
        void client.invalidateQueries({
          queryKey: ["server-members", serverId],
        });
        void client.invalidateQueries({
          queryKey: ["chat-members", member.userId, serverId],
        });
      }}
      message={serverProfileError}
      done="서버별 프로필을 저장했어요."
    >
      <p className="mut">
        비워 두면 기본 프로필이 보여요. 이미 들어간 음성 채널에서는 다음
        입장부터 바뀌어요.
      </p>
    </ProfileForm>
  );
}
