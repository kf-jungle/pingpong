import { useDisplay } from "../../shared/display/language";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Library, Pencil, Plus, Search } from "lucide-react";
import { aiLimitReached } from "../../shared/api/aiLimit";
import { ApiError } from "../../shared/api/client";
import { gameName } from "../room/roomApi";
import { langSchema, type Term } from "../room/roomSchemas";
import { useRoomSession } from "../room/roomSession";
import { GlossarySets } from "./GlossarySets";
import { headingHeight, IndexRail } from "./IndexRail";
import {
  isSameWord,
  lookup,
  matchOf,
  openingTarget,
  toRows,
  wordKey,
  writtenIn,
  type Draft,
  type Row,
} from "./termList";
import { TermForm } from "./TermForm";
import {
  defaultTermsKey,
  deleteErrorMessage,
  deleteRoomTerm,
  listDefaultTerms,
  listRoomTerms,
  previewErrorMessage,
  previewRoomTerm,
  roomGameChanged,
  roomTermsKey,
  saveErrorMessage,
  saveRoomTerm,
  type GlossaryTerm,
  type RoomTermInput,
  type RoomTermSession,
} from "./roomTerms";
import "./roomGlossary.css";

const NEW = "";
// 용어가 적으면 제목이 용어만큼 많아져서, 열 개부터 첫 글자로 나누고 옆줄을 붙인다.
const enoughToIndex = 10;
// roomGlossary.css에서 칸이 접히는 시간과 같다.
const foldingMs = 170;
const moves = () =>
  !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** 이 방에서 쓰는 용어를 찾아보고, 이 방에서만 쓸 번역으로 고친다. */
export function RoomGlossary({
  session,
  speakLang,
  game,
  map,
  host,
}: {
  session: RoomTermSession;
  speakLang: Term["sourceLang"];
  game: string;
  map: string | null;
  /** 방장만 저장한 용어집을 방에 불러온다. */
  host: boolean;
}) {
  const { t } = useDisplay();
  const client = useQueryClient();
  const queryKey = roomTermsKey(session.roomId);
  const terms = useQuery({
    queryKey,
    queryFn: ({ signal }) => listRoomTerms(session, signal),
    // 기본값이면 오프라인일 때 멈춘다. 저장에 실패한 뒤 다시 읽기를 기다리느라 입력이 계속 잠긴다.
    networkMode: "always",
    retry: false,
  });
  const defaults = useQuery({
    queryKey: defaultTermsKey(game, map),
    queryFn: ({ signal }) => listDefaultTerms(game, map, signal),
    // 기본 용어는 서버를 새로 배포할 때만 바뀐다.
    staleTime: Infinity,
    // 게임이나 맵이 바뀌어 다시 읽는 동안에도 목록을 남겨, 적던 칸과 키보드 위치가 사라지지 않게 한다.
    placeholderData: keepPreviousData,
    networkMode: "always",
    retry: false,
  });
  // 다른 사람이 용어를 바꾸거나 방 연결이 돌아오면 다시 읽는다. 창을 닫아 둔 동안의 변경은 열 때 읽는다.
  const { roomId } = session;
  useEffect(
    () =>
      useRoomSession.subscribe((now, before) => {
        if (now.glossaryChanges > before.glossaryChanges)
          void client.invalidateQueries({ queryKey: roomTermsKey(roomId) });
      }),
    [client, roomId],
  );

  const viewer = speakLang === "en" ? "en" : "ko";
  const participants = useRoomSession((s) => s.participants);
  const listenLang = useRoomSession((s) => s.mySettings?.listenLang);
  // 기본 용어에는 네 언어가 있지만, 일본어와 중국어는 쓰는 사람이 방에 있을 때만 고르게 한다. 남이 듣는 언어는 알 수 없다.
  const roomLangs = langSchema.options.filter(
    (lang) =>
      lang === "ko" ||
      lang === "en" ||
      lang === listenLang ||
      Object.values(participants).some((person) => person.speakLang === lang),
  );
  const people = Object.values(participants);
  const roomRows = useMemo(
    () => toRows(terms.data ?? [], viewer),
    [terms.data, viewer],
  );
  // 방에서 고친 용어는 방 묶음에만 보여 준다.
  const gameRows = useMemo(() => {
    const inRoom = new Set((terms.data ?? []).map(wordKey));
    return toRows(
      (defaults.data ?? []).filter((term) => !inRoom.has(wordKey(term))),
      viewer,
      // 기본 용어에는 네 언어가 모두 있다. 다 보여 주면 줄이 길어져 내가 쓰는 언어만 보여 준다.
      speakLang === "ko" ? "en" : speakLang,
    );
  }, [defaults.data, terms.data, viewer, speakLang]);

  // 게임이 바뀐 직후에는 앞 게임의 목록이 남아 있다. 두 목록을 모두 새로 읽어야 새 게임의 목록이다.
  const [listedGame, setListedGame] = useState(game);
  if (
    listedGame !== game &&
    !defaults.isPlaceholderData &&
    terms.isSuccess &&
    !terms.isFetching
  )
    setListedGame(game);

  const [showSets, setShowSets] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string>();
  const [draft, setDraft] = useState<Draft>();
  // 닫은 칸은 접히는 동안만 남겨 둔다.
  const [folding, setFolding] = useState<Draft>();
  const foldTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(foldTimer.current), []);
  const [tried, setTried] = useState(false);
  const openings = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  /** 마지막으로 적던 칸의 이름 */
  const lastField = useRef("");
  const searching = !!query.trim();

  const save = useMutation({
    // 기본값이면 오프라인일 때 실패하지 않고 멈춰서, 저장 중 표시가 끝나지 않는다.
    networkMode: "always",
    mutationFn: (term: RoomTermInput) => saveRoomTerm(session, term),
    onSuccess: async (saved) => {
      await client.invalidateQueries({ queryKey });
      // 찾던 말과 맞지 않는 용어면 찾기를 비워야 저장한 용어가 보인다.
      finish(wordKey(saved), matchOf(saved, query) ? query : "");
    },
    onError: async (error, term) => {
      // 응답만 받지 못하고 저장됐을 수도 있어, 어떤 실패든 목록을 다시 읽는다.
      const { data } = await terms.refetch();
      if (!(error instanceof ApiError) || error.code !== "TERM_CONFLICT")
        return;
      // 입력한 번역은 남기고, 비교할 기준만 지금 번역으로 바꾼다.
      const key = wordKey(term);
      const inRoom = lookup(data, key);
      const seen = inRoom ?? lookup(defaults.data, key);
      setDraft(
        (now) =>
          now && {
            ...now,
            seen,
            // 새 용어 칸에서는 용어를 바꿀 수 있어, 앞서 부딪힌 용어를 지우게 하지 않는다.
            termId: now.id === NEW ? undefined : inRoom?.termId,
            conflicted: true,
          },
      );
    },
  });

  const preview = useMutation({
    networkMode: "always",
    mutationFn: (asked: Draft) =>
      previewRoomTerm(session, {
        sourceText: asked.sourceText.trim(),
        sourceLang: asked.sourceLang,
        meaning: asked.meaning.trim(),
        targetLang: asked.targetLang,
      }),
    onSuccess: (made, asked) =>
      setDraft((now) =>
        // 기다리는 동안 칸을 닫거나 입력을 바꿨으면 사용자가 쓴 것을 남긴다.
        now?.opening !== asked.opening ||
        now.game !== asked.game ||
        now.sourceText !== asked.sourceText ||
        now.sourceLang !== asked.sourceLang ||
        now.targetLang !== asked.targetLang ||
        now.meaning !== asked.meaning ||
        now.translation !== asked.translation
          ? now
          : {
              ...now,
              translation: made.translations[asked.targetLang] ?? "",
              // 응답은 전 번역이 닉네임인지 알려 주지 않는다.
              seen: { ...made.old, aliasOf: nowOf(asked)?.aliasOf },
              fromAi: true,
            },
      ),
  });

  const remove = useMutation({
    networkMode: "always",
    mutationFn: (term: Term) => deleteRoomTerm(session, term.termId),
    onSuccess: async (_, term) => {
      await client.invalidateQueries({ queryKey });
      finish(wordKey(term), query);
    },
    // 실패해도 이미 지워졌을 수 있어 목록을 다시 읽는다.
    onError: () => client.invalidateQueries({ queryKey }),
  });
  const locked = save.isPending || remove.isPending;

  function resetResults() {
    setTried(false);
    save.reset();
    preview.reset();
    remove.reset();
  }

  const itemOf = (key: string) =>
    [...(list.current?.querySelectorAll<HTMLElement>("[data-key]") ?? [])].find(
      (item) => item.dataset.key === key,
    );
  /** 누른 버튼이 사라지면 키보드 위치가 창 밖으로 빠진다. 고치던 줄, 목록 맨 위의 추가 버튼, 찾기 칸 순서로 옮긴다. */
  function focusRow(key?: string) {
    const row = key ? itemOf(key) : undefined;
    // 접히는 칸에는 초점을 둘 수 없다.
    const button = row
      ? row.querySelector<HTMLElement>("button:not([inert] *)")
      : addButton.current;
    (button ?? searchInput.current)?.focus({ preventScroll: true });
  }

  /** 펼친 칸을 바꾼다. 저장하거나 지우는 동안에는 결과를 보여 줄 칸을 그대로 둔다. */
  function turn(next: Draft | undefined, pick?: string) {
    if (locked) return;
    resetResults();
    clearTimeout(foldTimer.current);
    const closed =
      draft && draft.id !== next?.id && moves() ? draft : undefined;
    if (closed)
      foldTimer.current = setTimeout(() => setFolding(undefined), foldingMs);
    // 초점을 옮기려면 바뀐 화면이 먼저 있어야 한다.
    flushSync(() => {
      setDraft(next);
      setPicked(pick);
      setFolding(closed);
    });
    if (!next) return;
    const inputs = [
      ...(itemOf(next.id)?.querySelectorAll<HTMLInputElement>(
        "input:not([type=radio])",
      ) ?? []),
    ];
    (inputs.find((input) => !input.value) ?? inputs[0])?.focus({
      preventScroll: true,
    });
  }

  /** 저장하거나 지운 뒤 칸을 닫고 그 용어를 보여 준다. */
  function finish(key: string, nextQuery: string) {
    flushSync(() => {
      setDraft(undefined);
      setPicked(key);
      setQuery(nextQuery);
    });
    const item = itemOf(key);
    if (item && list.current)
      list.current.scrollTop =
        item.offsetTop + item.offsetHeight <= list.current.clientHeight
          ? 0
          : item.offsetTop - headingHeight;
    focusRow(key);
  }

  function edit({ key, term }: Row) {
    const targetLang = openingTarget(term, listenLang);
    turn(
      {
        id: key,
        opening: ++openings.current,
        termId: lookup(terms.data, key)?.termId,
        game: listedGame,
        sourceText: term.sourceText,
        sourceLang: term.sourceLang,
        targetLang,
        translation: writtenIn(term, targetLang),
        meaning: term.meaning ?? "",
        openedMeaning: term.meaning ?? "",
        seen: term,
        // 닉네임이 같은 다른 사람일 수 있어 미리 골라 두지 않는다.
        ...(term.aliasOf && { alias: {} }),
      },
      key,
    );
  }

  /** 찾던 말로 추가할 때는 적은 글자를 보고 용어 언어를 고른다. */
  function add(sourceText = "") {
    const sourceLang = /[ㄱ-힣]/.test(sourceText)
      ? "ko"
      : /[a-z]/i.test(sourceText)
        ? "en"
        : viewer;
    turn({
      id: NEW,
      opening: ++openings.current,
      game: listedGame,
      sourceText,
      sourceLang,
      targetLang: openingTarget({ sourceLang, translations: {} }, listenLang),
      translation: "",
      meaning: "",
      openedMeaning: "",
    });
  }

  /** 처음 누르면 고르고, 고른 줄을 한 번 더 누르면 펼친다. 펼친 줄을 누르면 접는다. */
  function press(row: Row) {
    if (draft?.id !== row.key && picked === row.key) edit(row);
    else turn(undefined, row.key);
  }

  function search(text: string) {
    setQuery(text);
    setDraft(undefined);
    setFolding(undefined);
    setPicked(undefined);
    resetResults();
    if (list.current) list.current.scrollTop = 0;
  }

  // 직접 적은 용어가 이미 있으면 그 값을 보여 주고, 저장할 때 서버의 번역과 비교한다.
  const nowOf = (of: Draft): Draft["seen"] =>
    of.seen ??
    lookup(terms.data, wordKey(of)) ??
    lookup(defaults.data, wordKey(of));
  const isListed = (key: string) =>
    [...roomRows, ...gameRows].some((row) => row.key === key);
  // 적는 사이 방의 게임이 바뀌면 적던 내용은 남기고, 비교할 번역만 새 게임의 것으로 바꾼다.
  if (draft && draft.game !== listedGame)
    setDraft({
      ...draft,
      // AI 번역은 앞 게임의 말로 만든 것이라 더는 맞지 않는다.
      ...(draft.fromAi && { translation: "", fromAi: false }),
      game: listedGame,
      moved: true,
      // 지금 번역을 붙잡아 둬야, 저장하기 전에 다른 사람이 고친 것을 덮어쓰지 않는다.
      seen: nowOf({ ...draft, seen: undefined }) ?? {
        translations: {},
        meaning: null,
      },
      conflicted: false,
      termId: lookup(terms.data, draft.id)?.termId,
    });
  // 고치는 사이 다른 사람이 지운 용어는 목록에 없다. 적던 내용을 새 용어 칸으로 옮긴다.
  // 옮긴 뒤에는 용어도 바꿀 수 있으므로, 같은 용어가 다시 생겨도 그 줄로 돌아가지 않는다.
  else if (draft && draft.id !== NEW && !isListed(draft.id))
    setDraft({ ...draft, id: NEW, termId: undefined });
  const adding = draft?.id === NEW;
  // 다른 사람이 용어를 바꿔 칸이 다른 묶음으로 옮겨져도, 적던 칸에서 키보드로 이어 적게 한다.
  const place =
    draft && (adding ? "new" : lookup(terms.data, draft.id) ? "room" : "game");
  useEffect(() => {
    if (!place || document.activeElement !== document.body) return;
    const inputs = list.current?.querySelectorAll<HTMLInputElement>(
      "[data-open] input:not([type=radio])",
    );
    [...(inputs ?? [])]
      .find((input) => input.name === lastField.current)
      ?.focus({ preventScroll: true });
  }, [place]);

  // 펼치는 동안이나 오류가 나타날 때 칸이 아래로 잘리지 않게 목록을 함께 올린다.
  const openId = draft?.id;
  useEffect(() => {
    const scrolled = list.current;
    const item = scrolled?.querySelector<HTMLElement>("[data-open]");
    if (openId === undefined || !scrolled || !item || !window.ResizeObserver)
      return;
    const observer = new ResizeObserver(() => {
      const lowest =
        item.offsetTop + item.offsetHeight + 8 - scrolled.clientHeight;
      scrolled.scrollTop = Math.min(
        Math.max(scrolled.scrollTop, lowest),
        Math.max(item.offsetTop - headingHeight, 0),
      );
    });
    observer.observe(item);
    return () => observer.disconnect();
  }, [openId, place]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || locked || preview.isPending || !terms.data) return;
    resetResults();
    const { alias } = draft;
    if (
      !draft.sourceText.trim() ||
      !(alias ? alias.participantId : draft.translation.trim())
    ) {
      // 화면 낭독기가 이유까지 읽도록 오류를 먼저 그린 뒤 초점을 옮긴다.
      flushSync(() => setTried(true));
      event.currentTarget
        .querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
      return;
    }
    if (alias) {
      save.mutate({
        sourceText: draft.sourceText.trim(),
        sourceLang: draft.sourceLang,
        meaning: "",
        translations: {},
        oldTranslations: nowOf(draft)?.translations ?? {},
        game: draft.game,
        aliasParticipantId: alias.participantId,
      });
      return;
    }
    const meaning = draft.meaning.trim();
    // 바꾸지 않은 뜻은 보내지 않아 다른 사람이 쓴 뜻을 남긴다. 방에 없던 용어면 화면에 보인 뜻도 함께 등록한다.
    // AI 번역은 이 뜻으로 만들었으므로 뜻도 함께 저장한다.
    const sendMeaning =
      meaning !== draft.openedMeaning ||
      draft.fromAi ||
      (!!meaning && !lookup(terms.data, wordKey(draft)));
    save.mutate({
      sourceText: draft.sourceText.trim(),
      sourceLang: draft.sourceLang,
      meaning: sendMeaning ? meaning : undefined,
      translations: {
        [draft.targetLang]: draft.translation.trim(),
      },
      // 목록에 없으면 빈 값을 보낸다. 그사이 다른 사람이 같은 용어를 등록했다면 덮어쓰지 않고 거절된다.
      oldTranslations: nowOf(draft)?.translations ?? {},
      allGames: draft.allGames,
      game: draft.game,
    });
  }

  const formOf = (of: Draft, isFolding: boolean) => {
    const known: GlossaryTerm | undefined = lookup(defaults.data, wordKey(of));
    const isAdding = of.id === NEW;
    return (
      <TermForm
        // 접히는 칸과 펼치는 칸이 같은 자리에 와도 새로 펼친다.
        key={isFolding ? "folding" : "open"}
        draft={of}
        adding={isAdding}
        folding={isFolding}
        inRoom={terms.data?.find((term) => term.termId === of.termId)}
        byDefault={known}
        shown={nowOf(of)}
        game={game}
        allGames={
          of.allGames ?? lookup(terms.data, wordKey(of))?.allGames ?? false
        }
        roomLangs={roomLangs}
        people={people}
        tried={tried}
        busy={
          save.isPending
            ? "saving"
            : remove.isPending
              ? "removing"
              : preview.isPending
                ? "previewing"
                : undefined
        }
        loaded={!!terms.data}
        previewFailed={preview.isError && !aiLimitReached(preview.error)}
        error={
          save.isError
            ? saveErrorMessage(save.error)
            : remove.isError
              ? deleteErrorMessage(remove.error)
              : preview.isError
                ? previewErrorMessage(preview.error)
                : undefined
        }
        // 저장이 이 이유로 거절됐으면 오류가 같은 말을 한다.
        movedTo={of.moved && !roomGameChanged(save.error) ? of.game : undefined}
        onChange={(change) => setDraft({ ...of, ...change })}
        onChangeSource={(change) =>
          setDraft({
            ...of,
            ...(of.fromAi && { translation: "", fromAi: false }),
            ...change,
          })
        }
        onPreview={() => {
          resetResults();
          preview.mutate(of);
        }}
        onRemove={(term) => {
          resetResults();
          remove.mutate(term);
        }}
        onCancel={() => {
          turn(undefined, isAdding ? undefined : of.id);
          focusRow(isAdding ? undefined : of.id);
        }}
        onSubmit={submit}
      />
    );
  };
  const formIn = (id: string) => {
    if (draft?.id === id) return formOf(draft, false);
    return folding?.id === id ? formOf(folding, true) : undefined;
  };

  const heading = (title: string, letter?: string, action?: ReactNode) => (
    <li key={"heading " + title} className="term-letter" data-letter={letter}>
      {title}
      {action}
    </li>
  );
  const renderRow = (row: Row) => {
    const isOpen = draft?.id === row.key;
    const isPicked = isOpen || picked === row.key;
    // 펼친 칸에 번역과 뜻이 들어 있다. 앞에 보이는 말이 번역이면 원래 용어를 남겨 둔다.
    const showSide = !isOpen || row.side === row.term.sourceText;
    return (
      <li
        key={row.key}
        className={"term-row" + (isPicked ? " picked" : "")}
        data-key={row.key}
        data-letter={row.letter}
        data-open={isOpen || undefined}
      >
        <button
          type="button"
          className="term-pick"
          aria-pressed={isPicked}
          aria-expanded={isOpen}
          onClick={() => press(row)}
        >
          <b>{row.lead}</b>
          <span>{showSide && row.side}</span>
          {!isOpen && (row.term.aliasOf || row.term.meaning) && (
            <small>{row.term.aliasOf ? t("별명") : row.term.meaning}</small>
          )}
        </button>
        {!isOpen && (
          <button
            type="button"
            className="term-pen"
            aria-label={row.lead + " " + t("고치기")}
            onClick={() => edit(row)}
          >
            <Pencil size={15} aria-hidden="true" />
          </button>
        )}
        {formIn(row.key)}
      </li>
    );
  };
  const renderRows = (rows: Row[]) =>
    rows.length < enoughToIndex
      ? rows.map(renderRow)
      : rows.flatMap((row, index) =>
          row.letter === rows[index - 1]?.letter
            ? [renderRow(row)]
            : [heading(row.letter, row.letter), renderRow(row)],
        );
  const newForm = formIn(NEW);
  const newRow = newForm && (
    <li
      key="new"
      className={"term-row" + (adding ? " picked" : "")}
      data-key={adding ? NEW : undefined}
      data-open={adding || undefined}
    >
      {newForm}
    </li>
  );
  const addAction = (
    <button
      ref={addButton}
      type="button"
      className="term-add"
      aria-expanded={adding}
      onClick={() => {
        if (adding) return turn(undefined);
        // 찾던 말이 이미 있는 용어면 그 말을 채우지 않는다.
        const exists = [...roomRows, ...gameRows].some(({ term }) =>
          [term.sourceText, ...Object.values(term.translations)].some((word) =>
            isSameWord(query, word),
          ),
        );
        add(exists ? "" : query.trim());
      }}
    >
      <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
      {t("추가")}
    </button>
  );

  // 찾는 동안에는 방과 게임 대신 어디에서 맞았는지로 나눈다. 방 용어가 먼저 온다.
  const found = (["word", "meaning"] as const)
    .map((where) => ({
      title: where === "word" ? "단어" : "뜻",
      rows: searching
        ? [...roomRows, ...gameRows].filter(
            // 고치는 사이 용어가 바뀌어 더는 맞지 않아도, 적던 칸은 사라지지 않게 한다.
            ({ key, term }) =>
              (matchOf(term, query) ?? (key === draft?.id && "word")) === where,
          )
        : [],
    }))
    .filter(({ rows }) => rows.length);

  const railGroups = useMemo(() => {
    const letters = (rows: Row[]) => [
      ...new Set(rows.map(({ letter }) => letter)),
    ];
    return [
      { id: "room", name: "방", label: "이 방", letters: letters(roomRows) },
      { id: "game", name: "게임", label: "게임", letters: letters(gameRows) },
    ].filter(({ id, letters }) => id === "room" || letters.length);
  }, [roomRows, gameRows]);
  const status = save.isSuccess
    ? "저장했어요. 다음 말부터 이 번역을 써요."
    : remove.isSuccess
      ? "지웠어요. 다음 말부터 이 번역을 쓰지 않아요."
      : preview.isSuccess && draft?.fromAi
        ? "번역을 만들었어요. 확인하고 저장하면 다음 말부터 써요."
        : "";
  const loading = terms.isPending || defaults.isPending;
  if (showSets)
    return (
      <GlossarySets
        session={session}
        game={game}
        listedGame={listedGame}
        host={host}
        hasTerms={!!terms.data?.length}
        onBack={() => {
          flushSync(() => setShowSets(false));
          searchInput.current?.focus({ preventScroll: true });
        }}
      />
    );
  return (
    <div
      className={"room-terms" + (viewer === "en" ? " english" : "")}
      onFocus={({ target }) => {
        lastField.current = target.getAttribute("name") ?? "";
      }}
    >
      <label className="term-search">
        <Search size={17} aria-hidden="true" />
        <input
          ref={searchInput}
          type="text"
          aria-label={t("용어 찾기")}
          placeholder={t("용어나 번역으로 찾기")}
          maxLength={100}
          value={query}
          readOnly={locked}
          onChange={(event) => search(event.target.value)}
        />
      </label>
      <div className="term-body">
        <div className="term-list" ref={list}>
          {terms.isError && (
            <p role="alert" className="term-note">
              {t("방 용어를 불러오지 못했어요.")}
              <button type="button" onClick={() => void terms.refetch()}>
                {t("다시 불러오기")}
              </button>
            </p>
          )}
          {defaults.isError && (
            <p role="alert" className="term-note">
              {t("게임 기본 용어를 불러오지 못했어요.")}
              <button type="button" onClick={() => void defaults.refetch()}>
                {t("다시 불러오기")}
              </button>
            </p>
          )}
          {loading ? (
            <p className="term-note">{t("용어를 불러오고 있어요.")}</p>
          ) : searching ? (
            found.length || newRow ? (
              <ul className="term-found">
                {!found.length && newRow}
                {found.flatMap(({ title, rows }, index) => [
                  heading(title, undefined, index ? undefined : addAction),
                  index ? undefined : newRow,
                  ...rows.map(renderRow),
                ])}
              </ul>
            ) : (
              <div className="term-none">
                <p>{t("맞는 용어가 없어요")}</p>
                <button type="button" onClick={() => add(query.trim())}>
                  ‘{query.trim()}
                  {t("’ 추가하기")}
                </button>
              </div>
            )
          ) : (
            <>
              <section data-group="room">
                <div className="term-heading">
                  <h3>
                    {t("이 방")}{" "}
                    {terms.data && <span>{terms.data.length}</span>}
                  </h3>
                  <div className="term-actions">
                    <button
                      type="button"
                      className="term-add"
                      disabled={locked}
                      onClick={() => {
                        turn(undefined);
                        setShowSets(true);
                      }}
                    >
                      <Library size={14} strokeWidth={2.2} aria-hidden="true" />
                      {t("저장·불러오기")}
                    </button>
                    {addAction}
                  </div>
                </div>
                <ul>
                  {newRow}
                  {renderRows(roomRows)}
                </ul>
                {terms.data?.length === 0 && !adding && (
                  <p className="term-note">{t("아직 고친 용어가 없어요.")}</p>
                )}
              </section>
              {gameRows.length > 0 && (
                <section data-group="game">
                  <div className="term-heading">
                    <h3>
                      {defaults.isPlaceholderData ? (
                        t("용어를 불러오고 있어요")
                      ) : (
                        <>
                          {t(gameName(game))} <span>{gameRows.length}</span>
                        </>
                      )}
                    </h3>
                  </div>
                  <ul>{renderRows(gameRows)}</ul>
                </section>
              )}
            </>
          )}
        </div>
        {!loading &&
          !searching &&
          roomRows.length + gameRows.length >= enoughToIndex && (
            <IndexRail list={list} groups={railGroups} />
          )}
      </div>
      <p role="status" className="sr-only">
        {t(status)}
      </p>
    </div>
  );
}
