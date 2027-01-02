import { useState } from "react";
import { NameDialog } from "./NameDialog";
import { copyServer } from "./serverApi";
import { useNewServer } from "./useNewServer";

/** 카테고리와 채널이 똑같은 새 서버를 만든다. 소유자에게만 보여 준다. */
export function ServerCopy({ serverId }: { serverId: string }) {
  const [open, setOpen] = useState(false);
  const show = useNewServer();
  return (
    <section className="pp-stack server-options" aria-label="서버 복사">
      <div className="fld">
        서버 복사
        <p className="mut">
          카테고리와 채널이 똑같은 새 서버를 만들어요. 대화, 멤버, 초대 링크,
          역할은 복사하지 않아요.
        </p>
      </div>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        이 구성으로 새 서버 만들기
      </button>
      {open && (
        <NameDialog
          title="서버 복사"
          label="새 서버 이름"
          placeholder="예) 새벽 스쿼드 2"
          submitText="만들기"
          close={() => setOpen(false)}
          submit={async (name) => show(await copyServer(serverId, { name }))}
        />
      )}
    </section>
  );
}
