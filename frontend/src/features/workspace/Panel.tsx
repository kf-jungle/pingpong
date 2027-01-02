import { useDisplay } from "../../shared/display/language";
import { useMember } from "../account/account";
import { DmGroupForm } from "../dm/DmGroupForm";
import { DmList } from "../dm/DmList";
import { BlockList } from "../friends/BlockList";
import { FriendPanel } from "../friends/FriendPanel";
import { Link } from "react-router";
import { MessageSquare, Search, Users } from "lucide-react";
import { serverPath } from "./serverRooms";
import { panels, type Page } from "./pages";
import { RoomHome } from "../room/RoomHome";
import { useSession } from "../room/session";
import { ServerInvites } from "../channel/ServerInvites";
import { ServerOptions } from "../channel/ServerOptions";
import { ServerSearch } from "../channel/ServerSearch";

export function Panel({
  id,
  serverId,
}: {
  id: keyof typeof panels;
  serverId?: string;
}) {
  const { t } = useDisplay();
  const current = useSession((s) => s.current);
  const member = useMember();
  if (id === "friends" || id === "friend-requests")
    return <FriendPanel requests={id === "friend-requests"} />;
  if (id === "blocked" || id === "dm" || id === "dm-group") {
    if (!member)
      return (
        <div className="pg-s web-content">
          <p>{t("로그인하면 사용할 수 있어요.")}</p>
          <div className="fb">
            <Link
              className="btn"
              to={current ? "/rooms/current" : "/screens/login"}
            >
              {current ? t("방으로 돌아가기") : t("로그인")}
            </Link>
          </div>
        </div>
      );
    // 계정이 바뀌면 이전 계정에서 입력하거나 고른 내용을 지운다.
    if (id === "blocked") return <BlockList key={member.userId} />;
    const View = id === "dm" ? DmList : DmGroupForm;
    return <View key={member.userId} userId={member.userId} />;
  }
  if (id === "report")
    return (
      <div className="pg-s web-content">
        <div className="web-empty">
          <p>
            {t(
              "메시지 옆의 더보기(···)에서 ‘신고’를 선택하거나 회원 옆의 깃발 버튼을 눌러 주세요.",
            )}
          </p>
          <p>
            {t(
              "서버 전환 메뉴에서 ‘서버 신고’를, 참여자 음량 메뉴에서 ‘음성 발언 신고’를 선택할 수 있어요.",
            )}
          </p>
          <Link
            className="btn"
            to={current ? "/rooms/current" : "/screens/home"}
          >
            {current ? t("방으로 돌아가기") : t("홈으로 돌아가기")}
          </Link>
        </div>
      </div>
    );
  const page: Page = panels[id];
  const Icon = page.chat ? MessageSquare : page.search ? Search : Users;
  if (id === "server-invites") return <ServerInvites />;
  if (id === "explore") return <ServerSearch />;
  return (
    <div className="pg-s web-content">
      {page.links && (
        <nav className="fb" aria-label={t("관련 화면")}>
          {page.links.map((key) => (
            <Link
              className="btn"
              key={key}
              to={serverId ? serverPath(key, serverId) : "/screens/" + key}
            >
              {t(panels[key as keyof typeof panels].title)}
            </Link>
          ))}
        </nav>
      )}
      {id === "server-options" && <ServerOptions />}
      {page.search && (
        <input
          type="search"
          aria-label={t(page.search)}
          className="rev-input"
          placeholder={t(page.search)}
          disabled
        />
      )}
      {(page.empty || page.chat) && !(current && page.room) && (
        <div className="web-empty">
          <Icon size={32} />
          {t(page.empty ?? "표시할 메시지가 없어요.")}
        </div>
      )}
      {page.room &&
        (current ? (
          <Link to="/rooms/current">{t("방으로 돌아가기")}</Link>
        ) : (
          <RoomHome />
        ))}
      {page.chat && (
        <input
          className="rev-input"
          disabled
          placeholder={t("메시지 입력")}
          aria-label={t("메시지 입력")}
        />
      )}
      {page.submit && (
        <fieldset disabled className="pp-stack">
          {id === "upload" && <input type="file" aria-label={t("파일 선택")} />}
          {page.fields?.map((label) => (
            <label className="fld" key={label}>
              {t(label)}
              <input
                className="rev-input"
                type={label === "예약 시간" ? "datetime-local" : "text"}
              />
            </label>
          ))}
          <button type="button" className="btn pri">
            {t(page.submit)}
          </button>
        </fieldset>
      )}
      {!page.room && id !== "server-options" && (
        <p className="mut">{t("이 기능은 준비 중이에요.")}</p>
      )}
    </div>
  );
}
