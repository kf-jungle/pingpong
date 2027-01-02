import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { z } from "zod";
import { memberPathId } from "../moderation/memberApi";
import { historyPage, mergeMessages, sequence } from "./messageApi";
const focus = z.object({
  id: memberPathId,
  channel: memberPathId,
  seq: sequence.refine((v) => v !== "0"),
});
export function useSearchPosition({
  user,
  channel,
}: {
  user: string;
  channel: string;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const target = focus.safeParse(location.state?.messageFocus).data;
  const current = target?.channel === channel ? target : undefined;
  const context = useQuery({
    queryKey: [
      "message-focus",
      user,
      channel,
      current?.id,
      current?.seq,
      location.key,
    ],
    retry: false,
    gcTime: 0,
    enabled: !!current,
    queryFn: async ({ signal }) => {
      if (!current) throw new Error("NO_MESSAGE");
      const [older, later] = await Promise.all([
        historyPage(channel, { before: current.seq, limit: "15" }, signal),
        historyPage(
          channel,
          { after: String(BigInt(current.seq) - 1n), limit: "16" },
          signal,
        ),
      ]);
      if (later.items[0]?.id !== current.id) throw new Error("NO_MESSAGE");
      return mergeMessages(older.items, later.items);
    },
  });
  return {
    current,
    context,
    clear: () =>
      void navigate(location.pathname + location.search, {
        replace: true,
        state: { ...location.state, messageFocus: null },
      }),
  };
}
