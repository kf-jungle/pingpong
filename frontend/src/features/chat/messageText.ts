export function mentionBits(text: string, user: string, role = false) {
  const clean = text.replace(/```[\s\S]*?```|`[^`\n]+`/g, " ");
  return (
    (clean.includes("<@" + user + ">") ? 1 : 0) |
    (role ? 2 : 0) |
    (/(?<![\w@])@everyone(?!\w)/.test(clean) ? 4 : 0)
  );
}
export function maskSpoilers(text: string, label = "•••") {
  return text.replace(/\|\|[\s\S]*?(?:\|\||$)/g, label);
}
