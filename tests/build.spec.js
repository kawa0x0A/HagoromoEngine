// 書き出し：使わない機能を外したエンジンが、どの組み合わせでも正しいコードになるか
const { test, expect } = require("@playwright/test");
const fs = require("fs"), path = require("path");
const { ROOT } = require("./helpers");
// index.html を組み立て直すテストがあるので、このファイルのテストは順番に動かす
test.describe.configure({ mode: "serial" });

const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const textScript = id => html.match(new RegExp(`<script type="text/plain" id="${id}">([\\s\\S]*?)</script>`))[1];
const buildJs = fs.readFileSync(path.join(ROOT, "src/build.js"), "utf8");
const stripFeatures = new Function(buildJs.slice(buildJs.indexOf("function stripFeatures"), buildJs.indexOf("// ---- フォントの絞り込み")) + "; return stripFeatures;")();
const FEATURES = Object.keys(new Function(buildJs.match(/const FEATURES = (\{[\s\S]*?\n\});/)[1].replace(/^/, "return ") + ";")());

test("index.html は src/ から組み立てた最新のもの", () => {
  const { execFileSync } = require("child_process");
  const before = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  execFileSync("python3", [path.join(ROOT, "tools/assemble.py")]);
  expect(fs.readFileSync(path.join(ROOT, "index.html"), "utf8") === before, "python3 tools/assemble.py を実行してから commit してください").toBe(true);
});

// 機能が増えると全組み合わせは数が倍々になるので、全部入り・全部なし・2機能のあらゆる組み合わせ・決まった乱数で選んだ 1000 通りを確かめる
function combos(n) {
  const masks = new Set([0, (1 << n) - 1]);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    for (const base of [0, (1 << n) - 1]) { let m = base; m = a ? m | (1 << i) : m & ~(1 << i); m = b ? m | (1 << j) : m & ~(1 << j); masks.add(m); }
  }
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let k = 0; k < 1000; k++) masks.add(Math.floor(rnd() * (1 << n)));
  return [...masks];
}

test(`機能（${FEATURES.length}個）の組み合わせで、書き出すコードが文法として正しい`, () => {
  const engine = textScript("hagoromo-engine-src"), boot = textScript("hagoromo-boot");
  const css = textScript("hagoromo-stage-css-src") + textScript("hagoromo-player-css");
  const bad = [];
  for (const mask of combos(FEATURES.length)) {
    const on = new Set(FEATURES.filter((f, i) => mask >> i & 1));
    for (const [name, src] of [["engine", engine], ["boot", boot]]) {
      const out = stripFeatures(src, on);
      if (/\/\*#/.test(out)) bad.push(`${name}: 目印が残っている [${[...on]}]`);
      try { new Function(out); } catch (e) { bad.push(`${name}: ${e.message} [${[...on]}]`); }
    }
    if (/\/\*#/.test(stripFeatures(css, on))) bad.push(`css: 目印が残っている [${[...on]}]`);
    if (bad.length > 5) break;
  }
  expect(bad).toEqual([]);
});

// docs/reference.md に、すべての命令と config.md の見出し・設定の項目が載っているか（命令を足したら資料も直す）
test("リファレンスに、すべての命令と設定の項目が載っている", () => {
  const doc = fs.readFileSync(path.join(ROOT, "docs/reference.md"), "utf8").toLowerCase();
  const parse = fs.readFileSync(path.join(ROOT, "src/parse.js"), "utf8");
  const missing = [];
  for (const m of parse.matchAll(/defCmd\("(\w[\w-]*)", \[([^\]]*)\]\)/g)) {
    const names = [m[1], ...[...m[2].matchAll(/"([^"]+)"/g)].map(x => x[1])];
    for (const n of names) if (!doc.includes("@" + n.toLowerCase()) && !doc.includes("[" + n.toLowerCase())) missing.push("@" + n);
  }
  const keys = src => [...src.matchAll(/"([^"\x00-\x7f][^"]*)":/g)].map(x => x[1]);
  const block = name => parse.slice(parse.indexOf(`const ${name} = {`), parse.indexOf("};", parse.indexOf(`const ${name} = {`)));
  const has = t => doc.includes(t.toLowerCase());
  for (const k of keys(block("SETKEY"))) if (!has("`" + k + "`")) missing.push("# 設定 の " + k);
  for (const k of keys(block("SECTION"))) if (!has("# " + k)) missing.push("見出し # " + k);
  for (const k of keys(block("SCREEN_KIND"))) if (!has("`" + k + "`")) missing.push("画面の部品 " + k);
  expect(missing).toEqual([]);
});
