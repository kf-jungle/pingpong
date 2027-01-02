import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { useMember } from "../account/account";
import { Choice } from "../room/formFields";
import { RoomDialog } from "../room/RoomDialog";
import { NameDialog } from "./NameDialog";
import { createServer, serverPath, type ServerTemplate } from "./serverApi";
import "./servers.css";

const title = "새 서버 만들기";

/** 실제 구성은 백엔드의 ServerTemplate이 정한다. 여기는 고르기 전에 보여 주는 설명이다. */
const templates = [
  { value: "empty", text: "빈 서버", help: "채널 없이 시작해요." },
  {
    value: "friends",
    text: "친구랑 게임",
    help: "글 채널 하나와 음성 채널 하나로 시작해요.",
  },
  {
    value: "community",
    text: "커뮤니티",
    help: "공지와 함께 라운지와 파티에 채팅·음성 채널이 하나씩 생겨요.",
  },
] as const satisfies { value: ServerTemplate; text: string; help: string }[];

export function ServerCreateScreen() {
  const member = useMember();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [template, setTemplate] = useState<ServerTemplate>("friends");
  async function create(name: string) {
    const { serverId } = await createServer({ name, template });
    void client.invalidateQueries({ queryKey: ["notification-settings"] });
    await client.invalidateQueries({ queryKey: ["servers"] });
    // 휴대폰은 메뉴가 접혀 있어 새 서버의 채널이 보이지 않는다.
    return () =>
      void navigate(serverPath(serverId), { state: { openMenu: true } });
  }
  useEffect(() => {
    document.title = title + " · PingPong";
  }, []);
  const close = () => void navigate("/screens/home");
  if (!member)
    return (
      <RoomDialog title={title} close={close}>
        <p>로그인하면 서버를 만들 수 있어요.</p>
        <Link className="cr-primary server-login" to="/screens/login">
          로그인하기
        </Link>
      </RoomDialog>
    );
  return (
    <NameDialog
      title={title}
      label="서버 이름"
      placeholder="예) 새벽 스쿼드"
      submitText="만들기"
      close={close}
      submit={create}
      after={
        <div className="room-wide server-choice">
          <span>처음 채널</span>
          <Choice
            label="처음 채널"
            name="template"
            options={templates}
            value={template}
            soft
            onChange={setTemplate}
          />
          <p role="status">
            {templates.find((item) => item.value === template)?.help}
          </p>
        </div>
      }
    />
  );
}
