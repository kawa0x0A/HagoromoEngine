
// ---------- 書き出し：使う機能だけを入れたゲームを作る ----------
// エンジンのソースには /*#if 機能*/ … /*#else*/ … /*#end*/ の目印がある。
// 書き出し時にシナリオと config.md から使っている機能を調べ、使わない部分を取り除く。
const FEATURES = {
  flags: "変数・条件分岐",
  audio: "音（BGM・効果音）",
  effects: "画面効果（揺れ・フラッシュ・暗転）",
  placeholders: "仮画像",
  offline: "オフライン保存",
  report: "不具合報告",
  skin: "UIの見た目（画像・文字色・文字サイズ）",
  font: "フォント",
  comfort: "遊びやすさ（履歴・オート・既読スキップ・隠す）",
  layers: "レイヤー演出",
  screens: "画面定義（タイトル・マップなど）",
  timer: "タイマー",
  settings: "設定画面（音量・文字の速さ）",
  gallery: "CG ギャラリー",
  voice: "ボイス",
  parts: "立ち絵の重ね合わせ（体＋顔・服装）",
  video: "動画",
  nameinput: "名前入力",
  anime: "アニメ（# アニメ）",
  comments: "コメント欄",
};

// ---- 公開先：ファイル数・大きさの上限（2026年12月時点の案内。変わることがあるので、公開前に各サービスの案内も確かめる） ----
const MiB = 1048576;
const HOSTS = {
  itch: { name: "itch.io", maxFiles: 1000, maxFile: 200 * MiB, maxTotal: 500 * MiB,
    note: "HTML5 のゲームとして zip をそのまま上げます。全画面ボタンは、ページの設定の「Embed options」で「Fullscreen button」をオンにします" },
  cloudflare: { name: "Cloudflare Pages", maxFiles: 20000, maxFile: 25 * MiB, maxTotal: Infinity,
    note: "zip を展開したフォルダを上げます（ブラウザからのドラッグ＆ドロップは 1,000 ファイルまで。多いときは Wrangler を使います）。素材を長くキャッシュする設定ファイル _headers を入れます" },
};
// 書き出す素材（同じ中身は1つにまとまる）を公開先の上限と比べる
function hostCheck(host, u) {
  const H = HOSTS[host]; if (!H) return null;
  const files = new Map();
  for (const p of u.used.keys()) { const f = resolveFile(p); if (f) files.set(f, p); }
  const count = files.size + 1 + (host === "cloudflare" ? 1 : 0); // + index.html（と _headers）
  let total = 0; const big = [];
  for (const [f, p] of files) { total += f.size; if (f.size > H.maxFile) big.push({ path: p, size: f.size }); }
  const problems = [];
  if (count > H.maxFiles) problems.push(`ファイルが ${count.toLocaleString()}個あり、${H.name} の上限（${H.maxFiles.toLocaleString()}個）を超えます`);
  for (const b of big) problems.push(`「${b.path}」が ${mb(b.size)} あり、1ファイルの上限（${mb(H.maxFile)}）を超えます`);
  if (total > H.maxTotal) problems.push(`素材が合わせて ${mb(total)} あり、${H.name} の目安（${mb(H.maxTotal)}）を超えます`);
  return { host: H, count, total, problems };
}
// Cloudflare Pages：素材は中身から作った名前なので長くキャッシュし、index.html は毎回確かめる
const CF_HEADERS = `/assets/*
  Cache-Control: public, max-age=31536000, immutable
/
  Cache-Control: no-cache
/index.html
  Cache-Control: no-cache
`;

// ---- 書き出す素材の種類：立ち絵・背景・CG・BGM・効果音・動画・ボイスを、種類ごとに外せる（AI 不使用版・ボイスなし版など） ----
const OMIT_KINDS = [["chara", "立ち絵"], ["bg", "背景"], ["cg", "CG"], ["bgm", "BGM"], ["se", "効果音"], ["video", "動画"], ["voice", "ボイス"]];
const OMIT_NAME = Object.fromEntries(OMIT_KINDS);
function loadExportOmit() {
  try { const v = JSON.parse(store.get("hagoromo.exportOmit") || "null"); if (Array.isArray(v)) return new Set(v.filter(k => OMIT_NAME[k])); } catch (e) {}
  return new Set(store.get("hagoromo.exportVoice") === "off" ? ["voice"] : []); // 以前の「ボイスなし」の選択を引き継ぐ
}
let exportOmitSel = loadExportOmit();
// 素材のファイルがどの種類か（# キャラクター の画像は立ち絵、# CG は CG、# 背景 と @背景 に直接書いたファイルは背景）
function assetKinds(u) {
  const chara = new Set(), cg = new Set(), bg = new Set(), out = new Map();
  const add = (set, p) => { p = normPath(p); if (p) set.add(p); };
  for (const ch of Object.values(cfg.chars)) { Object.values(ch.faces || {}).forEach(p => add(chara, p)); Object.values(ch.bodies || {}).forEach(p => add(chara, p)); [ch.front, ch.restore].forEach(o => o && add(chara, o.path)); }
  Object.values(cfg.cg || {}).forEach(p => add(cg, p));
  Object.values(cfg.bg || {}).forEach(p => add(bg, p));
  prog.nodes.forEach(n => { if (n.type === "cmd" && n.name === "bg" && n.args[0] && !(cfg.cg && n.args[0] in cfg.cg)) add(bg, bgFileOf(cfg, n.args[0])); });
  for (const [p, k] of u.used) {
    const t = k === "voice" || k === "bgm" || k === "se" || k === "video" ? k : k === "img" ? (chara.has(p) ? "chara" : cg.has(p) ? "cg" : bg.has(p) ? "bg" : null) : null;
    if (t) out.set(p, t);
  }
  return out;
}
// 今の作品にある種類だけを選べるようにし、外す種類はその中から
function exportOmit() { const u = analyzeUsage(), have = new Set(assetKinds(u).values()); return new Set([...exportOmitSel].filter(k => have.has(k))); }
const omitLabel = omit => OMIT_KINDS.filter(([k]) => omit.has(k)).map(([, n]) => n).join("・") + "なし";
function updateExportOmit() {
  const box = $("#exportOmitBox"); if (!prog) return;
  const kinds = assetKinds(analyzeUsage()), count = {};
  for (const [p, t] of kinds) if (resolveFile(p)) count[t] = (count[t] || 0) + 1; // 読み込んだファイルだけを数える
  box.hidden = !Object.keys(count).length;
  const omit = new Set([...exportOmitSel].filter(k => count[k]));
  $("#exportOmitSum").textContent = (omit.size ? omitLabel(omit) : "すべて入れる") + (convSel.on ? "・軽く" : "");
  const cc = convCount(analyzeUsage());
  $("#convOn").checked = convSel.on; $("#convQ").value = convSel.q; $("#convShrink").checked = convSel.shrink;
  $("#convNote").textContent = cc.img + cc.snd ? `変換できる素材：PNG ${cc.img}件・WAV ${cc.snd}件。元の素材は変えず、zip に入れるものだけを変えます。` : "変換できる素材（PNG・WAV）はありません。";
  const html = OMIT_KINDS.filter(([k]) => count[k]).map(([k, n]) => `<label><input type="checkbox" data-k="${k}"${omit.has(k) ? "" : " checked"}> ${n}<span class="sub">${count[k]}件</span></label>`).join("");
  const list = $("#exportOmitList");
  if (list.dataset.html !== html) { list.dataset.html = html; list.innerHTML = html; }
}
$("#convBox").addEventListener("change", () => {
  convSel = { on: $("#convOn").checked, q: $("#convQ").value, shrink: $("#convShrink").checked }; saveConvSel(); updateExportOmit();
});
$("#exportOmitList").addEventListener("change", e => {
  const k = e.target.dataset.k; if (!k) return;
  if (e.target.checked) exportOmitSel.delete(k); else exportOmitSel.add(k);
  store.set("hagoromo.exportOmit", JSON.stringify([...exportOmitSel]));
  updateExportOmit();
  if (activeTab === "assets") renderBuildInfo();
  if ($("#liveBuild").checked) openLiveBuild(); // 「書き出しと同じ構成」のプレビューも合わせる
});
// ヘッダーが横にスクロールする狭い画面でも切れないように、開いたときに画面に対して置く
$("#exportOmitBox").addEventListener("toggle", e => {
  const d = e.currentTarget; if (!d.open) return;
  const r = d.querySelector("summary").getBoundingClientRect(), pop = d.querySelector(".omitpop");
  const w = pop.offsetWidth;
  pop.style.top = Math.round(r.bottom + 4) + "px"; pop.style.left = Math.round(Math.max(8, Math.min(r.right - w, innerWidth - w - 8))) + "px";
});
document.addEventListener("click", e => { const d = $("#exportOmitBox"); if (d.open && !d.contains(e.target)) d.open = false; });
// 外す種類のファイルを、書き出す素材から外す（ほかの種類でも使っているファイルは残る）
function exportUsage(omit) {
  const u = analyzeUsage();
  if (!omit.size) return { ...u, omit, cut: {}, omitPaths: [] };
  const kinds = assetKinds(u), cut = {}, omitPaths = [];
  const used = new Map([...u.used].filter(([p]) => { const t = kinds.get(p); if (t && omit.has(t)) { cut[t] = (cut[t] || 0) + 1; omitPaths.push(p); return false; } return true; }));
  return { ...u, used, missing: u.missing.filter(p => used.has(p)), omit, cut, omitPaths, voiceCut: cut.voice || 0 };
}
const convText = c => !c ? "" : (c.img + c.snd ? `。素材を軽くしました：${mb(c.before)} → ${mb(c.after)}（画像 ${c.img}件・音 ${c.snd}件）` : "。軽くできる素材はありませんでした")
  + (c.errors.length ? `。変換できずにそのまま入れた素材：${c.errors.slice(0, 3).join("、")}${c.errors.length > 3 ? " ほか" : ""}` : "");
const cutText = u => OMIT_KINDS.filter(([k]) => u.cut[k]).map(([k, n]) => `${n} ${u.cut[k]}件`).join("・");
// ボイスなし：ボイスの機能を外す
function applyExportMode(det, omit) {
  if (omit.has("voice") && det.on.has("voice")) { det.on.delete("voice"); det.why.voice = "ボイスを外して書き出す（書き出す素材の「ボイス」）"; det.voiceCut = true; }
  return det;
}

// どの機能を使っているかと、その理由（最初に見つかった場所）
function detectFeatures(prog, cfg, u) {
  const on = new Set(), why = {};
  const mark = (f, r) => { if (!on.has(f)) { on.add(f); why[f] = r; } };
  const hasText = t => { RE_INTERP.lastIndex = 0; return RE_INTERP.test(String(t)); };
  const seeCmd = (c, where) => {
    if (["set", "if", "elseif", "else", "endif"].includes(c.name)) mark("flags", `@${c.head}（${where}）`);
    if (["bgm", "stopbgm", "se", "stopse"].includes(c.name)) mark("audio", `@${c.head}（${where}）`);
    if (["shake", "flash", "fadeout", "fadein"].includes(c.name)) mark("effects", `@${c.head}（${where}）`);
    if (c.name === "timer" || c.name === "stoptimer") mark("timer", `@${c.head}（${where}）`);
    if (c.name === "end" && /^(タイトル|title)$/i.test(c.args[0] || "") && (c.args[1] || c.opts.time || c.opts.fade)) mark("effects", `@${c.head} タイトル の暗転（${where}）`);
    if (c.name === "commentbox" || c.name === "comment") mark("comments", `@${c.head}（${where}）`);
    if (c.name === "video") mark("video", `@${c.head}（${where}）`);
    if (c.name === "anime") { mark("anime", `@${c.head}（${where}）`); mark("layers", `@${c.head}（${where}。動きの仕組みを使う）`); }
    if (c.name === "nameinput") { mark("nameinput", `@${c.head}（${where}）`); mark("flags", `@${c.head}（${where}。入力した名前を変数に入れる）`); }
    if (c.name === "screen") {
      mark("screens", `@${c.head}（${where}）`);
      for (const a of screenAssets(cfg, c.args[0])) if (!resolveFile(a.path) && a.kind === "img") mark("placeholders", `画面「${c.args[0]}」の画像「${a.path}」がない`);
    }
    if (c.name === "layer" || c.name === "unlayer") {
      mark("layers", `@${c.head}（${where}）`);
      const im = c.args[1];
      const imf = im && (cfg.images[im] ?? cfg.cg[im] ?? (looksFile(im) ? im : null));
      if (c.name === "layer" && im && !(imf && resolveFile(imf))) mark("placeholders", `画像「${im}」がない（${where}）`);
    }
    if (c.name === "bg" && !isNoBg(cfg, c.args[0]) && !(bgFileOf(cfg, c.args[0]) && resolveFile(bgFileOf(cfg, c.args[0]))))
      mark("placeholders", `背景「${c.args[0] || ""}」の画像がない（${where}）`);
    if (c.name === "chara") {
      const ch = cfg.chars[c.args[0]], r = charaArgs(ch, c.args.slice(1));
      if (hasBody(ch)) mark("parts", `「${c.args[0]}」の体と顔（${where}）`);
      if (!ch || !resolveFile(charaFiles(ch, r.face, r.costume ?? c.costumeGuess)[0])) mark("placeholders", `立ち絵「${c.args[0] || ""}」の画像がない（${where}）`);
    }
    if (c.name === "scene") for (const it of cfg.scenes[c.args[0]] || []) {
      const cc = parseCommand(it.text, it.line);
      if (cc.name && cc.name !== "scene") seeCmd(cc, `config.md:${it.line}`);
    }
  };
  for (const n of prog.nodes) {
    const where = lineName(n.line);
    if (n.voice) mark("voice", `[v ${n.voice}]（${where}）`);
    if (n.type === "cmd") seeCmd(n, where);
    else if (n.type === "choice") n.options.forEach(o => { if (o.cond || hasText(o.text)) mark("flags", `条件か {変数} を含む選択肢（${lineName(o.line)}）`); });
    else if (n.type === "text") {
      if (n.speaker && hasText(n.speaker)) mark("flags", `{変数} を含む名前（${where}）`);
      if (n.speaker && cfg.chars[n.speaker] && cfg.chars[n.speaker].display && hasText(cfg.chars[n.speaker].display)) mark("flags", `{変数} を含む表示名（「${n.speaker}」、config.md:${cfg.chars[n.speaker].line}）`);
      n.segs.forEach(s => { if (s.t === "c") seeCmd(s.c, where); else if (hasText(s.s)) mark("flags", `{変数} を含む文章（${where}）`); });
      const ch = n.speaker && cfg.chars[n.speaker];
      if (hasBody(ch)) mark("parts", `「${n.speaker}」の体と顔（${where}）`);
      if (ch && !resolveFile(charaFiles(ch, n.face, n.costumeGuess)[0])) mark("placeholders", `「${n.speaker}」の立ち絵の画像がない（${where}）`);
    }
  }
  if (cfg.screens && cfg.screens["タイトル"]) mark("screens", `## タイトル の画面（config.md:${cfg.screens["タイトル"].line}）`);
  if (cfg.settings.settingsScreen) mark("settings", "config.md の「設定画面」（初期値: あり）");
  for (const [nm, sc] of Object.entries(cfg.screens || {})) for (const it of sc.items) {
    // 画面のその場の動作
    for (const a of it.inline || []) {
      const w = `画面「${nm}」の動作（config.md:${it.line}）`;
      if (a.type === "anime") { mark("anime", w); mark("layers", `${w}。動きの仕組みを使う`); }
      if (a.type === "set") mark("flags", w);
      if (a.type === "se") mark("audio", w);
    }
    if (it.kind === "when") mark("flags", `画面「${nm}」の「いつ」（config.md:${it.line}）`);
    if (it.kind === "recalls") { mark("gallery", `画面「${nm}」の回想の一覧（一覧の仕組みを使う）`); mark("flags", `画面「${nm}」の回想の一覧（通過の記録で解放する）`); }
    if (it.kind === "gallery") { mark("gallery", `画面「${nm}」のギャラリー`); if (on.has("screens")) mark("flags", `画面「${nm}」のギャラリー（見た CG の記録に使う）`); }
    if (it.kind === "slider" || (it.action && it.action.type === "settings")) mark("settings", `画面「${nm}」の${it.kind === "slider" ? "スライダー" : "設定ボタン"}`);
  }
  // フローチャートと回想は、ラベルの通過記録（変数の仕組み）を使う
  for (const [nm, sc] of Object.entries(cfg.screens || {})) for (const it of sc.items) {
    if (it.kind === "flow" || (it.action && it.action.type === "recall")) {
      if (on.has("screens")) mark("flags", `画面「${nm}」の${it.kind === "flow" ? "フローチャート" : "回想"}（通過の記録に使う）`);
    }
  }
  const ui = cfg.ui || {};
  const skinKey = UI_IMAGE_KEYS.find(k => ui[k] && resolveFile(ui[k].path));
  if (skinKey) mark("skin", `# UI の画像（config.md:${ui[skinKey].line}）`);
  else if (ui.color || (ui.size && ui.size !== 1)) mark("skin", "# UI の文字色・文字サイズ");
  if (ui.font && resolveFile(ui.font.path)) mark("font", `# UI のフォント（config.md:${ui.font.line}）`);
  if (cfg.settings.offline && u.used.size - u.missing.length > 0) mark("offline", "config.md の「オフライン保存」（初期値: あり）");
  if (cfg.settings.comfort) mark("comfort", "config.md の「遊びやすさ機能」（初期値: あり）");
  if (cfg.settings.report) mark("report", "config.md の「不具合報告」（初期値: あり）");
  return { on, why };
}

function stripFeatures(src, on) {
  const re = /\/\*#(if\s+([\w|]+)|else|end)\*\//g, stack = [];
  let out = "", last = 0, m;
  const active = () => stack.every(Boolean);
  while ((m = re.exec(src))) {
    if (active()) out += src.slice(last, m.index);
    if (m[1].startsWith("if")) stack.push(m[2].split("|").some(f => on.has(f)));
    else if (!stack.length) throw new Error(`目印「${m[0]}」に対応する #if がありません`);
    else if (m[1] === "else") stack[stack.length - 1] = !stack[stack.length - 1];
    else stack.pop();
    last = re.lastIndex;
  }
  if (stack.length) throw new Error("#if に対応する #end がありません");
  if (active()) out += src.slice(last);
  return out;
}

// ---- フォントの絞り込み：HarfBuzz（hb-subset.wasm、このページと一緒に置いてある）を使う ----
function collectChars(prog, cfg) {
  const set = new Set();
  const add = t => { for (const c of String(t ?? "")) set.add(c); };
  const lits = e => { if (!e) return; if (e.k === "lit" && typeof e.v === "string") add(e.v); lits(e.a); lits(e.b); };
  for (let c = 0x20; c < 0x7f; c++) set.add(String.fromCharCode(c));
  add("「」『』（）【】、。・…―ー〜！？：；　０１２３４５６７８９");
  for (const n of prog.nodes) {
    if (n.type === "text") { add(n.speaker); n.segs.forEach(s => { if (s.t === "s") add(s.s); else if (s.t === "r") { add(s.base); add(s.ruby); } }); }
    else if (n.type === "choice") n.options.forEach(o => add(o.text));
    else if (n.type === "cmd") lits(n.expr);
  }
  add(cfg.settings.title); Object.keys(cfg.chars).forEach(add);
  Object.values(cfg.screens || {}).forEach(sc => sc.items.forEach(it => { if (it.kind === "text" || it.kind === "button") add(it.text); }));
  UI_TEXT_KEYS.forEach(k => add(tr(cfg, k)));
  set.delete("\n");
  return [...set].join("");
}
let hbP = null;
async function subsetFont(buf, chars) {
  if (!hbP) hbP = fetch("hb-subset.wasm").then(r => { if (!r.ok) throw new Error("絞り込みの部品を読み込めませんでした"); return r.arrayBuffer(); })
    .then(b => WebAssembly.instantiate(b)).then(r => r.instance.exports).catch(e => { hbP = null; throw e; });
  const x = await hbP;
  const font = new Uint8Array(buf);
  const ptr = x.malloc(font.length);
  new Uint8Array(x.memory.buffer).set(font, ptr);
  const blob = x.hb_blob_create(ptr, font.length, 2, 0, 0), face = x.hb_face_create(blob, 0);
  x.hb_blob_destroy(blob);
  const input = x.hb_subset_input_create_or_fail(), set = x.hb_subset_input_unicode_set(input);
  for (const c of chars) x.hb_set_add(set, c.codePointAt(0));
  const sub = x.hb_subset_or_fail(face, input);
  x.hb_subset_input_destroy(input);
  const rb = x.hb_face_reference_blob(sub), off = x.hb_blob_get_data(rb, 0), len = x.hb_blob_get_length(rb);
  const out = len ? new Uint8Array(x.memory.buffer).slice(off, off + len) : null;
  x.hb_blob_destroy(rb); x.hb_face_destroy(sub); x.hb_face_destroy(face); x.free(ptr);
  if (!out) throw new Error("フォントを絞り込めませんでした（ファイルが壊れている可能性があります）");
  return out;
}

// コード圧縮（任意）。Terser はこのときだけ読み込む。書き出したゲームには入らない
let terserP = null;
function loadTerser() {
  if (window.Terser) return Promise.resolve(window.Terser);
  if (!terserP) terserP = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/terser@5.31.6/dist/bundle.min.js";
    s.onload = () => window.Terser ? res(window.Terser) : rej(new Error("コード圧縮の部品を読み込めませんでした"));
    s.onerror = () => { terserP = null; rej(new Error("コード圧縮の部品を読み込めませんでした")); };
    document.head.append(s);
  });
  return terserP;
}
async function minifyJs(code) {
  const T = await loadTerser();
  const r = await T.minify(code, { compress: true, mangle: true, toplevel: false, format: { comments: false } });
  return r.code;
}
const minifyCss = c => c.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{};,>])\s*/g, "$1").replace(/;}/g, "}").trim();
const byteLen = s => new TextEncoder().encode(s).length;
async function gzipLen(s) {
  if (typeof CompressionStream === "undefined") return null;
  const st = new Blob([s]).stream().pipeThrough(new CompressionStream("gzip"));
  return (await new Response(st).arrayBuffer()).byteLength;
}

// 書き出す index.html を作る。on: 入れる機能
async function buildPlayerHtml(d, on, { minify = false } = {}) {
  let css = stripFeatures($("#hagoromo-stage-css-src").textContent + $("#hagoromo-player-css").textContent, on);
  let engine = stripFeatures($("#hagoromo-engine-src").textContent, on);
  let boot = stripFeatures($("#hagoromo-boot").textContent, on);
  if (minify) { engine = await minifyJs(engine); boot = await minifyJs(boot); css = minifyCss(css); }
  const data = JSON.stringify({ ...d, features: [...on] }).replace(/</g, "\\u003c");
  const report = on.has("report"), settings = on.has("settings");
  const T = k => esc(tr(cfg, k));
  const html = `<!doctype html>
<html lang="${esc(cfg.settings.lang || "ja")}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(d.title)}</title>
<style>${css}</style></head><body>
<div id="game"><div class="stage" id="stage" tabindex="0" aria-label="${T("ゲーム画面。クリックかEnterで進みます")}"></div></div>
<div class="title" id="title"><h1 id="gameTitle"></h1><button class="main" id="startBtn" type="button">${T("はじめる")}</button><button id="offlineBtn" type="button" hidden></button><p class="note" id="offlineNote"></p>${settings ? `<button id="settingsBtn" type="button">${T("設定")}</button>` : ""}${report ? `<button class="link" id="reportBtn" type="button">${T("不具合報告用の記録")}</button>` : ""}</div>
<button class="gmenu-btn" id="gmenuBtn" type="button" aria-label="${T("メニュー")}" hidden>≡</button>
<div class="gmenu" id="gmenu" hidden><button id="gmTitle" type="button">${T("タイトルに戻る")}</button>${settings ? `<button id="gmSettings" type="button">${T("設定")}</button>` : ""}${report ? `<button id="gmReport" type="button">${T("不具合報告用の記録")}</button>` : ""}<button id="gmClose" type="button">${T("閉じる")}</button></div>
${report ? `<div class="sheet" id="sheet" hidden><div class="sheet-box"><h2>${T("不具合報告用の記録")}</h2><p>${T("下の内容をコピーして作者に送ってください。選んだ選択肢と、直前の動作の記録、ブラウザの種類が入っています。")}</p><textarea id="sheetText" readonly aria-label="記録"></textarea><div class="sheet-row"><button id="sheetCopy" type="button">${T("コピー")}</button><button id="sheetClose" type="button">${T("閉じる")}</button></div><p class="note" id="sheetNote"></p></div></div>` : ""}
<script>${engine}<\/script>
<script>window.HAGOROMO_DATA = ${data};<\/script>
<script>${boot}<\/script>
</body></html>`;
  return { html, code: byteLen(engine) + byteLen(boot) + byteLen(css) };
}

// 今のエディタの内容から、書き出すときと同じものを作る（素材は zip 用の名前にするかを選べる）
async function makeBuild({ hashNames, omit = exportOmit(), convert = null, onProgress = null }) {
  compile();
  const u = exportUsage(omit), noVoice = omit.has("voice");
  const det = applyExportMode(detectFeatures(prog, cfg, u), omit);
  const manifest = {}, files = new Map(), named = new Map();
  const hashName = async (blob, p) => {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
    const ext = (p.match(/\.[a-z0-9]+$/i) || [""])[0].toLowerCase();
    return [...h.slice(0, 8)].map(x => x.toString(16).padStart(2, "0")).join("") + ext;
  };
  // フォントは、このゲームで使う文字だけに絞ってから入れる（.ttf / .otf のとき）
  let fontInfo = null;
  const fontPath = det.on.has("font") ? normPath(cfg.ui.font.path) : null;
  if (fontPath && /\.(ttf|otf)$/i.test(fontPath)) {
    const f = resolveFile(fontPath), chars = collectChars(prog, cfg);
    try {
      const out = new Blob([await subsetFont(await f.arrayBuffer(), chars)], { type: f.type || "font/ttf" });
      const name = hashNames ? await hashName(out, fontPath) : fontPath;
      files.set(name, out); manifest[fontPath] = { f: name, s: out.size };
      fontInfo = { orig: f.size, size: out.size, chars: [...chars].length };
    } catch (e) { fontInfo = { error: e.message }; }
  }
  // 素材を軽くする（PNG → WebP / JPEG、WAV → MP3）。同じファイルは1回だけ変換する
  const kinds = convert ? assetKinds(u) : null, conv = convert ? { before: 0, after: 0, img: 0, snd: 0, errors: [] } : null, trim = {};
  const convDone = new Map(), todo = convert ? [...u.used.keys()].filter(p => { const f = resolveFile(p), k = u.used.get(p); return f && (k === "img" ? convImgOk(f, p) : (k === "bgm" || k === "se" || k === "voice") && convSndOk(f, p)); }) : [];
  let step = 0;
  for (const p of u.used.keys()) {
    if (p === fontPath && fontInfo && !fontInfo.error) continue;
    const f = resolveFile(p); if (!f) continue;
    const kind = u.used.get(p);
    let out = f, outPath = p;
    if (convert && todo.includes(p)) {
      if (!convDone.has(f)) {
        if (onProgress) onProgress(++step, todo.length, p);
        let r = null;
        try { r = await convertAsset(f, p, kind === "img" ? (kinds.get(p) || "img") : kind, convert); }
        catch (e) { conv.errors.push(`${p}（${(e && e.message) || e}）`); }
        convDone.set(f, r);
        if (r) { conv.before += f.size; conv.after += r.blob.size; if (r.trim) conv.snd++; else conv.img++; }
      } else step++;
      const r = convDone.get(f);
      if (r) { out = r.blob; outPath = p.replace(/\.[a-z0-9]+$/i, "") + r.ext; if (r.trim) trim[p] = r.trim; }
    }
    let name = named.get(out);
    if (!name) {
      // 素材のファイル名は中身から作った値にする（気軽に探されないように。差し替えると名前も変わる）
      name = hashNames ? await hashName(out, outPath) : outPath;
      named.set(out, name); files.set(name, out);
    }
    manifest[p] = kind === "voice" || kind === "video" ? { f: name, s: out.size, k: kind } : { f: name, s: out.size };
  }
  const title = cfg.settings.title || "novel";
  const data = { format: HAGOROMO_FORMAT, engine: HAGOROMO_VERSION, exportedAt: new Date().toISOString(),
    title, scenario: scnText(), config: edC.value, manifest };
  if (noVoice) data.noVoice = true;
  if (Object.keys(trim).length) data.trim = trim; // MP3 にした音の、頭の無音と元の長さ（継ぎ目なくループさせる）
  if (omit.size) { data.omit = [...omit]; data.omitPaths = u.omitPaths; }
  // 複数のファイルに分けた作品は、エディタに読み込み直せるようにファイルごとの中身も入れる（ゲームはつなげた scenario を使う）
  if (scnMulti()) data.files = scnOrdered().map(fi => ({ name: SCN.files[fi].name, text: SCN.files[fi].text }));
  const built = await buildPlayerHtml(data, det.on, { minify: cfg.settings.minify });
  return { ...built, data: { ...data, features: [...det.on] }, files, det, u, title, fontInfo, omit, conv };
}

async function exportGame() {
  if (typeof JSZip === "undefined") { notify("zip を作る部品を読み込めませんでした。ページを開き直してください。", "err"); return; }
  const btn = $("#exportBtn"), btnText = btn.textContent; btn.disabled = true;
  try {
    const b = await makeBuild({ hashNames: true, convert: convSel.on ? convSel : null,
      onProgress: (k, n) => { btn.textContent = `素材を変換中 ${k}/${n}`; } });
    const zip = new JSZip();
    for (const [name, f] of b.files) zip.file("assets/" + name, f, { compression: "STORE" });
    zip.file("index.html", b.html);
    if (cfg.settings.host === "cloudflare") zip.file("_headers", CF_HEADERS);
    const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
    const fname = (b.title.replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 60) || "novel") + (b.omit.size ? "_" + omitLabel(b.omit) : "") + ".zip";
    const dl = await getDownloads();
    if (dl) await dl.save({ filename: fname, data: blob });
    else {
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fname;
      document.body.append(a); a.click(); a.remove();
    }
    const feats = [...b.det.on].map(f => FEATURES[f]).join("・") || "基本機能のみ";
    const fi = b.fontInfo;
    const fontNote = !fi ? "" : fi.error ? `。フォントを絞り込めなかったため、そのまま入れました（${fi.error}）` : `。フォントは ${fi.chars}文字に絞って ${mb(fi.orig)} → ${mb(fi.size)}`;
    const hc = hostCheck(cfg.settings.host, b.u);
    if (hc && hc.problems.length) { notify(`書き出しましたが、${hc.host.name} にはこのままでは上げられません：${hc.problems.join("。")}`, "err"); return; }
    notify(`${b.omit.size ? `${omitLabel(b.omit)}版を書き出しました（${cutText(b.u)}を外しました）` : "書き出しました"}${hc ? `（公開先：${hc.host.name}・${hc.count.toLocaleString()}ファイル）` : ""}：${fname}（${mb(blob.size)}・素材 ${b.files.size}件・エンジン ${mb(b.code)}${b.data.features && cfg.settings.minify ? "（圧縮済み）" : ""}・機能: ${feats}）` +
      (b.u.missing.length ? `。未読み込みの素材 ${b.u.missing.length}件は仮の画像になります` : "") + fontNote + convText(b.conv));
  } catch (e) {
    if (e && e.code === "declined") notify("保存をキャンセルしました。");
    else notify(`書き出せませんでした（${(e && (e.code || e.message)) || "不明なエラー"}）`, "err");
  } finally { btn.disabled = false; btn.textContent = btnText; }
}
$("#exportBtn").addEventListener("click", exportGame);

// 素材タブの「書き出しの構成」
let buildInfoSeq = 0;
async function renderBuildInfo() {
  const box = $("#buildInfo"); if (!box) return;
  const seq = ++buildInfoSeq;
  try {
    const omit = exportOmit(), u = exportUsage(omit), det = applyExportMode(detectFeatures(prog, cfg, u), omit);
    const all = new Set(Object.keys(FEATURES));
    const [full, cut] = [stripFeatures($("#hagoromo-engine-src").textContent, all), stripFeatures($("#hagoromo-engine-src").textContent, det.on)];
    const rows = Object.entries(FEATURES).map(([k, name]) => `<tr class="${det.on.has(k) ? "" : "off"}"><td>${det.on.has(k) ? "入れる" : "外す"}</td><td>${esc(name)}</td><td class="sub2">${det.on.has(k) ? esc(det.why[k]) : "使っていません"}</td></tr>`).join("");
    box.innerHTML = `<div class="tw"><table class="ftable"><tr><th></th><th>機能</th><th>理由</th></tr>${rows}</table></div>
      ${(() => {
        const hc = hostCheck(cfg.settings.host, u);
        if (!hc) return `<p class="sub">公開先は決めていません。<code># 設定</code> に <code>- 公開先: itch</code> か <code>- 公開先: cloudflare</code> と書くと、その場所のファイル数・大きさの上限を確かめます。</p>`;
        return `<p class="${hc.problems.length ? "host-ng" : "sub"}">公開先：${hc.host.name}（${hc.count.toLocaleString()}ファイル・素材 ${mb(hc.total)}）。${hc.problems.length ? "上限を超えています：" + hc.problems.map(esc).join("。") : "上限の内に収まっています。"}${esc(hc.host.note)}。</p>`;
      })()}
      ${omit.size ? `<p class="sub">${omitLabel(omit)}版で書き出します（${cutText(u)}を外します${omit.has("voice") ? "。ボイスは再生の仕組みも外します" : ""}）。外した背景・CG は黒い画面になり、立ち絵は出さず、音と動画は鳴らしません。ヘッダーの「ゲームを書き出す」の左で元に戻せます。</p>` : ""}
      <p class="sub" id="buildSize">エンジン本体（スクリプト）: ${mb(byteLen(cut))}（全機能では ${mb(byteLen(full))}）${cfg.settings.minify ? "・書き出し時にさらに圧縮します" : ""}</p>`;
    const [gc, gf] = await Promise.all([gzipLen(cut), gzipLen(full)]);
    if (seq === buildInfoSeq && gc != null) $("#buildSize").textContent += `。通信時の圧縮後はおよそ ${mb(gc)}（全機能では ${mb(gf)}）`;
  } catch (e) { box.textContent = "構成を調べられませんでした: " + e.message; }
}

// 「書き出しと同じ構成」：書き出すときと同じ index.html を作り、検証モードで動かす（zip は作らない）
async function openLiveBuild({ fromCursor = false, label = null } = {}) {
  try {
    const b = await makeBuild({ hashNames: false });
    enterRelease({ html: b.html, data: b.data, files: b.files, live: true }, fromCursor ? relFromCursor : label ? () => relFromLabel(label) : null);
  } catch (e) {
    notify(`書き出しと同じ構成で動かせませんでした（${e.message}）`, "err");
    $("#liveBuild").checked = false;
  }
}
$("#liveBuild").addEventListener("change", e => { if (e.target.checked) openLiveBuild(); else closeRelease(false); });
