import { z } from "zod";
import { createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { noteLoginRequired } from "../account/account";

const icons: Record<string, string> = {
  gif_clap: "clap.gif",
  gif_laugh: "laugh.gif",
  gif_party: "party.gif",
  gif_fire: "fire.gif",
  gif_cry: "cry.gif",
  gif_shock: "shock.gif",
  sticker_cat: "cat.png",
  sticker_ghost: "ghost.png",
  sticker_trophy: "trophy.png",
  sticker_dog: "dog.png",
  sticker_party: "party.png",
  sticker_pad: "pad.png",
  gif_bounce: "bounce.gif",
  sticker_nice: "nice.svg",
};

// 일반 첨부나 검사되지 않은 파일에 대해서는 미리보기 주소를 만들지 않는다.
export const mediaFile = z
  .object({
    file_id: z.string().refine((id) => Object.hasOwn(icons, id)),
    file_name: z.string().min(1).max(100),
    status: z.literal("ready"),
  })
  .transform((f) => ({
    id: f.file_id,
    label: f.file_name.replace(/\.(gif|png|svg)$/, ""),
    src: "/chat/" + icons[f.file_id],
    gif: f.file_id.startsWith("gif_"),
  }));
export type Media = z.infer<typeof mediaFile>;
export const linkPreview = z.object({
  url: z
    .string()
    .regex(
      /^https:\/\/(?:store\.steampowered\.com\/app\/[1-9]\d{0,9}\/|www\.youtube\.com\/watch\?v=[\w-]{11})$/,
    ),
  title: z.string().trim().min(1).max(240),
  description: z.string().max(360),
});

const api = createApi((path, init) =>
  sessionFetch(path, { ...init, cache: "no-store" }),
);
export function searchMedia(gif: boolean, q: string, signal: AbortSignal) {
  return api(
    gif ? "R095" : "R096",
    z
      .array(mediaFile)
      .refine((files) => files.every((file) => file.gif === gif)),
    { query: { q }, signal },
  ).catch((error: unknown) => {
    noteLoginRequired(error);
    throw error;
  });
}
