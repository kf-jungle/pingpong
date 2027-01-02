import { useDisplay } from "../../shared/display/language";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pause, Play, Search, Smile, X } from "lucide-react";
import { searchMedia, type Media } from "./chatMedia";
import type { ChatMessage } from "./messageApi";
import "./chatMedia.css";

export function MediaImage({
  file,
  controls = false,
}: {
  file: Media;
  controls?: boolean;
}) {
  const { t } = useDisplay();
  const [paused, setPaused] = useState(
    () =>
      file.gif &&
      !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const alt = t(file.label) + " " + (file.gif ? "GIF" : t("스티커"));
  if (failed)
    return (
      <span>
        {alt} · {t("이미지를 불러오지 못했어요.")}
      </span>
    );
  return (
    <span className="chat-media-image">
      <img
        src={file.src}
        alt={alt}
        loading="lazy"
        onError={() => setFailed(true)}
        style={{ visibility: paused ? "hidden" : "visible" }}
        onLoad={(e) => {
          if (file.gif)
            canvas.current
              ?.getContext("2d")
              ?.drawImage(e.currentTarget, 0, 0, 256, 256);
        }}
      />
      {file.gif && (
        <canvas
          width={256}
          height={256}
          ref={canvas}
          hidden={!paused}
          role="img"
          aria-label={alt}
        />
      )}
      {controls && file.gif && (
        <button
          type="button"
          aria-label={paused ? t("GIF 재생") : t("GIF 정지")}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play size={14} /> : <Pause size={14} />}
        </button>
      )}
    </span>
  );
}

export function LinkCard({
  card,
}: {
  card: NonNullable<ChatMessage["linkPreview"]>;
}) {
  return (
    <a
      className="chat-preview"
      href={card.url}
      rel="noopener noreferrer"
      target="_blank"
    >
      <span>{new URL(card.url).hostname}</span>
      <b>{card.title}</b>
      {card.description && <span>{card.description}</span>}
    </a>
  );
}

export function MediaPicker({
  select,
  input,
  opening,
}: {
  select: (media: Media) => void;
  input: RefObject<HTMLTextAreaElement | null>;
  opening: () => void;
}) {
  const { t } = useDisplay();
  const [open, setOpen] = useState(false);
  const [gif, setGif] = useState(true);
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const result = useQuery({
    queryKey: ["chat-media", gif, term],
    queryFn: ({ signal }) => searchMedia(gif, term, signal),
    enabled: open,
    retry: false,
    staleTime: 60000,
    gcTime: 60000,
  });
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setTerm(query.trim()), 180);
    return () => clearTimeout(timer);
  }, [query, open]);
  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    function outside(e: PointerEvent) {
      if (e.target instanceof Node && !container.current?.contains(e.target))
        setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  function close() {
    setOpen(false);
    input.current?.focus();
  }
  function clear() {
    setQuery("");
    setTerm("");
  }
  return (
    <div
      ref={container}
      className="chat-media-picker"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      <button
        type="button"
        className="chat-media-open"
        aria-label={t("GIF와 스티커")}
        aria-expanded={open}
        onClick={() => {
          if (open) close();
          else {
            opening();
            clear();
            setOpen(true);
          }
        }}
      >
        <Smile size={19} />
      </button>
      {open && (
        <section
          aria-label={t("GIF와 스티커 선택")}
          className="chat-media-panel"
        >
          <div className="chat-media-tabs">
            {[true, false].map((isGif) => (
              <button
                type="button"
                key={String(isGif)}
                aria-pressed={gif === isGif}
                onClick={() => {
                  setGif(isGif);
                  clear();
                  search.current?.focus();
                }}
              >
                {isGif ? "GIF" : t("스티커")}
              </button>
            ))}
            <button type="button" aria-label={t("선택창 닫기")} onClick={close}>
              <X size={17} />
            </button>
          </div>
          <label className="chat-media-search">
            <Search size={16} />
            <input
              ref={search}
              value={query}
              maxLength={50}
              placeholder={gif ? t("GIF 검색") : t("스티커 검색")}
              aria-label={gif ? t("GIF 검색") : t("스티커 검색")}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
          </label>
          {query.trim() !== term || result.isPending ? (
            <p role="status">{t("불러오는 중…")}</p>
          ) : result.isError ? (
            <div role="alert">
              {t("목록을 불러오지 못했어요.")}
              <button type="button" onClick={() => void result.refetch()}>
                {t("다시 시도")}
              </button>
            </div>
          ) : result.data.length === 0 ? (
            <p role="status">{t("검색 결과가 없어요.")}</p>
          ) : (
            <div className="chat-media-grid">
              {result.data.map((file) => (
                <button
                  type="button"
                  key={file.id}
                  aria-label={t(file.label) + " " + (gif ? "GIF" : t("스티커"))}
                  onClick={() => {
                    select(file);
                    close();
                  }}
                >
                  <MediaImage file={file} />
                  {t(file.label)}
                </button>
              ))}
            </div>
          )}
          <a href="/chat/credits.txt" target="_blank" rel="noopener noreferrer">
            {gif
              ? "Google Noto Emoji · CC BY 4.0"
              : "Microsoft Fluent Emoji · MIT"}
          </a>
        </section>
      )}
    </div>
  );
}
