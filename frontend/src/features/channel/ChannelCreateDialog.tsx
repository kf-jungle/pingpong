import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Choice } from "../room/formFields";
import { NameDialog } from "./NameDialog";
import {
  createCategory,
  createChannel,
  type Category,
  type ChannelType,
} from "./serverApi";

const kinds = [
  { value: "text", text: "글" },
  { value: "voice", text: "음성" },
  { value: "announcement", text: "공지" },
  { value: "category", text: "카테고리" },
] as const satisfies { value: ChannelType | "category"; text: string }[];

export function ChannelCreateDialog({
  serverId,
  categories,
  initialCategory,
  close,
}: {
  serverId: string;
  categories: Category[];
  initialCategory: string | null;
  close: () => void;
}) {
  const client = useQueryClient();
  const [kind, setKind] = useState<ChannelType | "category">("text");
  const [categoryId, setCategoryId] = useState(initialCategory);
  async function add(name: string) {
    if (kind === "category") await createCategory(serverId, { name });
    else
      await createChannel(serverId, {
        name,
        type: kind,
        category_id: categoryId,
      });
    void client.invalidateQueries({ queryKey: ["notification-settings"] });
    await client.invalidateQueries({ queryKey: ["servers"] });
    return close;
  }
  const category = kind === "category";
  return (
    <NameDialog
      title="채널 추가"
      label={category ? "카테고리 이름" : "채널 이름"}
      placeholder={category ? "예) 배틀그라운드" : "예) 모집"}
      submitText="추가"
      close={close}
      submit={add}
      before={
        <div className="room-wide server-choice">
          <span>종류</span>
          <Choice
            label="종류"
            name="kind"
            options={kinds}
            value={kind}
            soft
            onChange={setKind}
          />
        </div>
      }
      after={
        !category &&
        categories.length > 0 && (
          <label className="room-wide">
            카테고리
            <select
              value={categoryId ?? ""}
              onChange={(event) => setCategoryId(event.target.value || null)}
            >
              <option value="">없음</option>
              {categories.map((item) => (
                <option key={item.categoryId} value={item.categoryId}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )
      }
    />
  );
}
