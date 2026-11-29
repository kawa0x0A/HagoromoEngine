
// ---------- シナリオのファイル：複数のファイルを config.md の # シナリオ の順につなげて1本にする ----------
// SCN.files[i] = { name, text, lines }。edS には今選んでいるファイル（SCN.cur）を出す。
// 行の番号は、つなげた1本の中での番号（全体の行）と「ファイル名:行」を行き来する。
const SCN = { files: [], cur: 0 };
const SCN_KEY = "hagoromo.scenarioFiles";
function scnLoad() {
  let files = null;
  try { files = JSON.parse(store.get(SCN_KEY)); } catch {}
  if (!Array.isArray(files) || !files.length || !files.every(f => f && typeof f.name === "string" && typeof f.text === "string"))
    files = [{ name: "scenario.md", text: store.get("hagoromo.scenario") ?? SAMPLE_SCENARIO }];
  scnSetFiles(files, 0);
}
function scnSetFiles(files, cur = 0) {
  SCN.files = files.map(f => ({ name: f.name, text: f.text, lines: f.text.split("\n").length }));
  SCN.cur = Math.min(cur, SCN.files.length - 1);
  edS.setCur(null); edS.value = SCN.files[SCN.cur].text;
  renderFileBar();
}
function scnSave() {
  const f = SCN.files[SCN.cur]; f.text = edS.value; f.lines = f.text.split("\n").length;
  store.set(SCN_KEY, JSON.stringify(SCN.files.map(x => ({ name: x.name, text: x.text }))));
}
function scnMulti() { return SCN.files.length > 1; }
// 並び順：# シナリオ に書いた順。書いていないファイルは、その後ろに名前の順で
function scnOrdered() {
  const byName = new Map(SCN.files.map((f, i) => [f.name, i])), seen = new Set(), out = [];
  for (const o of (cfg && cfg.scenarioOrder) || []) { const i = byName.get(o.name); if (i != null && !seen.has(i)) { seen.add(i); out.push(i); } }
  const rest = SCN.files.map((f, i) => i).filter(i => !seen.has(i)).sort((a, b) => SCN.files[a].name.localeCompare(SCN.files[b].name, "ja", { numeric: true }));
  return [...out, ...rest];
}
function scnMap() {
  let start = 1;
  return scnOrdered().map(fi => { const f = SCN.files[fi], m = { fi, name: f.name, start, lines: f.lines }; start += f.lines; return m; });
}
function scnText() { scnSave(); return scnOrdered().map(fi => SCN.files[fi].text).join("\n"); }
function scnLoc(gl) {
  const map = scnMap();
  for (const m of map) if (gl < m.start + m.lines) return { fi: m.fi, name: m.name, line: Math.max(1, gl - m.start + 1) };
  const l = map[map.length - 1]; return { fi: l.fi, name: l.name, line: l.lines };
}
function scnGlobal(fi, line) { const m = scnMap().find(x => x.fi === fi); return m ? m.start + line - 1 : line; }
function lineName(gl) { const l = scnLoc(gl); return `${l.name}:${l.line}`; }           // 「ファイル名:行」
function lineShort(gl) { return scnMulti() ? lineName(gl) : `${gl}行`; }                // 1ファイルなら「12行」
function lineNum(gl) { return scnMulti() ? lineName(gl) : gl; }                         // 表の「行」の欄
function scnCaret() { return scnGlobal(SCN.cur, edS.caretLine()); }
function scnSetCur(gl) {
  if (gl == null) return edS.setCur(null);
  const l = scnLoc(gl); edS.setCur(l.fi === SCN.cur ? l.line : null);
}
function scnSelect(fi, keepFind) {
  if (fi === SCN.cur || !SCN.files[fi]) return;
  scnSave(); SCN.cur = fi; edS.setCur(null); edS.value = SCN.files[fi].text; edS.ta.scrollTop = 0;
  renderFileBar(); acClose();
  if (!$("#findBar").hidden && FIND.ed === edS) { if (keepFind) renderMarks(); else findRefresh(false); }
  updateStatus();
  if (player.pos) scnSetCur(player.pos.line);
}
// 全体の行へ移る（必要ならファイルを切り替える）
function gotoLine(gl) { const l = scnLoc(gl); showTab("scenario"); scnSelect(l.fi); edS.goLine(l.line); }

// 全体の行の番号で、行を書き換える（ボイス ID の付与などに使う）。fn(全体の行, 行の文字列) → 新しい文字列
function scnEditLines(lines, fn) {
  const byFile = new Map();
  for (const gl of lines) { const l = scnLoc(gl); if (!byFile.has(l.fi)) byFile.set(l.fi, []); byFile.get(l.fi).push([gl, l.line]); }
  scnSave();
  for (const [fi, list] of byFile) {
    const arr = SCN.files[fi].text.split("\n");
    for (const [gl, ln] of list) arr[ln - 1] = fn(gl, arr[ln - 1]);
    scnWrite(fi, arr.join("\n"));
  }
}
// ファイルの中身を書き換える（今のファイルは入力として、ほかは直接）
function scnWrite(fi, text) {
  if (fi === SCN.cur) { edS.value = text; edS.ta.dispatchEvent(new Event("input")); return; }
  const f = SCN.files[fi]; f.text = text; f.lines = text.split("\n").length;
  scnSave(); if (typeof markDirty === "function") markDirty("scenario", f.name);
  clearTimeout(timer); timer = setTimeout(compile, 300);
}
// ファイルの境目：ファイルの最後で止まらずに、次のファイルへ続くか
function scnFallThrough() {
  const map = scnMap(), out = [];
  map.forEach((m, k) => {
    if (k === map.length - 1) return;
    const end = m.start + m.lines - 1;
    const nodes = prog.nodes.filter(n => n.line >= m.start && n.line <= end);
    const last = nodes[nodes.length - 1];
    const stops = last && last.type === "cmd" && (last.name === "jump" || last.name === "end");
    out.push({ from: m.name, to: map[k + 1].name, fi: m.fi, continues: !stops, empty: !nodes.length });
  });
  return out;
}
// # シナリオ と実際のファイルの食い違い
function scnProblems() {
  const P = [], names = new Set(SCN.files.map(f => f.name)), listed = new Set();
  for (const o of cfg.scenarioOrder) {
    if (!names.has(o.name)) P.push({ file: "config", line: o.line, level: "error", msg: `# シナリオ の「${o.name}」というファイルがありません` });
    else if (listed.has(o.name)) P.push({ file: "config", line: o.line, level: "warn", msg: `「${o.name}」が # シナリオ に2回書かれています（最初の位置を使います）` });
    listed.add(o.name);
  }
  if (cfg.scenarioOrder.length) for (const f of SCN.files) if (!listed.has(f.name))
    P.push({ file: "config", line: cfg.scenarioSection, level: "warn", msg: `「${f.name}」が # シナリオ にありません（最後につなげます）` });
  return P;
}

// ---------- ファイルの一覧（追加・名前の変更・削除） ----------
function renderFileBar() {
  const sel = $("#scnFile"); if (!sel) return;
  const order = scnOrdered();
  sel.innerHTML = order.map(fi => `<option value="${fi}"${fi === SCN.cur ? " selected" : ""}>${esc(SCN.files[fi].name)}</option>`).join("");
  $("#scnDel").disabled = !scnMulti();
  $("#tab-scenario").textContent = SCN.files[SCN.cur].name;
  // 1つのファイルが長いと、入力欄そのものが重くなる（ブラウザの入力欄の限界）。分けると軽くなる
  const n = SCN.files[SCN.cur].lines, long = $("#scnLong");
  long.hidden = n < 3000;
  long.textContent = `${n.toLocaleString()}行`;
  long.title = "長いファイルは入力が重くなることがあります。章ごとなどに分けると軽くなります（「＋ 追加」で新しいファイルを作り、切り取って貼り付けます）";
}
function validName(name, except) {
  name = name.trim().replace(/[\\/:*?"<>|]/g, "_");
  if (!name) return { error: "ファイル名を入れてください" };
  if (!/\.md$/i.test(name)) name += ".md";
  if (SCN.files.some((f, i) => i !== except && f.name === name)) return { error: `「${name}」はもうあります` };
  return { name };
}
let fileForm = null; // { mode: "add" | "rename" }
function openFileForm(mode) {
  fileForm = { mode };
  const inp = $("#scnName");
  $("#scnForm").hidden = false;
  inp.value = mode === "rename" ? SCN.files[SCN.cur].name : nextFileName();
  inp.focus(); inp.setSelectionRange(0, inp.value.replace(/\.md$/i, "").length);
}
function nextFileName() {
  const nums = SCN.files.map(f => +((f.name.match(/^(\d+)/) || [])[1] || 0));
  const n = Math.max(SCN.files.length, ...nums) + 1;
  return `${String(n).padStart(2, "0")}_新しい章.md`;
}
function closeFileForm() { fileForm = null; $("#scnForm").hidden = true; }
async function submitFileForm() {
  if (!fileForm) return;
  const v = validName($("#scnName").value, fileForm.mode === "rename" ? SCN.cur : -1);
  if (v.error) { notify(v.error, "err"); return; }
  const mode = fileForm.mode; closeFileForm();
  scnSave();
  if (mode === "add") {
    SCN.files.push({ name: v.name, text: "", lines: 1 });
    const fi = SCN.files.length - 1;
    syncScenarioOrder({ add: v.name });
    if (typeof projFileAdded === "function") await projFileAdded(v.name);
    scnSave(); compile(); scnSelect(fi); edS.ta.focus();
    notify(`「${v.name}」を追加しました。つなげる順番は config.md の # シナリオ で変えられます。`);
  } else {
    const old = SCN.files[SCN.cur].name; if (old === v.name) return;
    SCN.files[SCN.cur].name = v.name;
    syncScenarioOrder({ rename: [old, v.name] });
    if (typeof projFileRenamed === "function") await projFileRenamed(old, v.name);
    scnSave(); renderFileBar(); compile();
    notify(`「${old}」を「${v.name}」に変えました。`);
  }
}
let delArmed = false;
async function deleteCurrentFile(btn) {
  if (!scnMulti()) return;
  const name = SCN.files[SCN.cur].name;
  if (!delArmed) { delArmed = true; btn.textContent = "もう一度押すと削除"; setTimeout(() => { delArmed = false; btn.textContent = "削除"; }, 3000); return; }
  delArmed = false; btn.textContent = "削除";
  const fi = SCN.cur;
  SCN.files.splice(fi, 1);
  SCN.cur = -1; scnSelectAfterDelete();
  syncScenarioOrder({ remove: name });
  if (typeof projFileRemoved === "function") await projFileRemoved(name);
  scnSave(); compile();
  notify(`「${name}」を削除しました。`);
}
function scnSelectAfterDelete() { const fi = scnOrdered()[0]; SCN.cur = fi; edS.setCur(null); edS.value = SCN.files[fi].text; renderFileBar(); }
// config.md の # シナリオ を、ファイルの追加・名前の変更・削除に合わせて書き換える。
// 見出しがなく、ファイルが2つ以上になったら、今の順番で見出しを作る
function syncScenarioOrder(op) {
  const cf = parseConfig(edC.value), lines = edC.value.split("\n");
  if (cf.scenarioSection == null) {
    if (SCN.files.length < 2) return;
    const prevOrder = SCN.files.map(f => f.name).filter(n => n !== op.add).sort((a, b) => a.localeCompare(b, "ja", { numeric: true }));
    const names = op.add ? [...prevOrder, op.add] : prevOrder;
    const text = edC.value.replace(/\s*$/, "") + `\n\n# シナリオ\n<!-- つなげる順にファイルを並べます -->\n${names.map(n => `- ${n}`).join("\n")}\n`;
    edC.value = text;
  } else {
    const items = cf.scenarioOrder;
    if (op.add) {
      const after = items.length ? items[items.length - 1].line : cf.scenarioSection;
      lines.splice(after, 0, `- ${op.add}`);
    } else if (op.rename) {
      for (const it of items) if (it.name === op.rename[0]) lines[it.line - 1] = lines[it.line - 1].replace(op.rename[0], op.rename[1]);
    } else if (op.remove) {
      for (const it of [...items].reverse()) if (it.name === op.remove) lines.splice(it.line - 1, 1);
    }
    edC.value = lines.join("\n");
  }
  edC.ta.dispatchEvent(new Event("input"));
}
$("#scnFile").addEventListener("change", e => scnSelect(+e.target.value));
$("#scnAdd").addEventListener("click", () => openFileForm("add"));
$("#scnRename").addEventListener("click", () => openFileForm("rename"));
$("#scnDel").addEventListener("click", e => deleteCurrentFile(e.currentTarget));
$("#scnOk").addEventListener("click", submitFileForm);
$("#scnCancel").addEventListener("click", closeFileForm);
$("#scnName").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); submitFileForm(); }
  if (e.key === "Escape") { e.preventDefault(); closeFileForm(); }
});
scnLoad();
