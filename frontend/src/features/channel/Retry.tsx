export function Retry({ text, retry }: { text: string; retry: () => void }) {
  return (
    <p role="alert">
      {text}
      <button type="button" onClick={retry}>
        다시 시도
      </button>
    </p>
  );
}
