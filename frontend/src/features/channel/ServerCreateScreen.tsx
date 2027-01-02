import { useDisplay } from "../../shared/display/language";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMember } from "../account/account";
import { Choice } from "../room/formFields";
import { RoomDialog } from "../room/RoomDialog";
import { NameDialog } from "./NameDialog";
import { createServer, type ServerTemplate } from "./serverApi";
import { useNewServer } from "./useNewServer";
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
  const { t } = useDisplay();
  const member = useMember();
  const navigate = useNavigate();
  const show = useNewServer();
  const [template, setTemplate] = useState<ServerTemplate>("friends");
  useEffect(() => {
    document.title = t(title) + " · PingPong";
  }, [t]);
  const close = () => void navigate("/screens/home");
  if (!member)
    return (
      <RoomDialog title={t(title)} close={close}>
        <p>{t("로그인하면 서버를 만들 수 있어요.")}</p>
        <Link className="cr-primary server-login" to="/screens/login">
          {t("로그인하기")}
        </Link>
      </RoomDialog>
    );
  return (
    <NameDialog
      title={t(title)}
      label={t("서버 이름")}
      placeholder={t("예) 새벽 스쿼드")}
      submitText="만들기"
      close={close}
      submit={async (name) => show(await createServer({ name, template }))}
      after={
        <div className="room-wide server-choice">
          <span>{t("처음 채널")}</span>
          <Choice
            label={t("처음 채널")}
            name="template"
            options={templates}
            value={template}
            soft
            onChange={setTemplate}
          />
          <p role="status">
            {t(templates.find((item) => item.value === template)?.help ?? "")}
          </p>
        </div>
      }
    />
  );
}
