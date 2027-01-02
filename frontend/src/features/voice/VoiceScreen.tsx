import { useDisplay } from "../../shared/display/language";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSession } from "../room/session";
import { VoiceDeleteDialog } from "../media/VoiceDeleteDialog";
import { VoiceEnrollScreen } from "../onboarding/VoiceEnrollScreen";

export default function VoiceScreen({ deleting }: { deleting: boolean }) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const { state } = useLocation();
  const inRoom = useSession((s) => !!s.current);
  const destination = inRoom ? "/rooms/current" : "/screens/login";
  useEffect(() => {
    document.title =
      t(deleting ? "목소리 삭제 확인" : "목소리 등록") + " · PingPong";
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape")
        void navigate(deleting ? "/screens/voice-enroll" : destination, {
          replace: true,
        });
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [deleting, destination, navigate, t]);
  return (
    <div id="big" className="voice-page">
      <div
        className={deleting ? "sc t-b v2 sy-ui" : "sc t-b v2"}
        data-screen={deleting ? "set-myvoice" : "voice-enroll"}
      >
        {deleting ? (
          <VoiceDeleteDialog
            close={() =>
              void navigate("/screens/voice-enroll", { replace: true })
            }
            removed={(message) =>
              void navigate("/screens/voice-enroll", {
                replace: true,
                state: { message },
              })
            }
          />
        ) : (
          <VoiceEnrollScreen
            notice={state?.message}
            inRoom={inRoom}
            skipLabel="돌아가기"
            onContinue={() => void navigate(destination, { replace: true })}
            onDelete={() => void navigate("/screens/voice-delete")}
          />
        )}
      </div>
    </div>
  );
}
