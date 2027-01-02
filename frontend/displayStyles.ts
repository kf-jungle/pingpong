/** 화면별 px 크기와 기존 고정 색상을 공통 표시 설정에 연결한다.
 * 여백, 아이콘, 오버레이, 이미지, 그림자와 흰색 버튼 글자는 바꾸지 않는다. */
const palette: Record<string, string> = {};
function colors(target: string, values: string) {
  for (const source of values.split(" ")) palette[source] = target;
}
colors("#1c1e23", "white #fff #ffffff #fdfdff #fafbfc #fbfbfd");
colors(
  "#25282f",
  "#f7f8fa #f1f2f6 #f4f5f8 #eff0f4 #f3f4f7 #f5f6f8 #f6f7f9 #f7f7fa #f5f5f7 #f8f9fb #f9fafb #f9f9fb #fafafa",
);
colors(
  "#383c46",
  "#d8dde5 #e3e5eb #e4e7ed #e4e6ec #e5e7ed #e9ebef #eceef3 #edeff3 #dadde3 #e1e4ea #e5e7eb #dfe2e9 #ddd #eee",
);
colors(
  "#332951",
  "#f2edff #f5f2fc #f0eaff #eee9ff #f3ecff #f2ecff #efe6ff #e7e5ef #e6d9ff #f0e6ff #f5f0ff #f6f2ff",
);
colors("#45272f", "#fff6f7 #fff0f1 #f7e1e2 #fff1f2 #fff5f5");
const ink: Record<string, string> = {};
for (const c of [
  "#111318",
  "#24262d",
  "#171f36",
  "#181924",
  "#1b1e26",
  "#111",
  "#222",
  "#333",
  "black",
  "#000",
])
  ink[c] = "#f0f1f5";
for (const c of [
  "#555c6c",
  "#606777",
  "#626775",
  "#6b7180",
  "#696e7a",
  "#667085",
  "#717784",
  "#666",
  "#555",
  "#6b7280",
  "#4b5261",
  "#4b5563",
])
  ink[c] = "#b6bbc8";
for (const c of [
  "#6200df",
  "#6600ff",
  "#6100ff",
  "#5800db",
  "#6200ee",
  "#5831ba",
  "#6932df",
  "#5735b6",
  "#4920ad",
  "#5700db",
])
  ink[c] = "#bfabff";
for (const c of ["#cd354c", "#b22235", "#c52842", "#c0272d", "#b8262b"])
  ink[c] = "#ff919e";

export const displayStyles = {
  postcssPlugin: "pingpong-display",
  Declaration(decl: {
    prop: string;
    value: string;
    source?: { input: { file?: string } };
  }) {
    const file = (decl.source?.input.file ?? "").replaceAll("\\", "/");
    if (!file.includes("/src/") || file.endsWith("appearance.css")) return;
    const { prop, value } = decl;
    if (/^(?:font|font-size|--fs(?:-\d+)?|--h1|--p)$/.test(prop)) {
      decl.value = value.replace(
        /\b(\d+(?:\.\d+)?)px\b/,
        (_, size) => Number(size) / 16 + "rem",
      );
      return;
    }
    if (
      file.endsWith("/theme.css") ||
      value.includes("light-dark(") ||
      value.includes("url(")
    )
      return;
    const map = /^(?:color|fill|stroke|--cr-muted|--cr-accent)$/.test(prop)
      ? ink
      : /^(?:background(?:-color)?|border(?:-\w+)*|--cr-soft|--cr-line)$/.test(
            prop,
          )
        ? palette
        : null;
    if (map)
      decl.value = value.replace(
        /#[0-9a-f]+\b|\b(?:white|black)\b/gi,
        (source) => {
          const alt = map[source.toLowerCase()];
          return alt ? "light-dark(" + source + ", " + alt + ")" : source;
        },
      );
  },
};
