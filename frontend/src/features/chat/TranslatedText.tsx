import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { Languages, RotateCw } from "lucide-react";
import { useMember } from "../account/account";
import type { Lang } from "../room/roomSchemas";
import type { ChatMessage } from "./messageApi";
import { mayNeedTranslation } from "./translatable";
import {
  translateMessage,
  TranslationLimited,
  useTranslationLimit,
} from "./translationApi";
import "./translatedText.css";

// 빠르게 넘겨 보는 글까지 번역하지 않도록 잠깐 머문 글만 요청한다.
const LINGER_MS = 300;

type Props = {
  message: ChatMessage;
  /** 번역이 붙거나 사라져 이 글의 높이가 이만큼 늘었다. */
  onResize: (text: HTMLElement, grown: number) => void;
  children: (text: string) => ReactNode;
};

/** 다른 사람이 내 언어가 아닌 말로 쓴 글을 그 자리에서 번역해 보인다. */
export function TranslatedText(props: Props) {
  const member = useMember();
  const lang = member?.speakLang;
  const { message, children } = props;
  if (!lang || !mayNeedTranslation(message.text, lang))
    return children(message.text);
  return <Translated {...props} user={member.userId} lang={lang} />;
}

function Translated({
  message,
  onResize,
  children,
  user,
  lang,
}: Props & { user: string; lang: Lang }) {
  const box = useRef<HTMLDivElement>(null);
  const height = useRef<number>(undefined);
  // 지나간 글을 고치거나 내 언어를 바꿨다면 다시 보일 때 번역한다.
  const seen = useSeen(box, JSON.stringify([message.editedAt, lang]));
  const reached = useTranslationLimit(user);
  const [original, setOriginal] = useState(false);
  const { data, error, isFetching, refetch } = useQuery({
    // 글을 고치면 다른 번역이다. 늦게 온 옛 글의 번역은 옛 키에 담겨 화면에 나오지 않는다.
    queryKey: [
      "message-translation",
      user,
      message.channelId,
      message.id,
      message.editedAt ?? null,
      lang,
    ],
    queryFn: () => translateMessage(user, message.channelId, message.id, lang),
    enabled: seen,
    retry: false,
    // 실패한 글은 누르거나 대화를 다시 열 때만 다시 요청한다. 창을 오갈 때마다 횟수를 쓰지 않는다.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  const failed = !!error && !isFetching;
  // 횟수가 새로 생기는 자정까지는 눌러도 소용없어 버튼을 두지 않는다.
  const limited = reached && error instanceof TranslationLimited;
  useLayoutEffect(() => {
    const before = height.current ?? box.current!.offsetHeight;
    height.current = box.current!.offsetHeight;
    onResize(box.current!, height.current - before);
  }, [onResize, message.text, data, failed, limited, original]);
  const translated = typeof data === "string";
  return (
    <div ref={box}>
      {children(translated && !original ? data : message.text)}
      {translated ? (
        <button
          type="button"
          className="chat-translation"
          onClick={() => setOriginal(!original)}
        >
          <Languages size={13} aria-hidden="true" />
          {original ? "번역 보기" : "원문 보기"}
        </button>
      ) : limited ? null : failed ? (
        <button
          type="button"
          className="chat-translation"
          title="번역하지 못했어요"
          onClick={() => void refetch()}
        >
          <RotateCw size={13} aria-hidden="true" />
          다시 번역
        </button>
      ) : (
        data === undefined && (
          // 번역이 붙을 자리를 미리 잡아 읽던 글이 덜 밀리게 한다.
          <span className="chat-translation" aria-hidden="true">
            번역 중…
          </span>
        )
      )}
    </div>
  );
}

/** 오늘 횟수를 다 썼을 때 대화 아래에 한 번만 보인다. 이미 만든 번역은 계속 보인다. */
export function TranslationLimit({ user }: { user: string }) {
  const reached = useTranslationLimit(user);
  return (
    <p role="status" className="chat-translation-limit" hidden={!reached}>
      {reached && "오늘 번역을 다 썼어요. 새 글은 원문으로 보여요."}
    </p>
  );
}

/** 이 내용으로 화면에 잠깐 머문 뒤부터 참이다. */
function useSeen(box: RefObject<HTMLElement | null>, content: string) {
  const [shown, setShown] = useState<string>();
  const seen = shown === content || typeof IntersectionObserver === "undefined";
  useEffect(() => {
    if (seen || !box.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver((entries) => {
      clearTimeout(timer);
      if (entries.at(-1)?.isIntersecting)
        timer = setTimeout(() => setShown(content), LINGER_MS);
    });
    observer.observe(box.current);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [seen, box, content]);
  return seen;
}
