import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import { RoomDialog } from "../room/RoomDialog";
import { accountNotice } from "./accountNotice";
import { PrivacyLink } from "./PrivacyNotice";

/** 동의 내용과 버전. 회원이 동의할 때 보는 글은 모두 이 모양이다. */
export function NoticeText({
  paragraphs,
  version = accountNotice.version,
}: {
  paragraphs: readonly string[];
  version?: string;
}) {
  const { t } = useDisplay();
  return (
    <div className="room-consent-notice">
      {paragraphs.map((text) => (
        <p key={text}>{t(text)}</p>
      ))}
      <PrivacyLink />
      <small>
        {t("동의문 버전")} {version}
      </small>
    </div>
  );
}

/** 방 입장 화면처럼 동의 내용을 별도 창으로 연다. 긴 문구가 폼 안에서 펼쳐지지 않는다. */
export function ConsentNotice({
  title,
  paragraphs,
  version,
}: {
  title: string;
  paragraphs: readonly string[];
  version?: string;
}) {
  const { t } = useDisplay();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        className="btn qui"
        aria-label={t("{0} 내용 보기", title)}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {t("내용 보기")}
      </button>
      {open && (
        <RoomDialog title={t(title)} close={close}>
          <NoticeText paragraphs={paragraphs} version={version} />
          <button type="button" className="cr-primary" onClick={close}>
            {t("확인")}
          </button>
        </RoomDialog>
      )}
    </>
  );
}
