// Node-only checks for 1.10.1: words the source already writes in the target language stay as written.
// The functions are cut out of extension.js and run with no browser:
// 1) glossary: when only the side already in the target language appears in the source, no "→" rule turns it
//    back into the other side (a Korean name inside English text is not romanized); other directions unchanged
// 2) paragraph translation: Korean runs are sealed as ⟦N⟧ (Korean target only), explained at the end of the
//    system prompt, restored exactly, and a run the model wrote out instead of its placeholder is not "missing"
// 3) auto-collect: a pair whose "original" is Korean, or a made-up romanization of a name the material already
//    writes in Korean, is dropped
// All text is made up. Run: node tests/keep-target.test.js personal-extension/extension.js
const fs = require("fs");
const code = fs.readFileSync(process.argv[2], "utf8").replace(/\r\n/g, "\n");

const cut = (from, to) => {
  const a = code.indexOf(from);
  const b = code.indexOf(to, a + from.length);
  if (a < 0 || b < 0) throw new Error(`source markers not found: ${from} … ${to}`);
  return code.slice(a, b);
};

let failed = 0;
const check = (label, ok, extra = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok || !extra ? "" : ` — ${extra}`}`); if (!ok) failed++; };

// ---- 1. glossary direction ----
const gloss = new Function(`
${cut("const MARINARA_TRANSLATION_REFERENCE_RENDERERS = ", "\n});\n")}
});
${cut("  function parseGlossary(", "  /** The 기타 지침 note")}
  return glossarySection;`)();
const G = "Oh Siljang = 오 실장\nMira = 미라";
const toKo = gloss(G, "He sent the file to 오 실장, then Mira left.", "Korean");
check("Korean target: no rule turns 오 실장 into Oh Siljang", !toKo.includes('"오 실장" → "Oh Siljang"'), toKo);
check("Korean target: English name still maps to Korean", toKo.includes('"Mira" → "미라"'), toKo);
const toEn = gloss(G, "그는 오 실장에게 파일을 보냈다.", "English");
check("English target: Korean name maps to English", toEn.includes('"오 실장" → "Oh Siljang"'), toEn);
const enKept = gloss(G, "그는 Mira에게 말했다.", "English");
check("English target: an English name already in the source is not turned into Korean", !enKept.includes('"Mira" → "미라"'), enKept);
const both = gloss(G, "Oh Siljang, also written 오 실장.", "Korean");
check("both sides present: bidirectional as before", both.includes('"Oh Siljang" ↔ "오 실장"'), both);

// ---- 2. sealing Korean runs ----
const seal = new Function(`
${cut("  function langScript(", "  function scriptRatio(")}
${cut("  const SEAL_RE = ", "  function stripThinking(")}
${cut("  function sealKeepTarget(", "  async function translateBatch(")}
  return { sealKeepTarget, keepTargetNote, unsealKept };`)();
const ko = seal.sealKeepTarget("He sent it to 박 반장 at once, then wrote `4711`.", "Korean");
check("Korean target: Hangul run sealed after code", ko.text === "He sent it to ⟦2⟧ at once, then wrote ⟦1⟧." && ko.kept.join() === "2", JSON.stringify(ko));
check("note names the placeholder and its final consonant", seal.keepTargetNote([ko]).endsWith("segment 1 ⟦2⟧ = 박 반장 (받침 있음: 이/을/은/과/으로/이라는/이에요/이었)"), seal.keepTargetNote([ko]));
const back = seal.unsealKept("그는 곧장 ⟦2⟧에게 보내고 ⟦1⟧라고 적었다.", ko);
check("restored exactly", back.text === "그는 곧장 박 반장에게 보내고 `4711`라고 적었다." && back.missing === 0, JSON.stringify(back));
check("Korean written out instead of its placeholder is not missing", seal.unsealKept("그는 곧장 박 반장에게 보내고 ⟦1⟧라고 적었다.", ko).missing === 0);
check("Korean lost entirely is missing (retried)", seal.unsealKept("그는 곧장 그에게 보내고 ⟦1⟧라고 적었다.", ko).missing === 1);
// [1.10.2] particle right after a kept placeholder follows the kept word's final consonant (invented words only)
{
  const one = (word) => ({ seals: ["`x`", word], kept: [2] });
  const PAIRS = [["이", "가", " 왔다"], ["을", "를", " 봤다"], ["은", "는", " 웃었다"], ["과", "와", " 갔다"], ["으로", "로", " 갔다"], ["이라는", "라는", " 사람"], ["이라고", "라고", " 했다"], ["이랑", "랑", " 놀았다"], ["이나", "나", " 볼까"], ["이에요", "예요", "."], ["이었다", "였다", "."], ["이며", "며", " 말했다"], ["이든지", "든지", " 좋다"], ["이란", "란", " 말"]];
  let bad = [];
  for (const [word, kind] of [["박 반장", "c"], ["도", "v"], ["하늘", "l"]]) {
    for (const [b, v, rest] of PAIRS) {
      const right = kind === "v" || (kind === "l" && b === "으로") ? v : b;
      const wrong = right === b ? v : b;
      for (const got of [wrong, right]) {
        const out = seal.unsealKept(`그는 ⟦2⟧${got}${rest}`, one(word)).text;
        if (out !== `그는 ${word}${right}${rest}`) bad.push(`${word}+${got} → ${out}`);
      }
    }
  }
  check("particle table: final consonant yes / no / ㄹ × 14 particles", bad.length === 0, bad.slice(0, 4).join(" | "));
  const wrapped = [["*⟦2⟧*이라는", "*도*라는"], ["\"⟦2⟧\"이라고", "\"도\"라고"], ["(⟦2⟧)을", "(도)를"], ["「⟦2⟧」은", "「도」는"], ["<i>⟦2⟧</i>이", "<i>도</i>가"], ["<x1>⟦2⟧</x1>이라는", "<x1>도</x1>라는"]];
  check("particle after closing * / quotes / brackets / tags (emphasis kept)", wrapped.every(([got, want]) => seal.unsealKept(got, one("도")).text === want), wrapped.map(([got]) => seal.unsealKept(got, one("도")).text).join(" "));
  const literal = [["도", "옛말은 도이었는데", "옛말은 도였는데"], ["서나", "서나이라고 했다", "서나라고 했다"], ["하늘", "하늘라고 불렀고 하늘는", "하늘이라고 불렀고 하늘은"], ["도", "포도이라는 도시가", "포도이라는 도시가"]];
  check("kept word written out instead of its placeholder (not glued to other Hangul)", literal.every(([w, got, want]) => seal.unsealKept(got, one(w)).text === want), literal.map(([w, got]) => seal.unsealKept(got, one(w)).text).join(" | "));
  check("not touched: code placeholder, longer word, 야, spaced", seal.unsealKept("⟦1⟧이라고 ⟦2⟧가지고 ⟦2⟧야 ⟦2⟧ 이라는", one("도")).text === "`x`이라고 도가지고 도야 도 이라는");
}
// [1.10.3] emphasis the model dropped around a kept Korean word comes back (invented words only)
{
  const sk = (src) => ({ text: src, seals: ["`x`", "도", "박 반장"], kept: [2, 3] });
  const put = [
    ["옛말은 도였는데", "It was <x1>⟦2⟧</x1>, then", "옛말은 <x1>도</x1>였는데"],
    ["옛말은 ⟦2⟧였는데", "It was <x1>⟦2⟧</x1>", "옛말은 <x1>도</x1>였는데"],
    ["그는 *도*라고 했다", "He said <x1>*⟦2⟧*</x1>", "그는 <x1>*도*</x1>라고 했다"],
    ["옛말은 도였고 <x2>정말</x2> 그랬다", "It was <x1>⟦2⟧</x1>, <x2>really</x2>", "옛말은 <x1>도</x1>였고 <x2>정말</x2> 그랬다"],
    ["옛말은 ⟦2⟧이라는 말", "It was <x1>⟦2⟧</x1> word", "옛말은 <x1>도</x1>라는 말"],
  ];
  const badPut = put.filter(([got, src, want]) => seal.unsealKept(got, sk(src)).text !== want).map(([got, src]) => seal.unsealKept(got, sk(src)).text);
  check("dropped emphasis around a kept word is restored (particle fixed too)", badPut.length === 0, badPut.join(" | "));
  const keep = [
    ["옛말은 도였고 도는 남았다", "It was <x1>⟦2⟧</x1> and ⟦2⟧ stayed"],
    ["그는 멈추라고 외쳤다", "He shouted <x1>stop</x1>"],
    ["미라는 \"도\"라고 썼다", "Mira wrote <x1>\"⟦2⟧\"</x1>"],
    ["포도였는데", "It was <x1>⟦2⟧</x1>"],
    ["옛말은 <x1>도</x1>였는데", "It was <x1>⟦2⟧</x1>"],
  ];
  const badKeep = keep.filter(([got, src]) => seal.unsealKept(got, sk(src)).text !== got.replace("⟦2⟧", "도")).map(([got, src]) => seal.unsealKept(got, sk(src)).text);
  check("unsure cases stay as written (twice, English, quote-led, glued, already there)", badKeep.length === 0, badKeep.join(" | "));
}
// [1.10.4] when the source talks about a kept Korean word itself (*⟦1⟧* meant …), the note asks for 「⟦1⟧라는 말은」
//  (without it the model read the placeholder as the sentence subject: 「할머니도 그것을 해봤다는 뜻」 instead of 「할머니도라는 말은 …」)
{
  const n = seal.keepTargetNote([seal.sealKeepTarget("*할머니도* meant her grandmother had tried it too.", "Korean")]);
  check("note asks to name a mentioned kept word (⟦1⟧라는 말은 / ⟦1⟧이라는 말은)", n.includes("talking about the Korean word itself") && n.includes("⟦1⟧라는 말은") && n.includes("⟦1⟧이라는 말은") && n.split("talking about").length === 2, n.split("\n")[1]);
}
const en = seal.sealKeepTarget("박 반장이 `4711`을 보냈다.", "English");
check("English target: Hangul not sealed", en.text === "박 반장이 ⟦1⟧을 보냈다." && en.kept.length === 0 && seal.keepTargetNote([en]) === "", JSON.stringify(en));

// ---- 3. auto-collect ----
const collect = new Function(`
${cut("  function langScript(", "  function scriptRatio(")}
${cut("  function alreadyInTarget(", "  async function scanChat(")}
  return alreadyInTarget;`)();
const material = "[Mira] Tovin asked 오 실장 about the file, then left.\n[Mira] Manager Oh nodded. Later 서 반장 signed it.";
const cases = [
  [{ src: "Oh Silajang", dst: "오 실장" }, true, "made-up romanization of a Korean name in the material"],
  [{ src: "박 반장", dst: "Sergeant Park" }, true, "Korean original"],
  [{ src: "Tovin", dst: "토빈" }, false, "English name in the material"],
  [{ src: "Manager Oh", dst: "서 반장" }, false, "original present in the material too"],
  [{ src: "Mira", dst: "미라" }, false, "card name"],
];
for (const [entry, want, label] of cases) check(`auto-collect: ${label} → ${want ? "dropped" : "kept"}`, collect(entry, material, "Korean") === want);
check("auto-collect: English target keeps everything", cases.every(([entry]) => collect(entry, material, "English") === false));

console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
