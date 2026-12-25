export function parseChecklist(markdown: string) {
  let section = "";
  return markdown.split("\n").flatMap((text) => {
    if (text.startsWith("## ")) section = text.slice(3).trim();
    const [check, id, ...cols] = text
      .split("|")
      .slice(1, -1)
      .map((v) => v.trim().replaceAll("\x60", ""));
    if (!/^[OX]$/.test(check) || !/^([WID]\d{2}|R\d{3})$/.test(id)) return [];
    const [priority, operation, screen, detail] = cols;
    const owner = id.startsWith("R")
      ? section
      : id.startsWith("W")
        ? operation
        : priority;
    const title = id.startsWith("R")
      ? [priority, operation, detail].join(" · ")
      : id.startsWith("W")
        ? [screen, detail, cols[4]].join(" · ")
        : [operation, screen].join(" · ");
    return [
      { id, owner, title, complete: check === "O", text: text + " " + owner },
    ];
  });
}
