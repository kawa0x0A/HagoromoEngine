// 書き出し：使わない機能を外したエンジンが、どの組み合わせでも正しいコードになるか
const { test, expect } = require("@playwright/test");
const fs = require("fs"), path = require("path");
const { ROOT } = require("./helpers");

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

test(`機能（${FEATURES.length}個）の全組み合わせで、書き出すコードが文法として正しい`, () => {
  const engine = textScript("hagoromo-engine-src"), boot = textScript("hagoromo-boot");
  const css = textScript("hagoromo-stage-css-src") + textScript("hagoromo-player-css");
  const bad = [];
  for (let mask = 0; mask < 1 << FEATURES.length; mask++) {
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
