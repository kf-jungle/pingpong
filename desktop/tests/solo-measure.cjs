// 회귀 시험과 추가 시험 모두 합성 발화다. 실제 참여자 검수와 장치 측정을 대체하지 않는다.
const alternate = process.argv.includes("--alternate");
const phrases = alternate
  ? require("./solo-alternate.cjs")
  : [
      ["Move to the left.", "往左走。", /왼/, /이동|움직|가세요/],
      ["Don't fire.", "别开枪。", /쏘|사격/, /마|말|중지/],
      ["Enemies on our right.", "右边有敌人。", /오른/, /적/],
      ["I need bandages.", "我需要绷带。", /붕대/, /필요/],
      ["Do not close the door.", "不要关门。", /문/, /닫/, /마|말/],
      ["Get out of the car.", "快下车。", /차/, /내리|내려|하차/],
      [
        "There's a man on the bridge.",
        "桥上有一个人。",
        /다리/,
        /사람|남자|남성|명/,
      ],
      ["Use a first aid kit.", "用急救包。", /구급|응급/, /쓰|사용/],
      ["The enemy is downstairs.", "敌人在楼下。", /적/, /아래|밑/],
      ["Don't move.", "别动。", /멈추|말|마/],
      ["I have a helmet.", "我有头盔。", /헬멧|투구/, /있/],
      [
        "There are two cars outside.",
        "外面有两辆车。",
        /밖|바깥|외부/,
        /차/,
        /2|두/,
      ],
      ["We need smoke grenades.", "我们需要烟雾弹。", /연막/, /필요/],
      ["They are behind the wall.", "他们在墙后面。", /벽|담/, /뒤/],
      ["Please cover us.", "请掩护我们。", /엄호|보호/],
      [
        "Stay near me.",
        "待在我旁边。",
        /근처|가까|곁|옆/,
        /계세요|있어|머물|있으|있자|서라/,
      ],
      ["Do you have a rifle?", "你有步枪吗？", /소총|라이플/, /있|가지/],
      ["Go inside the house.", "进房子里。", /집|건물/, /들어|안/],
      ["I'm out of bullets.", "我没有子弹了。", /탄약|총알|실탄/, /없|떨어/],
      ["Watch our backs.", "注意我们后面。", /뒤/, /조심|주의|봐/],
    ];

function fixtures(make) {
  return Object.fromEntries(
    ["en", "zh"].map((lang, i) => [
      lang,
      phrases.map((p) =>
        make(
          (alternate ? ["Daniel", "Meijia"] : ["Samantha", "Tingting"])[i],
          p[i],
          true,
        ),
      ),
    ]),
  );
}

async function measure(sets, { run, prepare, start, until, wait }) {
  for (const [lang, items] of Object.entries(sets)) {
    const win = await prepare();
    await run('document.querySelector("#source").value="' + lang + '"');
    await start(win);
    const rows = [];
    for (const [index, encoded] of items.entries()) {
      await run("window.trials = []; report.lastSkip=null; true");
      const end = await win.webContents.executeJavaScript(
        "speak(" + encoded + ")",
      );
      const deadline = Date.now() + 5500;
      while (
        Date.now() < deadline &&
        !(await run("trials.length || report.lastSkip"))
      )
        await wait(40);
      await until(() =>
        run("!speechSynthesis.speaking && !speechSynthesis.pending"),
      );
      await wait(180);
      const { data, skip, state } = await run(
        "({data:trials,skip:report.lastSkip,state:document.body.dataset.phase})",
      );
      if (state !== "live") throw new Error("시험 중 수신 중단");
      if (!data.length && !skip)
        throw new Error("측정 누락 · 다음 지시와 섞이지 않도록 종료");
      if (data.some((item) => item.started < end))
        throw new Error("발화가 끝나기 전의 응답 · 시간 정렬 확인 필요");
      const text = data.map((item) => item.text).join(" ");
      const row = {
        lang,
        id: index + 1,
        play_count: data.length,
        skip,
        latency_ms: data.length ? data[0].started - end : null,
        asr_ms: data[0]?.asr_ms,
        translation_ms: data[0]?.translation_ms,
        tts_ms: data.length ? data[0].started - data[0].caption_ms : null,
        keyword_match:
          data.length === 1 &&
          !skip &&
          phrases[index].slice(2).every((rule) => rule.test(text)),
      };
      console.log(JSON.stringify(row));
      rows.push(row);
    }
    const sorted = rows
      .map((r) => r.latency_ms)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    const percentile = (p) => sorted[Math.ceil(p * sorted.length) - 1];
    console.log(
      JSON.stringify({
        lang,
        count: rows.length,
        played: sorted.length,
        matches: rows.filter((r) => r.keyword_match).length,
        p50_ms: percentile(0.5),
        p95_ms: percentile(0.95),
      }),
    );
    await run('document.querySelector("#stop").click()');
    await until(() => run('document.body.dataset.phase==="idle"'));
  }
}

module.exports = { fixtures, measure };
