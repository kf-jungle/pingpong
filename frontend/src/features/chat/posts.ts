import { read, update, type PostChange, type PostRef } from "../../app/store";
export const textRoom = (server: string, channel: string) =>
  "text/" + encodeURIComponent(server) + "/" + encodeURIComponent(channel);
export function postRef(el: HTMLElement): PostRef | null {
  const row = el.closest<HTMLElement>("[data-post-id]");
  if (!row) return null;
  const text =
    row.querySelector(".mb > p, .rev-main, p")?.textContent?.trim() ?? "";
  const author = row.querySelector(".who b, b")?.textContent?.trim() ?? "";
  return {
    author,
    text,
    id: row.dataset.postId!,
    room: row.dataset.conversation!,
  };
}
export function changePost(id: string, patch: PostChange) {
  update((s) => ({
    posts: { ...s.posts, [id]: { ...s.posts[id], ...patch } },
  }));
}
export function reactTo(id: string, symbol: string, initial = false) {
  const likes = read().posts[id]?.likes;
  changePost(id, {
    likes: { ...likes, [symbol]: !(likes?.[symbol] ?? initial) },
  });
}
export function startThread(ref: PostRef) {
  update({ thread: ref });
}
