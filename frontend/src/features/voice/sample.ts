// 녹음과 서명 주소는 저장하지 않는다. 저장소가 차단된 브라우저에서도 현재 화면에서 삭제할 수 있다.
const key = "pingpong.voiceUpload";
let temporary: string | null = null;
export function currentSample() {
  try {
    return sessionStorage.getItem(key) ?? temporary;
  } catch {
    return temporary;
  }
}
export function saveSample(id: string | null) {
  temporary = id;
  try {
    if (id) sessionStorage.setItem(key, id);
    else sessionStorage.removeItem(key);
    temporary = null;
  } catch {
    // 탭을 다시 열면 서버에서 임시 보관 기한에 맞춰 정리한다.
    temporary = id;
  }
}
