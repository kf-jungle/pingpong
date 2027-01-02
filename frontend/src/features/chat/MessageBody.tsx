import { Fragment, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { useDisplay } from "../../shared/display/language";
import { usePreferences } from "../settings/usePreferences";

function ChannelLink({ id }: { id: string }) {
  const { t } = useDisplay();
  const [params] = useSearchParams();
  const { query } = usePreferences();
  const target = query.data?.targets.find(
    (c) =>
      c.channelId === id &&
      (!params.has("server_id") || params.get("server_id") === c.serverId),
  );
  if (!target) return <span>#{t("채널")}</span>;
  return (
    <Link
      className="channel-ref"
      to={
        "/screens/channel-text?" +
        new URLSearchParams({ server_id: target.serverId, channel_id: id })
      }
    >
      #{target.channelName}
    </Link>
  );
}
function Spoiler({ children }: { children: ReactNode }) {
  const [open, set] = useState(false);
  const { t } = useDisplay();
  return open ? (
    <span>{children}</span>
  ) : (
    <button type="button" className="chat-spoiler" onClick={() => set(true)}>
      {t("스포일러")}
    </button>
  );
}
const token =
  /```[\s\S]*?```|`[^`\n]+`|\|\|[\s\S]+?\|\||\*\*[^\n]+?\*\*|__[^\n]+?__|~~[^\n]+?~~|\*[^*\n]+?\*|<[@#][^<>\s]+>|(?<![\w@])@everyone(?!\w)|^(?:#{1,3} |[-*] |> )[^\n]+/gm;
export function Body({
  text,
  names,
  user,
}: {
  text: string;
  names: Map<string, string>;
  user: string;
}) {
  const { t } = useDisplay();
  function render(value: string, depth = 0): ReactNode {
    if (depth > 6) return value;
    const result: ReactNode[] = [];
    let from = 0;
    for (const found of value.matchAll(token)) {
      const raw = found[0],
        start = found.index;
      result.push(value.slice(from, start));
      from = start + raw.length;
      const id = raw.slice(2, -1);
      const inner = () => render(raw.slice(2, -2), depth + 1);
      let node: ReactNode;
      if (raw.startsWith("```"))
        node = (
          <code className="chat-block">
            {raw.slice(3, -3).replace(/^\n/, "")}
          </code>
        );
      else if (raw.startsWith("`")) node = <code>{raw.slice(1, -1)}</code>;
      else if (raw.startsWith("||"))
        node = <Spoiler key={raw}>{inner()}</Spoiler>;
      else if (raw.startsWith("<#")) node = <ChannelLink id={id} />;
      else if (raw.startsWith("<@"))
        node = (
          <mark data-self={id === user || undefined}>
            @{names.get(id) ?? t(id.startsWith("&") ? "역할" : "멤버")}
          </mark>
        );
      else if (raw === "@everyone") node = <mark>{raw}</mark>;
      else if (raw.startsWith("**")) node = <b>{inner()}</b>;
      else if (raw.startsWith("__")) node = <u>{inner()}</u>;
      else if (raw.startsWith("~~")) node = <s>{inner()}</s>;
      else if (raw.startsWith("> "))
        node = (
          <span className="chat-cite">{render(raw.slice(2), depth + 1)}</span>
        );
      else if (raw.startsWith("#"))
        node = (
          <b className="chat-heading">
            {render(raw.replace(/^#+ /, ""), depth + 1)}
          </b>
        );
      else if (/^[-*] /.test(raw))
        node = <span>• {render(raw.slice(2), depth + 1)}</span>;
      else node = <i>{render(raw.slice(1, -1), depth + 1)}</i>;
      result.push(<Fragment key={start}>{node}</Fragment>);
    }
    result.push(value.slice(from));
    return result;
  }
  return <p>{render(text)}</p>;
}
