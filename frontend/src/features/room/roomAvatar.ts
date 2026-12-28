// 서버가 아바타를 제공하기 전까지 참여자 ID에 따라 같은 아이콘을 유지한다.
const faces = [
  "yu",
  "haru",
  "alex",
  "mia",
  "ken",
  "seo",
  "min",
  "zoe",
] as const;
export function roomAvatarId(hostId: string, id: string) {
  return id === hostId
    ? "me"
    : faces[
        Array.from(id).reduce((sum, char) => sum + char.charCodeAt(0), 0) %
          faces.length
      ];
}
