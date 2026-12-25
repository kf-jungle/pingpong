import { postRef, startThread, changePost } from "../features/chat/posts";
import { useEffect } from "react";
import { copy } from "./actions";
import { useGo } from "./navigation";
import {
  move,
  inScope,
  notify,
  people,
  read,
  update,
  type ParticipantId,
} from "./store";

export type Menu = { x: number; y: number; el: HTMLElement };
export const menuTarget =
  "[data-dm-menu],[data-user],[data-person],[data-time],[data-post-key],[data-room-id],[data-channel],[data-listing],[data-ctl],[data-message],[data-term]";
export function ContextMenu({
  menu,
  close,
}: {
  menu: Menu;
  close: () => void;
}) {
  const { el, x, y } = menu,
    d = el.dataset;
  const go = useGo();
  useEffect(() => {
    function onDown(e: PointerEvent) {
      if (!(e.target instanceof Element && e.target.closest(".context-menu")))
        close();
    }
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [close]);
  const member = d.user ?? d.person,
    room = Number(d.roomId ?? d.listing);
  const options: [string, () => void][] = [];
  if ("dmMenu" in d) {
    options.push(
      ["알림 설정", () => go("set-notify")],
      ["읽음으로 표시", () => notify("읽음으로 표시했어요.")],
      ["대화 목록으로", () => go("friends")],
    );
  } else if (member && Object.hasOwn(people, member)) {
    if (member === "me")
      options.push(
        ["상태 변경", () => go("status-menu")],
        ["프로필 수정", () => go("set-profile")],
      );
    else
      options.push(
        [
          "음량 · 음소거 · 통역",
          () => {
            update({ selected: member as ParticipantId });
            go("call-member");
          },
        ],
        [
          "프로필 보기",
          () => {
            update({ selected: member as ParticipantId });
            go("profile-card");
          },
        ],
        [
          "메시지 보내기",
          () => {
            update({ peer: member as ParticipantId });
            go("dm");
          },
        ],
        ["신고하기", () => go("report")],
      );
    if ("friend" in d)
      options.push([
        "차단",
        () => {
          update({ selected: member as ParticipantId });
          go("block-confirm");
        },
      ]);
  } else if (d.ctl)
    options.push(
      [
        "장치 및 세부 설정",
        () =>
          go(
            d.ctl === "translate"
              ? "set-translate"
              : d.ctl === "share"
                ? "share-pick"
                : "set-voice",
          ),
      ],
      ["단축키", () => go("set-keys")],
    );
  else if (d.channel)
    options.push(
      ["읽음 처리", () => notify("읽음으로 표시했어요.")],
      ["알림 설정", () => go("set-notify")],
      [
        "채널 편집",
        () => {
          update({ settingsChannel: d.channel });
          go("channel-settings");
        },
      ],
    );
  else if (room) {
    if (d.listing) options.push(["바로 합류", () => go(move(room))]);
    options.push(
      [
        "초대하기",
        () => {
          update({ preview: room });
          go("party-invite");
        },
      ],
      [
        "초대 링크 복사",
        () => copy(location.origin + "/screens/channel-voice?room=" + room),
      ],
    );
    if (d.listing && read().current === room)
      options.push([
        "모집 마감",
        () =>
          update((s) => ({
            rooms: s.rooms.map((r) =>
              r.id === room ? { ...r, listed: false } : r,
            ),
          })),
      ]);
    if (!d.listing)
      options.push(
        ...["방 설정", "권한"].map((label): [string, () => void] => [
          label,
          () => {
            update({
              settingsChannel:
                read().rooms.find((r) => r.id === room)?.name ?? "",
            });
            go("channel-settings");
          },
        ]),
      );
  } else if (d.term) {
    options.push(
      ["수정", () => el.querySelector("button")?.click()],
      [
        "삭제",
        () =>
          update((s) => ({
            terms: s.terms.filter(
              (t) =>
                t.scope === "server" || !inScope(t, s) || t.word !== d.term,
            ),
          })),
      ],
    );
  } else {
    options.push([
      "복사",
      () =>
        copy(
          el.querySelector(".rev-main,.txt,p")?.textContent ?? el.textContent,
        ),
    ]);
    if (d.time)
      options.push(
        ...((d.sender === "me"
          ? [
              ["전달된 뜻 보기", () => go("my-meaning")],
              ["뜻 바로잡기", () => go("call-fix")],
            ]
          : [
              [
                "오역 신고",
                () => {
                  update((s) => ({ requested: [...s.requested, d.time!] }));
                  notify("확인 요청을 보냈어요.");
                },
              ],
            ]) as [string, () => void][]),
      );
    else {
      const target = postRef(el);
      if (target) {
        const pinned = !!read().posts[target.id]?.pinned;
        options.push(
          [
            "답장",
            () => {
              startThread(target);
              go("thread");
            },
          ],
          [
            pinned ? "고정 해제" : "고정",
            () => changePost(target.id, { pinned: !pinned }),
          ],
        );
        if (d.sender === "me")
          options.push(
            ["수정", () => update({ editPost: { target, remove: false } })],
            ["삭제", () => update({ editPost: { target, remove: true } })],
          );
        else options.push(["신고하기", () => go("report")]);
      } else options.push(["신고하기", () => go("report")]);
    }
  }
  const bounds = el.closest(".sc")!.getBoundingClientRect();
  const ratio = el.closest<HTMLElement>(".sc")!.offsetWidth / bounds.width;
  return (
    <div
      role="menu"
      className="context-menu"
      style={{
        left: Math.max(6, Math.min(x, bounds.right - 210) * ratio),
        top: Math.max(
          6,
          Math.min(y, bounds.bottom - 55 * options.length - 12) * ratio,
        ),
      }}
    >
      {options.map(([label, run]) => (
        <button
          key={label}
          role="menuitem"
          onClick={() => {
            close();
            run();
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
