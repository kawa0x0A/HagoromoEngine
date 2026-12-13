
// ---------- 作業フォルダ（File System Access API。Chrome / Edge） ----------
// フォルダの config.md と、シナリオ（scenario.md と scenario/ フォルダの .md）を読み書きし、それ以外のファイルを素材として使う。
// 選んだフォルダは IndexedDB に覚えておき、次に開いたときに自動で開く。
const fsSupported = typeof window.showDirectoryPicker === "function";
let proj = null; // { dir, name, config: {mtime, dirty}, files: Map(シナリオのファイル名 → {path, mtime, dirty}), known: Set(パス), assetSig }
const SCN_DIR = "scenario";

// ---- IndexedDB（フォルダの記憶） ----
function idbOpen() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("hagoromo-editor", 2);
    // kv：作業フォルダの記憶など。assets：作業フォルダを使わないときに読み込んだ素材（パス → { path, file }）
    r.onupgradeneeded = () => { for (const n of ["kv", "assets"]) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function kvSet(k, v) {
  try {
    const db = await idbOpen();
    await new Promise((res, rej) => { const t = db.transaction("kv", "readwrite"); if (v === undefined) t.objectStore("kv").delete(k); else t.objectStore("kv").put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); });
  } catch {}
}
async function kvGet(k) {
  try {
    const db = await idbOpen();
    return await new Promise((res, rej) => { const r = db.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  } catch { return undefined; }
}

// ---- ブラウザに保存した素材（スマホなど、作業フォルダを使えないとき） ----
// 保存・削除は呼んだ順に1つずつ行う（追加した直後に外したとき、保存があとから終わって素材が戻らないように）
let idbQueue = Promise.resolve();
function idbStore(mode, fn) {
  const p = idbQueue.then(() => idbRun(mode, fn));
  idbQueue = p.catch(() => {});
  return p;
}
async function idbRun(mode, fn) {
  const db = await idbOpen();
  return new Promise((res, rej) => {
    const t = db.transaction("assets", mode), st = t.objectStore("assets"); let out;
    Promise.resolve(fn(st)).then(v => { out = v; });
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}
async function saveBrowserAssets(list) {
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // 消されにくくする（ブラウザが認めたときだけ）
    await idbStore("readwrite", st => { for (const { path, file } of list) st.put({ path, file }, path.toLowerCase()); });
  } catch (e) { notify(`素材をブラウザに保存できませんでした（${e.message}）。容量が足りない可能性があります。`, "err"); }
}
async function loadBrowserAssets() {
  try {
    return await idbStore("readonly", st => new Promise((res, rej) => { const r = st.getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error); }));
  } catch { return []; }
}
async function deleteBrowserAssets(paths) { try { await idbStore("readwrite", st => { for (const p of paths) st.delete(p.toLowerCase()); }); } catch {} }
async function clearBrowserAssets() { try { await idbStore("readwrite", st => { st.clear(); }); } catch {} }
// 開いたとき：作業フォルダを開かなかったら、ブラウザに保存した素材を戻す
async function restoreBrowserAssets() {
  if (proj) return;
  const list = (await loadBrowserAssets()).filter(x => x && x.file && x.path);
  if (!list.length || proj) return;
  addAssetEntries(list, { persist: false });
  notify(`ブラウザに保存した素材 ${list.length}件を読み込みました。`);
}

// ---- ファイル操作 ----
async function fileHandle(dir, name) { try { return await dir.getFileHandle(name); } catch { return null; } }
async function subDir(dir, name, create) { try { return await dir.getDirectoryHandle(name, create ? { create: true } : undefined); } catch { return null; } }
// "scenario/01.md" のようなパスを、フォルダとファイル名に分ける
async function handleAt(path, create) {
  const parts = path.split("/"), name = parts.pop();
  let d = proj.dir; for (const p of parts) { d = await subDir(d, p, create); if (!d) return null; }
  return { dir: d, name };
}
async function writePath(path, text) { const h = await handleAt(path, true); return writeText(h.dir, h.name, text); }
async function removePath(path) { const h = await handleAt(path, false); if (h && h.dir.removeEntry) { try { await h.dir.removeEntry(h.name); } catch {} } }
const scnPathFor = name => name === "scenario.md" && !SCN.files.some(f => f.name !== name) ? "scenario.md" : `${SCN_DIR}/${name}`;
// フォルダのシナリオ：直下の scenario.md と、scenario/ フォルダの .md
async function readScenarioFiles(dir) {
  const out = [];
  const root = await fileHandle(dir, "scenario.md");
  if (root) { const f = await root.getFile(); out.push({ name: "scenario.md", path: "scenario.md", text: await f.text(), mtime: f.lastModified }); }
  const sd = await subDir(dir, SCN_DIR);
  if (sd) for await (const [name, h] of sd.entries()) {
    if (h.kind !== "file" || !/\.md$/i.test(name) || name.startsWith(".") || out.some(x => x.name === name)) continue;
    const f = await h.getFile(); out.push({ name, path: `${SCN_DIR}/${name}`, text: await f.text(), mtime: f.lastModified });
  }
  return out;
}
async function writeText(dir, name, text) {
  const h = await dir.getFileHandle(name, { create: true });
  const w = await h.createWritable(); await w.write(text); await w.close();
  return (await h.getFile()).lastModified;
}
async function* walkDir(dir, prefix = "") {
  for await (const [name, h] of dir.entries()) {
    if (name.startsWith(".") || name === "node_modules") continue; // 隠しフォルダ（.git など）は見ない
    if (h.kind === "directory") yield* walkDir(h, prefix + name + "/");
    else yield { path: prefix + name, handle: h };
  }
}
async function hasPermission(dir, ask) {
  const opt = { mode: "readwrite" };
  try {
    if ((await dir.queryPermission(opt)) === "granted") return true;
    return ask ? (await dir.requestPermission(opt)) === "granted" : false;
  } catch { return false; }
}

// ---- 素材：シナリオと設定以外のファイルを、フォルダからの相対パスで登録する ----
async function rescanAssets(force) {
  if (!proj) return;
  const list = [];
  try {
    for await (const e of walkDir(proj.dir)) {
      if (/\.(md|zip)$/i.test(e.path)) continue;
      const f = await e.handle.getFile();
      list.push({ path: e.path, file: f });
    }
  } catch (e) { notify(`作業フォルダの素材を読めませんでした（${e.message}）`, "err"); return; }
  const sig = list.map(x => `${x.path}:${x.file.size}:${x.file.lastModified}`).sort().join("|");
  if (!force && sig === proj.assetSig) return;
  proj.assetSig = sig;
  new Set([...assets.values()].map(a => a.url)).forEach(u => URL.revokeObjectURL(u));
  assets.clear();
  for (const { path, file } of list) {
    const entry = { url: URL.createObjectURL(file), file, path };
    assets.set(path.toLowerCase(), entry);
    const base = path.split("/").pop().toLowerCase();
    if (!assets.has(base)) assets.set(base, entry);
  }
  let size = 0; list.forEach(x => { size += x.file.size; });
  $("#assetCount").textContent = `素材 ${list.length}件・${mb(size)}`;
  editorRes.clear();
  if (!force) { compile(); if (!rel) play(lastStartLine, true); }
}

// ---- 開く・閉じる ----
async function openProject(dir, { ask = true } = {}) {
  if (!(await hasPermission(dir, ask))) { showReopen(dir); return false; }
  const cfgH = await fileHandle(dir, "config.md"), cfgFile = cfgH && await cfgH.getFile();
  const scn = await readScenarioFiles(dir);
  proj = { dir, name: dir.name, config: { mtime: cfgFile ? cfgFile.lastModified : 0, dirty: false }, files: new Map(), known: new Set(), assetSig: null };
  if (!scn.length && !cfgFile) {
    // 空のフォルダ：今の内容を書き出して、そのフォルダを作業フォルダにする
    scnSave();
    for (const f of SCN.files) { const path = scnPathFor(f.name); proj.files.set(f.name, { path, mtime: await writePath(path, f.text), dirty: false }); proj.known.add(path); }
    proj.config.mtime = await writeText(dir, "config.md", edC.value);
    notify(`「${dir.name}」に今のシナリオと設定を書き出し、作業フォルダにしました。`);
  } else {
    if (scn.length) {
      scnSetFiles(scn.map(f => ({ name: f.name, text: f.text })));
      for (const f of scn) { proj.files.set(f.name, { path: f.path, mtime: f.mtime, dirty: false }); proj.known.add(f.path); }
      scnSave();
    }
    if (cfgFile) edC.value = await cfgFile.text();
    if (!scn.length) for (const f of SCN.files) { const path = scnPathFor(f.name); proj.files.set(f.name, { path, mtime: 0, dirty: true }); }
    notify(`作業フォルダ「${dir.name}」を開きました。`);
  }
  $("#reopenBtn").hidden = true;
  await rescanAssets(true);
  await kvSet("project", dir);
  renderProj("保存済み");
  compile(); play(1, false);
  if ([...proj.files.values()].some(f => f.dirty)) saveProject();
  return true;
}
function closeProject() {
  proj = null;
  kvSet("project", undefined);
  renderProj();
  notify("作業フォルダを閉じました。これからの編集はこのブラウザの中にだけ保存されます。");
}
function showReopen(dir) {
  const b = $("#reopenBtn");
  b.textContent = `前回のフォルダ「${dir.name}」を開く`;
  b.hidden = false;
  b.onclick = () => openProject(dir, { ask: true });
}
function renderProj(status) {
  const chip = $("#projChip");
  chip.hidden = !proj;
  if (!proj) return;
  $("#projName").textContent = proj.name;
  if (status) $("#projStatus").textContent = status;
}

// ---- 保存：編集から少し待って書き込む。Ctrl+S ですぐ保存 ----
let saveTimer = 0, saving = null;
// which：config か scenario（name を省くと今のファイル）
function markDirty(which, name) {
  if (!proj) return;
  if (which === "config") proj.config.dirty = true;
  else {
    name = name || SCN.files[SCN.cur].name;
    if (!proj.files.has(name)) proj.files.set(name, { path: scnPathFor(name), mtime: 0, dirty: true });
    proj.files.get(name).dirty = true;
  }
  renderProj("未保存");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveProject, 800);
}
async function saveProject() {
  if (!proj) return;
  clearTimeout(saveTimer);
  if (saving) { await saving; }
  saving = (async () => {
    try {
      if (proj.config.dirty) { proj.config.dirty = false; proj.config.mtime = await writeText(proj.dir, "config.md", edC.value); }
      scnSave();
      for (const f of SCN.files) {
        const e = proj && proj.files.get(f.name);
        if (!e || !e.dirty) continue;
        e.dirty = false; e.mtime = await writePath(e.path, f.text); proj.known.add(e.path);
      }
      const t = new Date();
      renderProj(`保存済み ${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`);
    } catch (e) {
      renderProj("保存できません");
      notify(`作業フォルダに保存できませんでした（${e.message}）。フォルダの場所や権限を確認してください。`, "err");
    }
  })();
  await saving; saving = null;
}
edS.ta.addEventListener("input", () => markDirty("scenario"));
edC.ta.addEventListener("input", () => markDirty("config"));
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && proj) { e.preventDefault(); saveProject(); }
});

// ---- 外部での変更（VS Code などで書き換えたとき）を取り込む ----
let conflictWarned = {};
async function checkExternal() {
  if (!proj || saving) return;
  let changed = false;
  // config.md
  const ch = await fileHandle(proj.dir, "config.md");
  if (ch && proj) {
    const f = await ch.getFile();
    if (f.lastModified !== proj.config.mtime) {
      if (proj.config.dirty) { if (!conflictWarned.config) { conflictWarned.config = true; notify("config.md がエディタの外でも変更されています。エディタの内容を保存すると上書きされます。", "err"); } }
      else {
        conflictWarned.config = false; proj.config.mtime = f.lastModified;
        const text = await f.text();
        if (text !== edC.value) { const line = edC.caretLine(); edC.value = text; store.set("hagoromo.config", text); try { edC.goLine(Math.min(line, text.split("\n").length)); edC.ta.blur(); } catch {} notify("config.md の変更を取り込みました。"); changed = true; }
      }
    }
  }
  // シナリオ：書き換えられたファイルと、新しく置かれたファイル
  const disk = await readScenarioFiles(proj.dir);
  if (!proj) return;
  for (const d of disk) {
    const e = proj.files.get(d.name), fi = SCN.files.findIndex(f => f.name === d.name);
    if (!e || fi < 0) {
      if (proj.known.has(d.path)) continue; // エディタで削除したファイル
      proj.files.set(d.name, { path: d.path, mtime: d.mtime, dirty: false }); proj.known.add(d.path);
      scnSave(); SCN.files.push({ name: d.name, text: d.text, lines: d.text.split("\n").length }); scnSave();
      notify(`${d.path} を取り込みました。`); changed = true; continue;
    }
    if (d.mtime === e.mtime) continue;
    if (e.dirty) { if (!conflictWarned[d.name]) { conflictWarned[d.name] = true; notify(`${d.path} がエディタの外でも変更されています。エディタの内容を保存すると上書きされます。`, "err"); } continue; }
    conflictWarned[d.name] = false; e.mtime = d.mtime;
    if (d.text === (fi === SCN.cur ? edS.value : SCN.files[fi].text)) continue;
    if (fi === SCN.cur) {
      const line = edS.caretLine(); edS.value = d.text; scnSave();
      try { edS.goLine(Math.min(line, d.text.split("\n").length)); edS.ta.blur(); } catch {}
    } else { SCN.files[fi].text = d.text; SCN.files[fi].lines = d.text.split("\n").length; scnSave(); }
    notify(`${d.path} の変更を取り込みました。`); changed = true;
  }
  if (changed) { compile(); if (!rel && $("#autoPreview").checked) play(lastStartLine, true); }
}
// エディタでのファイルの追加・名前の変更・削除を、フォルダにも反映する
async function projFileAdded(name) {
  if (!proj) return;
  // 直下の scenario.md だけだった作品に2つ目を足すときも、直下の scenario.md はそのまま使う
  const path = `${SCN_DIR}/${name}`;
  proj.files.set(name, { path, mtime: await writePath(path, ""), dirty: false }); proj.known.add(path);
}
async function projFileRenamed(oldName, newName) {
  if (!proj) return;
  const e = proj.files.get(oldName); proj.files.delete(oldName);
  const path = `${SCN_DIR}/${newName}`, f = SCN.files.find(x => x.name === newName);
  proj.files.set(newName, { path, mtime: await writePath(path, f ? f.text : ""), dirty: false }); proj.known.add(path);
  if (e) await removePath(e.path);
}
async function projFileRemoved(name) {
  if (!proj) return;
  const e = proj.files.get(name); proj.files.delete(name);
  if (e) await removePath(e.path);
}
// zip の検証から読み込んだときなど、シナリオをまるごと入れ替えたとき
async function projReplaceFiles() {
  if (!proj) return;
  const keep = new Set(SCN.files.map(f => f.name));
  for (const [name, e] of [...proj.files]) if (!keep.has(name)) { proj.files.delete(name); await removePath(e.path); }
  for (const f of SCN.files) markDirty("scenario", f.name);
  markDirty("config");
}
setInterval(() => { if (proj && document.visibilityState === "visible") checkExternal().catch(() => {}); }, 2000);
window.addEventListener("focus", () => { if (proj) { checkExternal().catch(() => {}); rescanAssets().catch(() => {}); } });

// ---- ボタンと、前回のフォルダの復元 ----
$("#openFolder").hidden = !fsSupported;
$("#openFolder").addEventListener("click", async () => {
  let dir;
  try { dir = await window.showDirectoryPicker({ id: "hagoromo-project", mode: "readwrite" }); }
  catch (e) {
    if (e && e.name === "AbortError") return;
    notify("この画面ではフォルダを開けません。GitHub Pages や手元の Web サーバーで開いた Chrome / Edge で使ってください。", "err");
    return;
  }
  if (proj && (proj.config.dirty || [...proj.files.values()].some(f => f.dirty))) await saveProject();
  await openProject(dir);
});
$("#closeFolder").addEventListener("click", closeProject);
(fsSupported ? kvGet("project") : Promise.resolve(null)).then(async dir => {
  if (dir && dir.kind === "directory" && await openProject(dir, { ask: false })) return;
  await restoreBrowserAssets();
});

// ---- プロジェクトの zip：シナリオ・config.md・素材を、作業フォルダと同じ構成で1つにまとめる ----
// スマホで作ったものをパソコンへ（またはその逆へ）持ち運ぶのに使う。パソコンでは展開すればそのまま作業フォルダになる
function projectFiles() {
  scnSave();
  const out = [{ path: "config.md", data: edC.value }];
  // シナリオ：scenario.md は直下、ほかは scenario/ フォルダ（作業フォルダと同じ）
  for (const fi of scnOrdered()) { const f = SCN.files[fi]; out.push({ path: f.name === "scenario.md" ? "scenario.md" : `${SCN_DIR}/${f.name}`, data: f.text }); }
  const seen = new Set();
  for (const a of assets.values()) {
    if (seen.has(a.file)) continue; seen.add(a.file);
    out.push({ path: a.path || a.file.name, data: a.file });
  }
  return out;
}
async function saveProjectZip() {
  if (typeof JSZip === "undefined") { notify("zip を作る部品を読み込めませんでした。ページを開き直してください。", "err"); return; }
  const btn = $("#projSave"); btn.disabled = true;
  try {
    const zip = new JSZip(), files = projectFiles();
    for (const f of files) zip.file(f.path, f.data, { compression: typeof f.data === "string" ? "DEFLATE" : "STORE" });
    const blob = await zip.generateAsync({ type: "blob" });
    const fname = (cfg.settings.title || "novel").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 60) + "_project.zip";
    const dl = await getDownloads();
    if (dl) await dl.save({ filename: fname, data: blob });
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fname; document.body.append(a); a.click(); a.remove(); }
    notify(`プロジェクトを保存しました：${fname}（${mb(blob.size)}・シナリオ ${SCN.files.length}ファイル・素材 ${files.length - 1 - SCN.files.length}件）。別の端末では「プロジェクトを開く」で開けます。`);
  } catch (e) {
    if (e && e.code === "declined") notify("保存をキャンセルしました。");
    else notify(`保存できませんでした（${(e && (e.code || e.message)) || "不明なエラー"}）`, "err");
  } finally { btn.disabled = false; }
}
async function openProjectZip(file) {
  if (typeof JSZip === "undefined") { notify("zip を読む部品を読み込めませんでした。ページを開き直してください。", "err"); return; }
  let zip;
  try { zip = await JSZip.loadAsync(file); } catch (e) { notify(`zip を開けませんでした（${e.message}）`, "err"); return; }
  let names = Object.keys(zip.files).filter(n => !zip.files[n].dir && !n.split("/").some(p => p.startsWith(".") || p === "__MACOSX"));
  // フォルダごと圧縮した zip は、いちばん上のフォルダを外して読む
  const tops = new Set(names.map(n => n.split("/")[0]));
  const strip = tops.size === 1 && names.every(n => n.includes("/")) ? [...tops][0] + "/" : "";
  const rel = n => n.slice(strip.length);
  const get = p => names.find(n => rel(n) === p);
  const scnNames = names.filter(n => rel(n) === "scenario.md" || new RegExp(`^${SCN_DIR}/[^/]+\\.md$`, "i").test(rel(n)));
  if (!get("config.md") && !scnNames.length) {
    notify(get("index.html") ? "これは書き出したゲームの zip です。プロジェクトとして開くには「プロジェクトを保存」で作った zip を選んでください（書き出したゲームは「zip を検証」から読み込めます）。" : "プロジェクトの zip ではありません（config.md や scenario.md が入っていません）。", "err");
    return;
  }
  if (proj) closeProject(); // 作業フォルダを開いていたら閉じて、ブラウザの中で続ける
  const scn = [];
  for (const n of scnNames) scn.push({ name: rel(n).split("/").pop(), text: await zip.files[n].async("string") });
  scnSetFiles(scn.length ? scn : [{ name: "scenario.md", text: "" }]);
  scnSave();
  if (get("config.md")) { edC.value = await zip.files[get("config.md")].async("string"); store.set("hagoromo.config", edC.value); }
  // 素材は入れ替える（ブラウザに保存した素材も、この zip の中身にする）
  const list = [];
  for (const n of names) {
    const p = rel(n);
    if (/\.(md|zip)$/i.test(p)) continue;
    const blob = await zip.files[n].async("blob");
    list.push({ path: p, file: new File([blob], p.split("/").pop(), { type: mimeOf(p) || "application/octet-stream" }) });
  }
  new Set([...assets.values()].map(a => a.url)).forEach(u => URL.revokeObjectURL(u));
  assets.clear();
  await clearBrowserAssets();
  addAssetEntries(list, { persist: true, replay: false });
  compile(); play(1, false);
  notify(`プロジェクトを開きました：シナリオ ${scn.length}ファイル・素材 ${list.length}件。`);
}
$("#projSave").addEventListener("click", saveProjectZip);
// 開くと今の内容が置き換わるので、2回押したときだけファイルを選ぶ
let projOpenArmed = false;
$("#projOpen").addEventListener("click", e => {
  const b = e.currentTarget;
  if (!projOpenArmed) {
    projOpenArmed = true; b.textContent = "もう一度押すと開く（今の内容は置き換わります）";
    setTimeout(() => { projOpenArmed = false; b.textContent = "プロジェクトを開く"; }, 3000);
    return;
  }
  projOpenArmed = false; b.textContent = "プロジェクトを開く";
  $("#projZip").click();
});
$("#projZip").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) openProjectZip(f); });

