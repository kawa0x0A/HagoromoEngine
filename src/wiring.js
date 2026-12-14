// ---------- loaded assets (エディタで読み込んだ素材) ----------
const assets = new Map(); // 小文字のパス → { url, file }
function lookupAsset(path) {
  const p = normPath(path); if (!p) return null;
  const k = p.toLowerCase();
  return assets.get(k) || assets.get(k.split("/").pop()) || null;
}
// そのパスのファイルがそのまま読み込まれているか（ファイル名だけの呼び名で当たったものは数えない）
function assetExact(path) { const p = normPath(path); if (!p) return false; const a = assets.get(p.toLowerCase()); return !!a && a.path.toLowerCase() === p.toLowerCase(); }
// パスどおりのファイルがなく、同じファイル名のものが2つ以上あって、どれを使うか決められないとき、その候補を返す
function assetAmbiguous(path) {
  const p = normPath(path); if (!p || assetExact(p)) return null;
  const base = p.split("/").pop().toLowerCase();
  const xs = [...new Set(assets.values())].filter(a => a.path.split("/").pop().toLowerCase() === base).map(a => a.path);
  return xs.length > 1 ? xs : null;
}
const resolveAsset = path => { const a = lookupAsset(path); return a ? a.url : null; };
const resolveFile = path => { const a = lookupAsset(path); return a ? a.file : null; };
// プレビューも書き出し版と同じ AssetLoader を使い、通信の速さだけを擬似的に変えられるようにする
const NET = {
  none: { lat: 0, bw: 0, fail: 0 },
  fast: { lat: 30, bw: 6e6, fail: 0 },
  "4g": { lat: 120, bw: 1.2e6, fail: 0 },
  "3g": { lat: 400, bw: 1.5e5, fail: 0 },
  unstable: { lat: 300, bw: 3e5, fail: 0.3 },
};
let netMode = "none";
const editorRes = new AssetLoader({
  cache: false,
  stream: p => resolveAsset(p),
  fetcher: async p => {
    const f = resolveFile(p);
    if (!f) return new Response(null, { status: 404 });
    const n = NET[netMode];
    if (n.lat || n.bw) await sleep(n.lat + (n.bw ? f.size / n.bw * 1000 : 0));
    if (n.fail && Math.random() < n.fail) throw new Error("通信エラー（シミュレーション）");
    return new Response(f);
  },
});
const mb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round(n / 1024)) + "KB";

// ---------- app wiring ----------
const $ = s => document.querySelector(s);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
const edS = new Editor($("#ed-scenario"), hlScenarioLine);
const edC = new Editor($("#ed-config"), hlConfigLine);
edC.value = store.get("hagoromo.config") ?? SAMPLE_CONFIG;

const player = new Player($("#stage"), { res: editorRes, debug: true });
let prog, cfg, activeTab = "scenario", lastStartLine = 1;
player.onLine = line => scnSetCur(line);
player.onRestart = () => play(1, false);

function compile() {
  cfg = parseConfig(edC.value); prog = parseScript(scnText()); // シナリオは # シナリオ の順にファイルをつなげて1本にする
  annotate(prog, cfg);
  renderProblems([...validate(prog, cfg), ...scnProblems()]);
  pruneStaleFlags();
  renderFileBar();
  fillLabels(); fillPlayLabels();
  if (activeTab === "assets") renderAssets();
  if (activeTab === "outline") renderOutline();
  if (typeof updateExportOmit === "function") updateExportOmit();
}
// ラベルや CG の名前を打っている途中に自動プレビューが走ると、打ちかけの名前で 通過.・見た. が記録されてブラウザに残る。
// エディタでは、今のシナリオにないラベルの 通過. と、# CG にない 見た. を消す（書き出したゲームでは消さない）
function pruneStaleFlags() {
  const stale = {};
  for (const k of Object.keys(player.vars)) {
    const m = k.match(/^(通過|見た)\.(.+)$/); if (!m) continue;
    if (m[1] === "通過" ? !(m[2] in prog.labels) : !(cfg.cg && m[2] in cfg.cg)) stale[k] = undefined;
  }
  if (Object.keys(stale).length) player.setVars(stale);
}
function indexForLine(line) {
  const i = prog.nodes.findIndex(n => (n.endLine || n.line) >= line);
  return i < 0 ? prog.nodes.length : i;
}
function play(line, instantFirst) {
  compile(); lastStartLine = line;
  if (line <= 1 && cfg.screens && cfg.screens["タイトル"]) player.showTitle(prog, cfg); // タイトル画面があればそこから
  else player.start(prog, cfg, line <= 1 ? 0 : indexForLine(line), { instantFirst });
}
// 選んだラベルから再生する（ラベル名は書き出したゲームでも同じなので、リリース版の検証中もそのラベルから）
function playFromLabel(name = $("#playLabelSel").value) {
  if (!name) return;
  store.set("hagoromo.playLabel", name);
  if (rel) return rel.live ? openLiveBuild({ label: name }) : relFromLabel(name);
  compile();
  if (!(name in prog.labels)) return notify(`ラベル「${name}」が見つかりません`, "err");
  lastStartLine = prog.labelLines[name] || 1;
  player.start(prog, cfg, prog.labels[name]);
}
function fillPlayLabels() {
  const sel = $("#playLabelSel"), cur = sel.value || store.get("hagoromo.playLabel");
  const names = Object.keys(prog.labels).sort((a, b) => prog.labels[a] - prog.labels[b]);
  const html = names.length ? names.map(n => `<option>${esc(n)}</option>`).join("") : `<option value="">（ラベルなし）</option>`;
  if (sel.innerHTML !== html) sel.innerHTML = html;
  if (names.includes(cur)) sel.value = cur;
  $("#playLabel").disabled = sel.disabled = !names.length;
}
function playFromCursor() { if (rel) return rel.live ? openLiveBuild({ fromCursor: true }) : relFromCursor(); play(scnCaret(), true); }

function renderProblems(list) {
  const box = $("#problems");
  const errs = list.filter(p => p.level === "error").length, warns = list.length - errs;
  $("#probCount").textContent = list.length ? `${list.length}件` : "";
  if (!list.length) { box.innerHTML = `<h4>チェック</h4><div class="ok">問題は見つかりませんでした。</div>`; return; }
  box.innerHTML = `<h4>チェック　エラー ${errs}件・注意 ${warns}件</h4><ul></ul>`;
  const ul = box.querySelector("ul");
  list.sort((a, b) => (a.file === b.file ? a.line - b.line : a.file === "scenario" ? -1 : 1)).forEach(p => {
    const li = document.createElement("li"); li.className = "lv-" + p.level;
    li.innerHTML = `<button type="button"><span class="dot">●</span><span class="where">${p.file === "scenario" ? lineName(p.line) : `config.md:${p.line}`}</span><span>${esc(p.msg)}</span></button>`;
    li.querySelector("button").addEventListener("click", () => { if (p.file === "scenario") gotoLine(p.line); else { showTab("config"); edC.goLine(p.line); } });
    ul.append(li);
  });
}

// ---------- 素材の解析 ----------
function analyzeUsage() {
  const starts = Object.entries(prog.labels).sort((a, b) => a[1] - b[1]);
  const regions = [];
  if (!starts.length || starts[0][1] > 0) regions.push({ name: "（冒頭）", line: 1, start: 0, paths: new Map() });
  starts.forEach(([name, idx]) => regions.push({ name, line: prog.labelLines[name], start: idx, paths: new Map() }));
  const used = new Map(); // path → kind
  prog.nodes.forEach((n, i) => {
    let r = null; for (const x of regions) if (x.start <= i) r = x;
    for (const a of prog.assets[i]) { r.paths.set(a.path, a.kind); used.set(a.path, a.kind); }
  });
  const ua = uiAssets(cfg);
  if (ua.length) {
    const r = { name: "（UI）", line: null, start: -1, paths: new Map() };
    ua.forEach(a => { r.paths.set(a.path, a.kind); used.set(a.path, a.kind); });
    regions.unshift(r);
  }
  const declared = new Set();
  const add = p => { p = normPath(p); if (p) declared.add(p); };
  Object.values(cfg.bg).forEach(add); Object.values(cfg.bgm).forEach(add); Object.values(cfg.videos).forEach(add); Object.values(cfg.se).forEach(add); Object.values(cfg.images).forEach(add); Object.values(cfg.cg).forEach(add);
  Object.keys(cfg.screens).forEach(n => screenAssets(cfg, n).forEach(a => add(a.path)));
  uiAssets(cfg).forEach(a => add(a.path));
  Object.values(cfg.chars).forEach(c => { Object.values(c.faces).forEach(add); Object.values(c.bodies).forEach(add); [c.front, c.restore].forEach(o => o && add(o.path)); });
  const unusedDeclared = [...declared].filter(p => !used.has(p));
  const usedFiles = new Set([...used.keys()].map(resolveFile).filter(Boolean));
  const loadedFiles = new Set([...assets.values()].map(a => a.file));
  const unusedLoaded = [...loadedFiles].filter(f => !usedFiles.has(f));
  const missing = [...used.keys()].filter(p => !resolveFile(p));
  let bytes = 0; usedFiles.forEach(f => { bytes += f.size; });
  return { regions, used, unusedDeclared, unusedLoaded, missing, bytes };
}
const KIND_JA = { img: "画像", bgm: "BGM", se: "効果音", font: "フォント", voice: "ボイス", video: "動画" };
const tvPathOf = f => { for (const a of assets.values()) if (a.file === f && (IMG_EXT.test(a.path) || AUDIO_EXT.test(a.path))) return a.path; return null; };
function renderAssets() {
  const u = analyzeUsage();
  const box = $("#ed-assets");
  const rows = u.regions.map(r => {
    let size = 0, miss = 0;
    for (const p of r.paths.keys()) { const f = resolveFile(p); if (f) size += f.size; else miss++; }
    const names = [...r.paths.keys()].map(p => `<code${resolveFile(p) ? (IMG_EXT.test(p) ? ` class="tvl" data-img="${esc(p)}" title="押すと試しに表示"` : AUDIO_EXT.test(p) ? ` class="tvl" data-snd="${esc(p)}" title="押すと試しに鳴らす"` : "") : ' class="miss"'}>${esc(p.split("/").pop())}</code>`).join(" ");
    return `<tr><td>${r.line ? `<button type="button" class="lbl" data-line="${r.line}">${esc(r.name)}</button>` : esc(r.name)}</td>
      <td class="n">${r.paths.size}件</td><td class="n">${size ? mb(size) : "—"}${miss ? `<span class="sub">未読込 ${miss}</span>` : ""}</td><td class="files">${names || '<span class="sub">なし</span>'}</td></tr>`;
  }).join("");
  const inFolder = typeof proj !== "undefined" && !!proj;
  const list = (arr, fn) => arr.length ? `<ul class="flist">${arr.map(x => `<li>${fn(x)}</li>`).join("")}</ul>` : `<p class="sub">ありません。</p>`;
  box.innerHTML = `
    <h3>書き出しの構成</h3>
    <p>シナリオと config.md から使っている機能を調べ、使わない機能はエンジンから外して書き出します。</p>
    <div id="buildInfo"></div>
    <h3>素材</h3>
    ${inFolder ? "" : `<p class="sub">読み込んだ素材は、このブラウザの中にも保存しています（開き直しても残ります）。別の端末へは「プロジェクトを保存」で持ち運べます。 <button type="button" class="btn sm" id="clearBrowserAssets">ブラウザに保存した素材を消す</button></p>`}
    <div class="stats">
      <div><span>使う素材</span><b>${u.used.size}件</b></div>
      <div><span>書き出しサイズ（素材）</span><b>${mb(u.bytes)}</b></div>
      <div class="${u.missing.length ? "warn" : ""}"><span>未読み込み</span><b>${u.missing.length}件</b></div>
    </div>
    <h3>画像を試しに表示</h3>
    <p>読み込んだ画像を、シナリオを書き換えずにプレビューに立ち絵として出し、大きさや位置を確かめます。下の一覧の画像のファイル名を押しても出せます。</p>
    <div id="testView"></div>
    <h3>音を試しに再生</h3>
    <p>BGM・効果音を鳴らしながら音量を決め、その音量で書いた命令をコピーできます。下の一覧の音のファイル名を押しても鳴らせます。</p>
    <div id="soundTest"></div>
    <h3>音声と動画</h3>
    <p>長さと 1秒あたりのデータ量から、重すぎるものを調べます。目安は BGM 128kbps、効果音 96kbps、ボイス 48〜64kbps（モノラル）、動画 720p・2000〜3000kbps です。</p>
    <div id="mediaInfo"></div>
    <h3>立ち絵の重ね合わせ</h3>
    <div id="partsInfo"></div>
    <h3>ボイス</h3>
    <div id="voiceInfo"></div>
    <h3>ラベルごとの素材</h3>
    <p>そのラベルの先頭から次のラベルまでで使う素材です。先読みはこの単位ではなく、今いる位置から近い順に行います。</p>
    <div class="tw"><table class="atable"><tr><th>ラベル</th><th>素材</th><th>容量</th><th>ファイル</th></tr>${rows}</table></div>
    <h3>未読み込みの素材</h3>
    <p>書き出したゲームでは仮の画像になり、音は鳴りません。</p>
    ${list(u.missing, p => `<code>${esc(p)}</code>（${KIND_JA[u.used.get(p)] || ""}）`)}
    <h3>書き出しから外すもの</h3>
    <p>シナリオで一度も使っていない素材は、zip に入れません。</p>
    <h4>config.md に登録しているが使っていない</h4>
    ${list(u.unusedDeclared, p => `<code>${esc(p)}</code>`)}
    <h4>読み込んだが使っていない</h4>
    ${inFolder || !u.unusedLoaded.length ? "" : `<p class="sub">要らない素材は「外す」で読み込みをやめられます（ブラウザに保存したものも消えます）。 <button type="button" class="btn sm" id="removeUnused">使っていない素材をまとめて外す（${u.unusedLoaded.length}件）</button></p>`}
    ${list(u.unusedLoaded, f => `<code${tvPathOf(f) ? ` class="tvl" data-${IMG_EXT.test(tvPathOf(f)) ? "img" : "snd"}="${esc(tvPathOf(f))}" title="${IMG_EXT.test(tvPathOf(f)) ? "押すと試しに表示" : "押すと試しに鳴らす"}"` : ""}>${esc(f.webkitRelativePath || f.name)}</code> <span class="sub">${mb(f.size)}</span>${inFolder ? "" : ` <button type="button" class="btn sm rm-asset" data-i="${u.unusedLoaded.indexOf(f)}">外す</button>`}`)}
    ${inFolder && u.unusedLoaded.length ? `<p class="sub">作業フォルダの素材は、フォルダからファイルを消すと外れます。</p>` : ""}
  `;
  const afterRemove = n => { notify(`素材 ${n}件を外しました。`); compile(); };
  box.querySelectorAll(".rm-asset").forEach(b => b.addEventListener("click", () => afterRemove(removeAssets([u.unusedLoaded[+b.dataset.i]]))));
  const ru = $("#removeUnused");
  if (ru) ru.addEventListener("click", () => {
    if (!ru.dataset.armed) { ru.dataset.armed = "1"; const t = ru.textContent; ru.textContent = "もう一度押すと外す"; setTimeout(() => { delete ru.dataset.armed; ru.textContent = t; }, 3000); return; }
    afterRemove(removeAssets(u.unusedLoaded));
  });
  renderBuildInfo();
  const cb = $("#clearBrowserAssets");
  if (cb) cb.addEventListener("click", async () => {
    if (!cb.dataset.armed) { cb.dataset.armed = "1"; cb.textContent = "もう一度押すと消す"; setTimeout(() => { delete cb.dataset.armed; cb.textContent = "ブラウザに保存した素材を消す"; }, 3000); return; }
    await clearAllAssets();
    notify("ブラウザに保存した素材を消しました。");
    play(lastStartLine, true);
  });
  renderVoiceInfo();
  renderPartsInfo();
  renderMediaInfo();
  renderTestView(); renderSoundTest();
  box.querySelectorAll(".tvl").forEach(c => c.addEventListener("click", () => c.dataset.img ? tvShowPath(c.dataset.img) : stPlayPath(c.dataset.snd)));
  box.querySelectorAll(".lbl").forEach(b => b.addEventListener("click", () => gotoLine(+b.dataset.line)));
}

// ---------- 書き出し ----------
let downloadsP = null;
function getDownloads() {
  if (!downloadsP && window.claude && window.claude.use) downloadsP = window.claude.use("downloads").catch(() => null);
  return downloadsP || Promise.resolve(null);
}
setTimeout(getDownloads, 0);
function notify(msg, kind) {
  const n = $("#notice"); n.textContent = msg; n.className = "notice" + (kind ? " " + kind : ""); n.hidden = false;
  clearTimeout(notify.t); notify.t = setTimeout(() => { n.hidden = true; }, 9000);
}

// ---------- tabs, editing ----------
const TABS = ["scenario", "config", "outline", "assets", "ref"];
function showTab(t) {
  activeTab = t;
  for (const k of TABS) {
    $("#tab-" + k).setAttribute("aria-selected", String(k === t));
    $("#ed-" + k).hidden = k !== t;
  }
  $("#fileBar").hidden = t !== "scenario";
  if (t === "scenario" || t === "config") (t === "config" ? edC : edS).render();
  if (t === "assets" || t === "outline") { compile(); }
  if (!$("#findBar").hidden) { if (t === "scenario" || t === "config") { FIND.ed = t === "config" ? edC : edS; findRefresh(false); } else { $("#findBar").hidden = true; renderMarks(); } }
  acClose();
  updateStatus();
}
TABS.forEach(k => $("#tab-" + k).addEventListener("click", () => showTab(k)));

function updateStatus() {
  const ed = activeTab === "config" ? edC : edS;
  $("#status").textContent = (activeTab === "scenario" || activeTab === "config") ? `行 ${ed.caretLine()}` : "";
}
let timer;
function onEdit(which) {
  if (which === "config") store.set("hagoromo.config", edC.value); else scnSave();
  updateStatus();
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (rel) { if (rel.live && $("#autoPreview").checked) openLiveBuild({ fromCursor: true }); else compile(); }
    else if ($("#autoPreview").checked) which === "scenario" ? playFromCursor() : play(lastStartLine, true);
    else compile();
  }, 450);
}
// 日本語入力の変換中（確定前）は再生し直さない。確定したときに反映する
edS.ta.addEventListener("input", e => { if (!e.isComposing) onEdit("scenario"); });
edS.ta.addEventListener("compositionend", () => onEdit("scenario"));
edC.ta.addEventListener("input", e => { if (!e.isComposing) onEdit("config"); });
edC.ta.addEventListener("compositionend", () => onEdit("config"));
for (const ed of [edS, edC]) {
  ["keyup", "click"].forEach(ev => ed.ta.addEventListener(ev, updateStatus));
  ed.ta.addEventListener("keydown", e => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); playFromCursor(); }
  });
}
$("#playTop").addEventListener("click", () => { if (rel) return rel.live ? openLiveBuild() : relReload(); play(1, false); $("#stage").focus(); });
$("#playCursor").addEventListener("click", () => { if (rel) return playFromCursor(); playFromCursor(); $("#stage").focus(); });
$("#playLabel").addEventListener("click", () => { playFromLabel(); if (!rel) $("#stage").focus(); });
$("#playLabelSel").addEventListener("change", () => { playFromLabel(); if (!rel) $("#stage").focus(); });

function setMode(sp) {
  $("#stage").classList.toggle("portrait", sp);
  $("#stageWrap").classList.toggle("sp", sp);
  $("#relFrame").classList.toggle("portrait", sp);
  $("#modePC").setAttribute("aria-pressed", String(!sp));
  $("#modeSP").setAttribute("aria-pressed", String(sp));
  store.set("hagoromo.mode", sp ? "sp" : "pc");
  if ($("main").dataset.layout) applyLayout(true);
}
$("#modePC").addEventListener("click", () => setMode(false));
$("#modeSP").addEventListener("click", () => setMode(true));
setMode(store.get("hagoromo.mode") === "sp");

// ---------- 画面の配置：左右・上下・エディタだけ・プレビューだけ。自動なら画面の向きで決める ----------
const SPLIT_DEF = { cols: 0.45, rows: null }; // エディタの広さの割合（上下の null はゲーム画面の高さに合わせる）
// スマホ表示（縦長のゲーム画面）を左右に並べるときは、プレビューを細くしてエディタを広くする。広さはそれぞれ別に覚える
const isSP = () => $("#stage").classList.contains("portrait");
const splitKey = l => "hagoromo.split." + l + (l === "cols" && isSP() ? ".sp" : "");
const splitDef = l => l === "cols" && isSP() ? 0.64 : SPLIT_DEF[l];
function currentLayout() {
  const v = $("#layoutSel").value;
  if (v !== "auto") return v;
  return innerWidth < 820 || innerHeight > innerWidth * 1.05 ? "rows" : "cols"; // 細いか縦長なら上下
}
// k：エディタの広さの割合。上下で k を決めていない（null）ときは、プレビューをゲーム画面の高さに合わせる
function setSplit(k, save) {
  const l = $("main").dataset.layout, m = $("main"); if (!(l in SPLIT_DEF)) return;
  if (l === "rows" && k == null) {
    m.style.removeProperty("--ph"); m.classList.remove("ph");
    $("#gutter").removeAttribute("aria-valuenow");
    if (save) store.set(splitKey("rows"), "");
    return;
  }
  k = Math.min(0.85, Math.max(0.15, k));
  m.style.setProperty("--sa", (k * 100).toFixed(1) + "fr");
  m.style.setProperty("--sb", ((1 - k) * 100).toFixed(1) + "fr");
  if (l === "rows") { m.style.setProperty("--ph", ((1 - k) * 100).toFixed(1) + "%"); m.classList.add("ph"); }
  $("#gutter").setAttribute("aria-valuenow", String(Math.round(k * 100)));
  if (save) store.set(splitKey(l), String(k));
}
function applyLayout(force) {
  const l = currentLayout(), m = $("main");
  if (m.dataset.layout === l && !force) return;
  m.dataset.layout = l;
  $("#gutter").setAttribute("aria-orientation", l === "rows" ? "horizontal" : "vertical");
  const saved = store.get(splitKey(l));
  if (l in SPLIT_DEF) setSplit(saved ? +saved : splitDef(l));
}
$("#layoutSel").value = ["auto", "cols", "rows", "editor", "preview"].includes(store.get("hagoromo.layout")) ? store.get("hagoromo.layout") : "auto";
$("#layoutSel").addEventListener("change", () => { store.set("hagoromo.layout", $("#layoutSel").value); $("main").dataset.layout = ""; applyLayout(); });
window.addEventListener("resize", applyLayout);
applyLayout();
// 境目をドラッグして広さを変える（上下ではプレビューが上）。矢印キーでも動かせ、ダブルクリックで元に戻す
(() => {
  const g = $("#gutter"); let drag = false;
  const at = e => {
    const r = $("main").getBoundingClientRect(), rows = $("main").dataset.layout === "rows";
    return rows ? 1 - (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
  };
  g.addEventListener("pointerdown", e => { drag = true; g.setPointerCapture(e.pointerId); g.classList.add("drag"); e.preventDefault(); });
  g.addEventListener("pointermove", e => { if (drag) setSplit(at(e)); });
  const end = () => { if (!drag) return; drag = false; g.classList.remove("drag"); if (g.hasAttribute("aria-valuenow")) setSplit(+g.getAttribute("aria-valuenow") / 100, true); };
  g.addEventListener("pointerup", end); g.addEventListener("pointercancel", end);
  g.addEventListener("dblclick", () => setSplit(splitDef($("main").dataset.layout), true));
  g.addEventListener("keydown", e => {
    const rows = $("main").dataset.layout === "rows";
    const k = g.hasAttribute("aria-valuenow") ? +g.getAttribute("aria-valuenow") / 100 : 1 - $(".preview-pane").getBoundingClientRect().height / $("main").getBoundingClientRect().height;
    const d = { ArrowLeft: rows ? 0 : -0.05, ArrowRight: rows ? 0 : 0.05, ArrowUp: rows ? 0.05 : 0, ArrowDown: rows ? -0.05 : 0 }[e.key];
    if (d) { e.preventDefault(); setSplit(k + d, true); }
  });
})();

$("#fullscreen").addEventListener("click", async () => {
  const wrap = $("#stageWrap");
  try { await wrap.requestFullscreen(); }
  catch {
    wrap.classList.add("fs");
    const b = document.createElement("button"); b.className = "fs-close"; b.type = "button"; b.textContent = "閉じる";
    b.addEventListener("click", e => { e.stopPropagation(); wrap.classList.remove("fs"); b.remove(); });
    wrap.append(b);
  }
  $("#stage").focus();
});

// 素材を登録する。path は作業フォルダからの相対パス（フォルダごと読み込んだときは、いちばん上のフォルダを除いたもの）
function addAssetEntries(list, { persist = true, replay = true } = {}) {
  for (const { path, file } of list) {
    const p = path.replace(/\\/g, "/"), entry = { url: URL.createObjectURL(file), file, path: p };
    assets.set(p.toLowerCase(), entry);
    const base = p.split("/").pop().toLowerCase();
    if (!assets.has(base) || base === p.toLowerCase()) assets.set(base, entry);
  }
  updateAssetCount();
  // 作業フォルダを使っていないときは、ブラウザの中にも保存して、開き直しても残す（スマホ向け）
  if (persist && !(typeof proj !== "undefined" && proj) && typeof saveBrowserAssets === "function") saveBrowserAssets(list);
  editorRes.clear();
  if (replay) play(lastStartLine, true);
}
// 読み込んだ素材を外す（ブラウザに保存したものも消す）。ファイル名だけの呼び名は、同じ名前の残りの素材に付け直す
function removeAssets(files) {
  const gone = new Set(files), paths = [];
  for (const [k, e] of [...assets]) if (gone.has(e.file)) { assets.delete(k); if (!paths.includes(e.path)) { paths.push(e.path); URL.revokeObjectURL(e.url); } }
  for (const e of new Set(assets.values())) { const base = e.path.split("/").pop().toLowerCase(); if (!assets.has(base)) assets.set(base, e); }
  if (typeof deleteBrowserAssets === "function") deleteBrowserAssets(paths);
  updateAssetCount(); editorRes.clear();
  return paths.length;
}
function clearAllAssets() {
  new Set([...assets.values()].map(a => a.url)).forEach(u => URL.revokeObjectURL(u));
  assets.clear(); updateAssetCount(); editorRes.clear();
  return typeof clearBrowserAssets === "function" ? clearBrowserAssets() : Promise.resolve();
}
function updateAssetCount() {
  const uniq = new Set([...assets.values()].map(a => a.file));
  let size = 0; uniq.forEach(f => { size += f.size; });
  $("#assetCount").textContent = `素材 ${uniq.size}件・${mb(size)}`;
}
function addAssets(files) {
  const rels = [...files].map(f => (f.webkitRelativePath || f.name).replace(/\\/g, "/"));
  // 表情差分ツールの出力フォルダ（直下に manifest.json、中に expression_*.png がある）を直接読み込んだときは、フォルダ名を残す。
  // キャラごとに同じファイル名（layers/under.png など）なので、外すと別のキャラの画像で上書きされてしまう
  const tops = new Set();
  for (const r of rels) { const p = r.split("/"); if (p.length === 2 && /^manifest\.json$/i.test(p[1]) && rels.some(x => x.startsWith(p[0] + "/") && /(^|\/)expression_[^/]*$/i.test(x))) tops.add(p[0]); }
  addAssetEntries([...files].map((f, i) => {
    const rel = rels[i], parts = rel.split("/");
    return { path: parts.length > 1 && !tops.has(parts[0]) ? parts.slice(1).join("/") : rel, file: f };
  }));
}
$("#assetDir").addEventListener("change", e => addAssets(e.target.files));
$("#assetFiles").addEventListener("change", e => addAssets(e.target.files));

let resetArmed = false;
$("#resetSample").addEventListener("click", e => {
  const b = e.currentTarget;
  if (!resetArmed) {
    resetArmed = true; b.textContent = assets.size && !(typeof proj !== "undefined" && proj) ? "もう一度押すと上書き（素材も消えます）" : "もう一度押すと上書き";
    setTimeout(() => { resetArmed = false; b.textContent = "サンプルに戻す"; }, 3000);
    return;
  }
  resetArmed = false; b.textContent = "サンプルに戻す";
  scnSetFiles([{ name: "scenario.md", text: SAMPLE_SCENARIO }]); edC.value = SAMPLE_CONFIG;
  scnSave(); store.set("hagoromo.config", SAMPLE_CONFIG);
  // 別の作品を始められるように、読み込んだ素材も消す（作業フォルダの素材はフォルダのファイルなので残す）
  if (!(typeof proj !== "undefined" && proj) && assets.size) { clearAllAssets(); notify("サンプルに戻し、読み込んだ素材を消しました。"); }
  play(1, false);
});
$("#uiTextList").textContent = UI_TEXT_KEYS.join(" ／ ");
