
// ---------- 作業フォルダ（File System Access API。Chrome / Edge） ----------
// フォルダの scenario.md と config.md を読み書きし、それ以外のファイルを素材として使う。
// 選んだフォルダは IndexedDB に覚えておき、次に開いたときに自動で開く。
const fsSupported = typeof window.showDirectoryPicker === "function";
let proj = null; // { dir, name, mtime: {scenario, config}, dirty: {scenario, config}, assetSig, urls }
const PROJ_FILES = { scenario: "scenario.md", config: "config.md" };

// ---- IndexedDB（フォルダの記憶） ----
function idbOpen() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("hagoromo-editor", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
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

// ---- ファイル操作 ----
async function fileHandle(dir, name) { try { return await dir.getFileHandle(name); } catch { return null; } }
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
    const entry = { url: URL.createObjectURL(file), file };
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
  const loaded = {}, mtime = {};
  for (const [k, name] of Object.entries(PROJ_FILES)) {
    const h = await fileHandle(dir, name);
    if (h) { const f = await h.getFile(); loaded[k] = await f.text(); mtime[k] = f.lastModified; }
  }
  if (loaded.scenario == null && loaded.config == null) {
    // 空のフォルダ：今の内容を書き出して、そのフォルダを作業フォルダにする
    mtime.scenario = await writeText(dir, PROJ_FILES.scenario, edS.value);
    mtime.config = await writeText(dir, PROJ_FILES.config, edC.value);
    notify(`「${dir.name}」に今のシナリオと設定を書き出し、作業フォルダにしました。`);
  } else {
    if (loaded.scenario != null) edS.value = loaded.scenario;
    if (loaded.config != null) edC.value = loaded.config;
    notify(`作業フォルダ「${dir.name}」を開きました。`);
  }
  proj = { dir, name: dir.name, mtime, dirty: {}, assetSig: null };
  $("#reopenBtn").hidden = true;
  await rescanAssets(true);
  await kvSet("project", dir);
  renderProj("保存済み");
  compile(); play(1, false);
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
function markDirty(which) {
  if (!proj) return;
  proj.dirty[which] = true;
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
      for (const k of Object.keys(PROJ_FILES)) {
        if (!proj || !proj.dirty[k]) continue;
        proj.dirty[k] = false;
        proj.mtime[k] = await writeText(proj.dir, PROJ_FILES[k], (k === "config" ? edC : edS).value);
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
  for (const [k, name] of Object.entries(PROJ_FILES)) {
    const h = await fileHandle(proj.dir, name); if (!h || !proj) continue;
    const f = await h.getFile();
    if (f.lastModified === proj.mtime[k]) continue;
    if (proj.dirty[k]) {
      if (!conflictWarned[k]) { conflictWarned[k] = true; notify(`${name} がエディタの外でも変更されています。エディタの内容を保存すると上書きされます。`, "err"); }
      continue;
    }
    conflictWarned[k] = false;
    const ed = k === "config" ? edC : edS, text = await f.text();
    proj.mtime[k] = f.lastModified;
    if (text === ed.value) continue;
    const line = ed.caretLine();
    ed.value = text;
    store.set("hagoromo." + k, text);
    try { ed.goLine(Math.min(line, text.split("\n").length)); ed.ta.blur(); } catch {}
    notify(`${name} の変更を取り込みました。`);
    compile();
    if (!rel && $("#autoPreview").checked) play(lastStartLine, true);
  }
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
  if (proj && proj.dirty && (proj.dirty.scenario || proj.dirty.config)) await saveProject();
  await openProject(dir);
});
$("#closeFolder").addEventListener("click", closeProject);
if (fsSupported) kvGet("project").then(dir => { if (dir && dir.kind === "directory") openProject(dir, { ask: false }); });
