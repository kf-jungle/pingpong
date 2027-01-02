import { X } from "lucide-react";
import { ChannelLayout } from "../../shared/layouts";
import { ReportForm } from "./ReportDialog";

export function ReportScreen() {
  return (
    <>
      <ChannelLayout />
      <div className="scrim dv-mid">
        <section
          className="dlg t-r w6 cr-ui"
          role="dialog"
          aria-label="신고하기"
        >
          <header className="dlg-h">
            <h2>신고하기</h2>
            <button
              type="button"
              aria-label="닫기"
              data-return=""
              data-go="channel-text"
            >
              <X aria-hidden="true" size={20} />
            </button>
          </header>
          <div className="dlg-b">
            <ReportForm
              target={{
                kind: "MESSAGE",
                label: "예시 작성자",
                preview: "신고할 메시지 예시입니다.",
                id: "",
                channelId: "",
                authorId: "",
                direct: false,
              }}
            />
          </div>
        </section>
      </div>
    </>
  );
}
