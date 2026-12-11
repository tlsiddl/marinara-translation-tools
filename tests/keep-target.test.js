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
check("note names the placeholder", seal.keepTargetNote([ko]).endsWith("segment 1 ⟦2⟧ = 박 반장"), seal.keepTargetNote([ko]));
const back = seal.unsealKept("그는 곧장 ⟦2⟧에게 보내고 ⟦1⟧라고 적었다.", ko);
check("restored exactly", back.text === "그는 곧장 박 반장에게 보내고 `4711`라고 적었다." && back.missing === 0, JSON.stringify(back));
check("Korean written out instead of its placeholder is not missing", seal.unsealKept("그는 곧장 박 반장에게 보내고 ⟦1⟧라고 적었다.", ko).missing === 0);
check("Korean lost entirely is missing (retried)", seal.unsealKept("그는 곧장 그에게 보내고 ⟦1⟧라고 적었다.", ko).missing === 1);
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
