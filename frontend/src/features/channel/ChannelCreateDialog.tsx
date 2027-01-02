import { useDisplay } from "../../shared/display/language";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Choice } from "../room/formFields";
import { DialogSelect } from "./DialogSelect";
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
  const { t } = useDisplay();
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
      title={t("채널 추가")}
      label={category ? t("카테고리 이름") : t("채널 이름")}
      placeholder={category ? t("예) 배틀그라운드") : t("예) 모집")}
      submitText="추가"
      close={close}
      submit={add}
      before={
        <div className="room-wide server-choice">
          <span>{t("종류")}</span>
          <Choice
            label={t("종류")}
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
          <DialogSelect
            label={t("카테고리")}
            value={categoryId ?? ""}
            onChange={(value) => setCategoryId(value || null)}
            options={[
              { value: "", text: t("없음") },
              ...categories.map((item) => ({
                value: item.categoryId,
                text: item.name,
              })),
            ]}
          />
        )
      }
    />
  );
}
