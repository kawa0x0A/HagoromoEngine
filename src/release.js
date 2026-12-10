
// ---------- リリース版の検証（書き出したzipを読み込み、中のコードをそのまま動かす） ----------
const MIME = { webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", avif: "image/avif", svg: "image/svg+xml",
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", flac: "audio/flac",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime", ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };
const mimeOf = name => MIME[(name.split(".").pop() || "").toLowerCase()] || "";
const relTarget = {
  name: "リリース版",
  get player() { return rel.ctx.player; },
  get prog() { return rel.ctx.prog; },
  get cfg() { return rel.ctx.cfg; },
  jump(l) { rel.ctx.title.hidden = true; rel.ctx.player.jumpTo(l); },
  clearCache() { rel.ctx.loader.clear(); relReload(); },
  replay(rec) { rel.ctx.title.hidden = true; rel.ctx.player.replay(rec, rel.ctx.prog, rel.ctx.cfg); },
  meta() { return rel.live ? { title: rel.data.title, source: "editor-build" } : { title: rel.data.title, exportedAt: rel.data.exportedAt, source: "release-check" }; },
};

async function openRelease(file) {
  if (typeof JSZip === "undefined") { notify("zip を読む部品を読み込めませんでした。ページを開き直してください。", "err"); return; }
  let zip;
  try { zip = await JSZip.loadAsync(file); } catch { notify("zip を開けませんでした。Hagoromo で書き出した zip を選んでください。", "err"); return; }
  const idx = zip.file("index.html");
  if (!idx) { notify("zip の中に index.html がありません。", "err"); return; }
  const html = await idx.async("string");
  const m = html.match(/window\.HAGOROMO_DATA = (\{[\s\S]*?\});<\/script>/);
  if (!m) { notify("Hagoromo で書き出したゲームではないようです。", "err"); return; }
  let D;
  try { D = JSON.parse(m[1]); } catch { notify("ゲームのデータを読めませんでした。", "err"); return; }
  if (D.format !== HAGOROMO_FORMAT || !html.includes("HAGOROMO_HOST")) {
    notify("この zip は古い版の Hagoromo で書き出されたため検証できません。今のエディタで書き出し直してください。", "err"); return;
  }
  const files = new Map();
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir || !name.startsWith("assets/")) continue;
    const raw = await entry.async("blob");
    files.set(name.slice(7), new Blob([raw], { type: mimeOf(name) }));
  }
  enterRelease({ html, data: D, files, live: false });
  notify(`「${D.title}」のリリース版を読み込みました。`);
}

// 書き出したもの（zip から読んだもの、または今の内容から作ったもの）をプレビュー欄で動かす
function enterRelease({ html, data, files, live }, after) {
  closeRelease(true);
  player.stop();
  rel = { html, data, files, live: !!live, urls: new Map(), ctx: null, sameText: false };
  $("#liveBuild").checked = !!live;
  checkSameText();
  $("#stage").hidden = true; $("#relFrame").hidden = false; $("#relBar").hidden = false;
  renderRelBar();
  relReload(after);
}

function relBlobUrl(name) {
  let u = rel.urls.get(name);
  if (!u) { const b = rel.files.get(name); if (!b) return null; u = URL.createObjectURL(b); rel.urls.set(name, u); }
  return u;
}
function relFileName(p) { const m = rel.data.manifest[p]; return m ? (typeof m === "object" ? m.f : p) : null; }

// 書き出したゲームを iframe でそのまま動かす。素材は HAGOROMO_HOST（ゲーム側が用意している接続口）経由で zip から渡す
function relReload(after) {
  if (!rel) return;
  rel.ctx = null;
  window.__hagoromoHost = {
    fetcher: async p => {
      const name = relFileName(p), b = name && rel.files.get(name);
      if (!b) return new Response(null, { status: 404 });
      const n = NET[netMode];
      if (n.lat || n.bw) await sleep(n.lat + (n.bw ? b.size / n.bw * 1000 : 0));
      if (n.fail && Math.random() < n.fail) throw new Error("通信エラー（シミュレーション）");
      return new Response(b);
    },
    stream: p => { const name = relFileName(p); return name ? relBlobUrl(name) : null; },
    attach: ctx => {
      rel.ctx = ctx;
      ctx.player.onLine = line => { if (rel && rel.sameText) scnSetCur(line); };
      setDebugTarget(relTarget);
      if (after) setTimeout(after, 0);
    },
  };
  const inject = "\x3Cscript>window.HAGOROMO_HOST = parent.__hagoromoHost;<\/script>";
  $("#relFrame").srcdoc = rel.html.replace("<body>", "<body>" + inject);
  const r = rel;
  setTimeout(() => { if (rel === r && !rel.ctx) notify("この環境ではリリース版を埋め込んで動かせませんでした。", "err"); }, 4000);
}

function relFromCursor() {
  if (!rel || !rel.ctx) return;
  const pg = rel.ctx.prog, line = scnCaret();
  let i = pg.nodes.findIndex(n => (n.endLine || n.line) >= line);
  if (i < 0) i = pg.nodes.length;
  rel.ctx.title.hidden = true;
  rel.ctx.player.start(pg, rel.ctx.cfg, i, { instantFirst: true });
  if (!rel.sameText) notify("エディタの内容は書き出し時と違うため、再生位置がずれている可能性があります。");
}

function relFromLabel(name) {
  if (!rel || !rel.ctx) return;
  const pg = rel.ctx.prog;
  if (!(name in pg.labels)) return notify(`ラベル「${name}」は、検証中のゲームにありません`, "err");
  rel.ctx.title.hidden = true;
  rel.ctx.player.start(pg, rel.ctx.cfg, pg.labels[name]);
}

function closeRelease(silent) {
  if (!rel) return;
  $("#relFrame").srcdoc = ""; $("#relFrame").hidden = true; $("#relBar").hidden = true; $("#stage").hidden = false;
  rel.urls.forEach(u => URL.revokeObjectURL(u));
  rel = null; window.__hagoromoHost = null;
  $("#liveBuild").checked = false;
  edS.setCur(null);
  setDebugTarget(editorTarget);
  if (!silent) play(lastStartLine, false);
}

function checkSameText() { if (rel) rel.sameText = rel.data.scenario === scnText() && rel.data.config === edC.value; }
function renderRelBar() {
  if (!rel) return;
  const D = rel.data;
  const when = D.exportedAt ? new Date(D.exportedAt).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" }) : "日時不明";
  const feats = (D.features || []).map(f => FEATURES[f] || f).join("・") || "基本機能のみ";
  $("#relHead").textContent = rel.live ? "書き出しと同じ構成で動作中" : "リリース版を検証中";
  $("#relMeta").textContent = rel.live ? `機能: ${feats}・素材 ${rel.files.size}件`
    : `${D.title}・${when} 書き出し・エンジン ${D.engine || "?"}・素材 ${rel.files.size}件・機能: ${feats}`;
  $("#relLoad").hidden = rel.live;
  const pill = $("#relSame");
  pill.textContent = rel.sameText ? "エディタの内容と同じ" : "エディタの内容と違う";
  pill.className = "pill " + (rel.sameText ? "ok" : "warn");
}
[edS.ta, edC.ta].forEach(ta => ta.addEventListener("input", () => { if (rel) { checkSameText(); renderRelBar(); } }));

$("#relFile").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) openRelease(f); });
$("#relClose").addEventListener("click", () => closeRelease(false));
let relLoadArmed = false;
$("#relLoad").addEventListener("click", async e => {
  const b = e.currentTarget;
  if (!rel) return;
  if (!relLoadArmed) {
    relLoadArmed = true; b.textContent = "もう一度押すとエディタの内容を上書き";
    setTimeout(() => { relLoadArmed = false; b.textContent = "シナリオと素材をエディタに読み込む"; }, 3000);
    return;
  }
  relLoadArmed = false; b.textContent = "シナリオと素材をエディタに読み込む";
  const D = rel.data;
  // 複数のファイルに分けていた作品は、ファイルごとに戻す
  scnSetFiles(Array.isArray(D.files) && D.files.length ? D.files : [{ name: "scenario.md", text: D.scenario }]); edC.value = D.config;
  scnSave(); store.set("hagoromo.config", D.config);
  if (typeof projReplaceFiles === "function") await projReplaceFiles();
  // 素材は書き出し時の名前ではなく、config.md に書いてある元のパスで登録し直す（今の素材とは入れ替え）
  new Set([...assets.values()].map(a => a.url)).forEach(u => URL.revokeObjectURL(u));
  assets.clear();
  for (const p of Object.keys(D.manifest)) {
    const name = relFileName(p), blob = rel.files.get(name);
    if (!blob) continue;
    const f = new File([blob], p.split("/").pop(), { type: blob.type });
    assets.set(p.toLowerCase(), { url: URL.createObjectURL(f), file: f });
  }
  const uniq = new Set([...assets.values()].map(a => a.file));
  let size = 0; uniq.forEach(f => { size += f.size; });
  $("#assetCount").textContent = `素材 ${uniq.size}件・${mb(size)}`;
  editorRes.clear();
  checkSameText(); renderRelBar(); compile();
  notify("シナリオと素材をエディタに読み込みました。");
});
