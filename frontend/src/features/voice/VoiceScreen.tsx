import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { VoiceDeleteDialog } from "../media/VoiceDeleteDialog";
import { VoiceEnrollScreen } from "../onboarding/VoiceEnrollScreen";

export default function VoiceScreen({ deleting }: { deleting: boolean }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  useEffect(() => {
    document.title =
      (deleting ? "목소리 삭제 확인" : "목소리 등록") + " · PingPong";
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape")
        void navigate(deleting ? "/screens/voice-enroll" : "/screens/home", {
          replace: true,
        });
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [deleting, navigate]);
  return (
    <div id="big">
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
            onContinue={() => void navigate("/screens/home")}
            onDelete={() => void navigate("/screens/voice-delete")}
          />
        )}
        {state?.message && (
          <div role="status" className="app-notice">
            {state.message}
          </div>
        )}
      </div>
    </div>
  );
}
