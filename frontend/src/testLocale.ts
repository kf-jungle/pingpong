// 기존 화면 테스트는 한국어 문구로 조작한다. 언어 전환 테스트는 각 기기 언어를 따로 지정한다.
if (typeof navigator !== "undefined") {
  Object.defineProperty(navigator, "language", {
    configurable: true,
    enumerable: true,
    get: () => "ko-KR",
  });
}
