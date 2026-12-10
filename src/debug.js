
// ---------- デバッグパネル（エンジンの「観察される口」につなぐだけ） ----------
const STATE_JA = { idle: "停止中", running: "実行中", typing: "文字表示中", click: "クリック待ち", choice: "選択肢", loading: "素材待ち", end: "おわり", screen: "画面", video: "動画", input: "名前入力" };
const POS_JA = { left: "左", center: "中央", right: "右" };
let dockTab = "problems";
// デバッグパネルが観察する相手。エディタのプレビューか、読み込んだリリース版
const editorTarget = {
  name: "プレビュー",
  get player() { return player; },
  get prog() { return prog; },
  get cfg() { return cfg; },
  jump(l) { compile(); player.start(prog, cfg, prog.labels[l]); lastStartLine = prog.labelLines[l] || 1; },
  clearCache() { editorRes.clear(); play(lastStartLine, false); },
  replay(rec) { compile(); player.replay(rec, prog, cfg); },
  meta() { return { title: cfg.settings.title || "", source: "editor" }; },
};
let dbgTarget = editorTarget, dbgUnsub = null;
function setDebugTarget(t) {
  if (dbgUnsub) dbgUnsub();
  dbgTarget = t;
  const k = +($("#dbgSpeed [aria-pressed=true]") || { dataset: { k: 1 } }).dataset.k;
  t.player.setTimeScale(k); t.player.setAuto($("#dbgAuto").checked);
  dbgUnsub = t.player.on(() => {
    if (dbgRaf) return;
    dbgRaf = requestAnimationFrame(() => { dbgRaf = 0; renderDebug(); renderLog(false); });
  });
  fillLabels(); renderDebug(); renderLog(true);
}
// 高さの低い画面では、チェック・デバッグ欄はタブだけ出しておき、タブを押すと開く（同じタブをもう一度押すと閉じる）
const shortScreen = matchMedia("(max-height: 560px)");
function showDock(t, fromTab) {
  if (fromTab && shortScreen.matches) {
    const dock = $("#dock");
    dock.classList.toggle("open", !(dock.classList.contains("open") && dockTab === t));
  }
  dockTab = t;
  for (const k of ["problems", "debug"]) $("#dtab-" + k).setAttribute("aria-selected", String(k === t));
  $("#problems").hidden = t !== "problems";
  $("#debug").hidden = t !== "debug";
  $("#dock").classList.toggle("wide", t === "debug");
  store.set("hagoromo.dock", t);
  if (t === "debug") { renderDebug(); renderLog(true); }
}
$("#dtab-problems").addEventListener("click", () => showDock("problems", true));
$("#dtab-debug").addEventListener("click", () => showDock("debug", true));

function fillLabels() {
  const sel = $("#dbgLabel"), cur = sel.value, pg = dbgTarget.prog;
  if (!pg) return;
  const names = Object.keys(pg.labels).sort((a, b) => pg.labels[a] - pg.labels[b]);
  sel.innerHTML = names.length ? names.map(n => `<option>${esc(n)}</option>`).join("") : `<option value="">（ラベルなし）</option>`;
  if (names.includes(cur)) sel.value = cur;
}
const lineLink = line => line ? `<button type="button" class="ln2" data-line="${line}">${esc(lineName(line))}</button>` : "";
function bindLineLinks(root) {
  root.querySelectorAll("[data-line]").forEach(b => b.addEventListener("click", () => {
    gotoLine(+b.dataset.line);
    if (rel && !rel.sameText) notify("エディタの内容は書き出し時と違うため、行がずれている可能性があります。");
  }));
}

function renderDebug() {
  if (dockTab !== "debug") return;
  const s = dbgTarget.player.snapshot();
  const charas = s.charas.length ? s.charas.map(c => `${esc(c.name)}（${esc(c.face || "—")}・${POS_JA[c.pos] || c.pos}）`).join("、") : "なし";
  $("#dbgState").innerHTML = `
    <dt>状態</dt><dd><span class="st ${s.state}">${STATE_JA[s.state] || s.state}</span>${s.replaying ? ' <span class="st loading">記録から再現中</span>' : ""}</dd>
    <dt>位置</dt><dd>${s.label ? `# ${esc(s.label)}　` : ""}${lineLink(s.line) || "—"}</dd>
    <dt>背景</dt><dd>${s.bg ? esc(s.bg) : "なし"}</dd>
    <dt>立ち絵</dt><dd>${charas}</dd>
    <dt>BGM</dt><dd>${s.bgm ? esc(s.bgm) : "なし"}${s.seLoops && s.seLoops.length ? `　<span class="sub" style="display:inline">ループ中の効果音: ${s.seLoops.map(esc).join("、")}</span>` : ""}</dd>
    <dt>レイヤー</dt><dd>${s.layers && s.layers.length ? s.layers.map(esc).join("、") : "なし"}</dd>`;
  bindLineLinks($("#dbgState"));
  renderVars(s.vars);
  if (typeof renderFlags === "function") renderFlags();
  const a = s.assets;
  if (a) {
    const total = a.done + a.loading.length + a.queued.length + a.missing || 1;
    const pct = n => (n / total * 100).toFixed(1) + "%";
    $("#dbgAssets").innerHTML = `
      <div class="abar" aria-hidden="true"><i class="d" style="width:${pct(a.done)}"></i><i class="l" style="width:${pct(a.loading.length)}"></i><i class="m" style="width:${pct(a.missing)}"></i></div>
      <div class="anums"><span>読み込み済み <b>${a.done}</b></span><span>読み込み中 <b>${a.loading.length}</b></span><span>先読み待ち <b>${a.queued.length}</b></span><span>ファイルなし <b>${a.missing}</b></span></div>
      <ul class="aq">${a.loading.slice(0, 3).map(p => `<li class="now">↓ ${esc(p)}</li>`).join("")}${a.queued.slice(0, 4).map(p => `<li>… ${esc(p)}</li>`).join("")}</ul>`;
  }
}

// 変数の一覧。入力中は描き直さない（打っている途中の値を消さないように）
// シナリオと config.md の条件で使っている、ブラウザに残る変数（共通.・通過.・見た.）。まだ値がなくても一覧に出す
function referencedGlobals() {
  const out = new Set(), pg = dbgTarget.prog, cf = dbgTarget.cfg;
  const add = e => { for (const v of exprVars(e)) if (isGlobalVar(v)) out.add(v); };
  if (pg) for (const n of pg.nodes) {
    if (n.expr) add(n.expr);
    if (n.type === "choice") n.options.forEach(o => o.cond && add(o.cond));
  }
  if (cf) for (const sc of Object.values(cf.screens || {})) for (const it of sc.items) if (it.cond) add(it.cond);
  return out;
}
// 「はい・いいえ」の変数を見分ける：通過.・見た. は記録で true になる。ほかは、条件でそのまま使う（もし 共通.クリア）、
// ! かつ または でつなぐ、true/false と比べる、true/false を入れる、のどれかをしている変数
function boolVars() {
  const out = new Set(), pg = dbgTarget.prog, cf = dbgTarget.cfg;
  const isLitBool = e => e && e.k === "lit" && typeof e.v === "boolean";
  const walk = (e, asBool) => {
    if (!e) return;
    if (e.k === "var") { if (asBool) out.add(e.n); return; }
    if (e.k === "un") return walk(e.a, e.op === "!");
    if (e.k === "bin") {
      if (e.op === "&&" || e.op === "||") { walk(e.a, true); walk(e.b, true); return; }
      if ((e.op === "==" || e.op === "!=") && (isLitBool(e.a) || isLitBool(e.b))) { walk(e.a, true); walk(e.b, true); return; }
      walk(e.a, false); walk(e.b, false);
    }
  };
  if (pg) for (const n of pg.nodes) {
    if ((n.name === "if" || n.name === "elseif") && n.expr) walk(n.expr, true);
    if (n.name === "set" && n.expr && isLitBool(n.expr) && n.op === "=") out.add(n.var);
    if (n.type === "choice") n.options.forEach(o => o.cond && walk(o.cond, true));
  }
  if (cf) for (const sc of Object.values(cf.screens || {})) for (const it of sc.items) {
    if (it.cond) walk(it.cond, true);
    for (const a of it.inline || []) if (a.type === "set" && a.cmd.expr && isLitBool(a.cmd.expr) && a.cmd.op === "=") out.add(a.cmd.var);
  }
  return out;
}
function renderVars(vars) {
  const box = $("#dbgVars");
  if (box.contains(document.activeElement)) return;
  const unset = [...referencedGlobals()].filter(n => !hasVar(vars, n));
  const names = [...Object.keys(vars), ...unset].sort();
  if (!names.length) { box.innerHTML = '<p class="sub">まだ変数はありません。</p>'; return; }
  // はい・いいえ の変数は選ぶだけにする（未設定・true・false）。それ以外は値を打つ
  const bools = boolVars();
  const isBool = n => /^(通過|見た)\./.test(n) || bools.has(n) || typeof vars[n] === "boolean";
  const cell = n => {
    const label = `aria-label="${esc(n)} の値"`;
    if (isBool(n)) {
      const cur = !hasVar(vars, n) ? "" : vars[n] === true ? "true" : vars[n] === false ? "false" : "other";
      return `<select data-var="${esc(n)}" ${label}><option value=""${cur === "" ? " selected" : ""}>未設定</option><option value="true"${cur === "true" ? " selected" : ""}>true</option><option value="false"${cur === "false" ? " selected" : ""}>false</option>${cur === "other" ? `<option value="other" selected>${esc(fmtVal(vars[n]))}</option>` : ""}</select>`;
    }
    return `<input data-var="${esc(n)}" value="${hasVar(vars, n) ? esc(fmtVal(vars[n])) : ""}" placeholder="${hasVar(vars, n) ? "" : "未設定"}" ${label} autocomplete="off">`;
  };
  box.innerHTML = `<table class="vtable">${names.map(n => `<tr><td>${esc(n)}${isGlobalVar(n) ? ' <span class="sub" style="display:inline">ブラウザに残る</span>' : ""}</td><td>${cell(n)}</td></tr>`).join("")}</table>`;
  box.querySelectorAll("select[data-var]").forEach(sel => sel.addEventListener("change", () => {
    const n = sel.dataset.var;
    if (sel.value === "") { if (dbgTarget.player.unsetVar) dbgTarget.player.unsetVar(n); else dbgTarget.player.setVar(n, false); } // 古い版のゲームには unsetVar がない
    else if (sel.value !== "other") dbgTarget.player.setVar(n, sel.value === "true");
    sel.blur();
  }));
  box.querySelectorAll("input[data-var]").forEach(inp => {
    inp.addEventListener("change", () => { dbgTarget.player.setVar(inp.dataset.var, parseVal(inp.value)); inp.blur(); });
    inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); });
  });
}
// 入力された値を、数・true/false・文字列のどれかとして読む
function parseVal(t) {
  const v = toHalf(String(t).trim());
  if (/^-?\d+(\.\d+)?$/.test(v)) return parseFloat(v);
  if (/^(true|真)$/i.test(v)) return true;
  if (/^(false|偽)$/i.test(v)) return false;
  const q = String(t).trim().match(/^(?:"(.*)"|「(.*)」)$/);
  return q ? (q[1] ?? q[2]) : String(t).trim();
}

function fmtTime(t) {
  const d = new Date(t);
  return d.toTimeString().slice(0, 8) + "." + String(d.getMilliseconds()).padStart(3, "0").slice(0, 1);
}
const ASSET_JA = { request: "要求", done: "完了", missing: "ファイルなし", retry: "再試行", "give-up": "先読み中断", clear: "キャッシュ消去" };
function describe(ev) {
  switch (ev.type) {
    case "start": return { ty: "開始", msg: (ev.label ? `# ${ev.label} から再生` : "再生開始") + (ev.unreachable ? "（冒頭から辿り着けない位置のため、状態は上から順に再現）" : ""), cls: ev.unreachable ? "start warn" : "start" };
    case "say": return { ty: "表示", msg: (ev.speaker ? ev.speaker + " " : "") + ev.text };
    case "cmd": return { ty: "命令", msg: "@" + ev.text };
    case "choice": return { ty: "選択肢", msg: ev.options.join(" / ") };
    case "chosen": return { ty: "選択", msg: `「${ev.text}」→ ${ev.target || "次の行"}` };
    case "jump": return { ty: "移動", msg: "→ " + ev.to };
    case "end": return { ty: "終了", msg: "おわり" };
    case "error": return { ty: "エラー", msg: ev.msg, cls: "error" };
    case "timer": return ev.phase === "start" ? { ty: "タイマー", msg: `${(ev.ms / 1000).toFixed(1)}秒 → ${ev.to}` } : { ty: "タイマー", msg: `時間切れ → ${ev.to}`, cls: "warn" };
    case "recall": return ev.phase === "start" ? { ty: "回想", msg: `# ${ev.label} を再生`, cls: "start" } : { ty: "回想", msg: "回想を終えて画面に戻る" };
    case "screen": return { ty: "画面", msg: `「${ev.name}」を表示` };
    case "screen-pick": return { ty: "画面", msg: `「${ev.name}」で「${ev.text}」を選択` };
    case "var": return { ty: "変数", msg: `${ev.name}: ${ev.from === undefined ? "なし" : fmtVal(ev.from)} → ${fmtVal(ev.to)}${ev.by ? `（${ev.by}から変更）` : ""}` };
    case "cond": return { ty: "条件", msg: `${ev.text} → ${ev.result ? "成立" : "不成立"}` };
    case "replay":
      if (ev.phase === "start") return { ty: "再現", msg: `記録から再現を開始（選択 ${ev.n}回）`, cls: "start" };
      if (ev.phase === "mismatch") return { ty: "再現", msg: `記録の選択「${ev.want}」がこの選択肢にないため、再現を止めました`, cls: "warn" };
      if (ev.phase === "end" && ev.reason === "reached") return { ty: "再現", msg: "記録の位置に着きました。ここから操作できます" + (ev.diff && ev.diff.length ? `。変数が記録と違います: ${ev.diff.join("、")}` : ""), cls: ev.diff && ev.diff.length ? "warn" : "" };
      if (ev.phase === "end" && ev.reason === "cancel") return { ty: "再現", msg: "再現を中止しました" };
      return { ty: "再現", msg: "再現を止めました" };
    case "wait": return { ty: "素材待ち", msg: ev.path, cls: "warn" };
    case "ready": return { ty: "素材", msg: `${ev.path}（${ev.ms}ms 待った）`, cls: ev.ok ? "" : "warn" };
    case "asset": {
      const t = ASSET_JA[ev.kind] || ev.kind;
      if (ev.kind === "retry") return { ty: "素材", msg: `${t} ${ev.attempt}回目: ${ev.path}（${ev.error}）`, cls: "warn" };
      if (ev.kind === "give-up") return { ty: "素材", msg: `${t}: ${ev.path}`, cls: "warn" };
      if (ev.kind === "missing") return { ty: "素材", msg: `${t}: ${ev.path}`, cls: "warn" };
      return { ty: "素材", msg: `${t}: ${ev.path || ""}` };
    }
  }
  return { ty: ev.type, msg: "" };
}
const isAssetEv = ev => ev.type === "asset" || ev.type === "wait" || ev.type === "ready";
function visibleLog() {
  const showAssets = $("#dbgAssetLog").checked;
  return dbgTarget.player.log.filter(ev => showAssets || !isAssetEv(ev));
}
function renderLog(force) {
  if (dockTab !== "debug") return;
  const ol = $("#dbgLog");
  const atBottom = force || ol.scrollTop + ol.clientHeight >= ol.scrollHeight - 8;
  const items = visibleLog().slice(-200);
  ol.innerHTML = items.length ? items.map(ev => {
    const d = describe(ev);
    return `<li class="${d.cls || ""}"><span class="tm">${fmtTime(ev.time)}</span><span class="ty">${esc(d.ty)}</span><span class="msg2">${esc(d.msg)}</span>${lineLink(ev.line)}</li>`;
  }).join("") : `<li class="empty">まだ記録はありません。</li>`;
  bindLineLinks(ol);
  if (atBottom) ol.scrollTop = ol.scrollHeight;
}
let dbgRaf = 0;

$("#dbgJump").addEventListener("click", () => {
  const l = $("#dbgLabel").value;
  if (l) dbgTarget.jump(l);
});
$("#dbgSpeed").addEventListener("click", e => {
  const b = e.target.closest("button[data-k]"); if (!b) return;
  dbgTarget.player.setTimeScale(+b.dataset.k);
  $("#dbgSpeed").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
});
$("#dbgAuto").addEventListener("change", e => dbgTarget.player.setAuto(e.target.checked));
$("#dbgNet").addEventListener("change", e => { netMode = e.target.value; renderDebug(); });
$("#dbgClear").addEventListener("click", () => dbgTarget.clearCache());
$("#dbgForget").addEventListener("click", () => {
  const t = ((dbgTarget.prog && cfg.settings.title) || "") + "|";
  try { localStorage.removeItem("hagoromo.read." + t); localStorage.removeItem("hagoromo.global." + t); } catch {}
  store.set(bulkKey(), ""); renderBulkUndo(); // 一括で変える前の状態も、もう戻さない
  notify("既読と共通変数を消しました。次に再生したときから反映されます。");
});
$("#dbgAssetLog").addEventListener("change", () => renderLog(true));
$("#dbgAddVar").addEventListener("submit", e => {
  e.preventDefault();
  const name = toHalf($("#dbgNewName").value.trim());
  if (!name) return;
  if (!RE_VARNAME.test(name) || /^\d/.test(name)) { notify(`「${name}」は変数名に使えません。`, "err"); return; }
  dbgTarget.player.setVar(name, parseVal($("#dbgNewVal").value));
  $("#dbgNewName").value = ""; $("#dbgNewVal").value = "";
  renderDebug();
});

// ---- 不具合報告の記録 ----
function parseRecord(text) {
  const i = text.indexOf("{"), j = text.lastIndexOf("}");
  if (i < 0 || j < i) throw new Error("記録の形式ではありません。コピーした内容をそのまま貼り付けてください。");
  let r;
  try { r = JSON.parse(text.slice(i, j + 1)); } catch { throw new Error("記録を読めませんでした。途中で切れていないか確認してください。"); }
  if (!r || r.kind !== "hagoromo-report") throw new Error("Hagoromo の記録ではないようです。");
  if (r.format !== HAGOROMO_FORMAT) throw new Error("この記録は別の版の Hagoromo で作られたため再現できません。");
  if (!Array.isArray(r.choices)) throw new Error("記録に選択の履歴がありません。");
  return r;
}
const fmtWhen = iso => iso ? new Date(iso).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" }) : "";
$("#dbgReplay").addEventListener("click", () => {
  const info = $("#dbgReplayInfo");
  let r;
  try { r = parseRecord($("#dbgReplayText").value); } catch (e) { info.textContent = e.message; info.className = "sub warn"; return; }
  const notes = [];
  notes.push(`${r.title || "（タイトルなし）"}${r.exportedAt ? `・${fmtWhen(r.exportedAt)} 書き出し版` : "・エディタでの記録"}・選択 ${r.choices.length}回・最後の位置 ${r.pos && r.pos.line ? lineName(r.pos.line) : "不明"}`);
  let warn = false;
  if (rel && dbgTarget === relTarget) {
    if (r.exportedAt !== rel.data.exportedAt) { notes.push("読み込んだリリース版とは別の書き出しの記録です。内容が違うと途中でずれることがあります。"); warn = true; }
  } else if (r.exportedAt) { notes.push("書き出し版の記録を、エディタの今の内容で再現します。内容が違うと途中でずれることがあります。"); warn = true; }
  info.textContent = notes.join(" ");
  info.className = "sub" + (warn ? " warn" : "");
  dbgTarget.replay(r);
  showDock("debug");
});
$("#dbgReport").addEventListener("click", () => {
  const r = dbgTarget.player.report(dbgTarget.meta());
  const text = "Hagoromo 不具合報告用の記録\n" + JSON.stringify(r);
  $("#dbgReplayText").value = text;
  try { navigator.clipboard.writeText(text).then(() => notify("今の状態の記録をコピーしました。"), () => notify("記録を下の欄に入れました。そこからコピーしてください。")); }
  catch { notify("記録を下の欄に入れました。そこからコピーしてください。"); }
});
$("#dbgClearLog").addEventListener("click", () => { dbgTarget.player.log.length = 0; renderLog(true); });
$("#dbgCopy").addEventListener("click", () => {
  const text = visibleLog().map(ev => { const d = describe(ev); return `${fmtTime(ev.time)}\t${d.ty}\t${d.msg}${ev.line ? `\t${lineName(ev.line)}` : ""}`; }).join("\n");
  const done = () => notify(`ログを ${visibleLog().length}件 コピーしました。`);
  try {
    navigator.clipboard.writeText(text).then(done, () => notify("コピーできませんでした。ログの部分を選択してコピーしてください。", "err"));
  } catch { notify("コピーできませんでした。ログの部分を選択してコピーしてください。", "err"); }
});
let rel = null; // 読み込んだリリース版（release.js）
setDebugTarget(editorTarget);
showDock(store.get("hagoromo.dock") === "debug" ? "debug" : "problems");

// ---------- 閲覧フラグの一括切り替え（CG モードや回想の確認用） ----------
// 見た.（# CG の全部）と 通過.（ラベルの全部）をまとめて変える。最初に変えたときの状態を覚えておき、
// 「一括で変える前に戻す」で元に戻せる（ブラウザに残る変数なので、確認のあとに戻すため）
const bulkKey = () => "hagoromo.flagBackup." + ((dbgTarget.cfg && dbgTarget.cfg.settings.title) || "") + "|";
function flagNames(kind) {
  const cf = dbgTarget.cfg, pg = dbgTarget.prog;
  if (kind === "cg") return Object.keys((cf && cf.cg) || {}).map(n => "見た." + n);
  return Object.keys((pg && pg.labels) || {}).map(l => "通過." + l);
}
// 一括でも1つずつでも、最初に変えるときだけ 見た.・通過. の今の値を覚える（何度変えても、最初の状態に戻せる）
function backupFlags() {
  if (store.get(bulkKey())) return;
  const p = dbgTarget.player, snap = {};
  for (const n of [...flagNames("cg"), ...flagNames("pass")]) snap[n] = hasVar(p.vars, n) ? p.vars[n] : null;
  store.set(bulkKey(), JSON.stringify(snap));
}
// 閲覧フラグを1つずつ：# CG の CG と、すべてのラベル。回想の始まりのラベルには回想の名前を添える
function renderFlags() {
  const box = $("#dbgFlagList");
  if (!$("#dbgFlags").open || box.contains(document.activeElement) && document.activeElement.type !== "checkbox") return;
  const vars = dbgTarget.player.vars || {}, cf = dbgTarget.cfg || {}, q = $("#dbgFlagFilter").value.trim().toLowerCase();
  const recallOf = {}; for (const r of cf.recalls || []) (recallOf[r.label] = recallOf[r.label] || []).push(r.name);
  const group = (title, kind, rows) => {
    const shown = rows.filter(r => !q || (r.name + " " + (r.note || "")).toLowerCase().includes(q));
    const on = rows.filter(r => vars[r.v] === true).length;
    return `<div class="flaggroup"><span class="sub">${title}（${on} / ${rows.length}）</span>${shown.length ? `<ul>${shown.map(r =>
      `<li><label><input type="checkbox" data-flag="${esc(r.v)}"${vars[r.v] === true ? " checked" : ""}> ${esc(r.name)}${r.note ? ` <span class="sub" style="display:inline">${esc(r.note)}</span>` : ""}</label></li>`).join("")}</ul>` : `<p class="sub">${rows.length ? "当てはまるものはありません。" : kind === "cg" ? "# CG に登録した CG がありません。" : "ラベルがありません。"}</p>`}</div>`;
  };
  box.innerHTML = group("CG（見た.）", "cg", flagNames("cg").map(v => ({ v, name: v.slice(3) })))
    + group("ラベル（通過.）", "pass", flagNames("pass").map(v => ({ v, name: v.slice(3), note: recallOf[v.slice(3)] ? "回想: " + recallOf[v.slice(3)].join("・") : "" })));
  box.querySelectorAll("input[data-flag]").forEach(c => c.addEventListener("change", () => {
    const p = dbgTarget.player, n = c.dataset.flag;
    backupFlags();
    if (c.checked) p.setVar(n, true); else if (p.unsetVar) p.unsetVar(n); else p.setVar(n, false);
    renderBulkUndo(); renderDebug();
  }));
}
$("#dbgFlags").addEventListener("toggle", () => renderFlags());
$("#dbgFlagFilter").addEventListener("input", () => renderFlags());
function renderBulkUndo() { $("#dbgBulkUndo").hidden = !store.get(bulkKey()); }
function bulkFlags(kind, on) {
  const p = dbgTarget.player, names = flagNames(kind);
  if (!names.length) { notify(kind === "cg" ? "# CG に登録した CG がありません。" : "ラベルがありません。"); return; }
  backupFlags();
  const map = {}; for (const n of names) map[n] = on ? true : undefined;
  if (p.setVars) p.setVars(map); else for (const n of names) on ? p.setVar(n, true) : (p.unsetVar ? p.unsetVar(n) : p.setVar(n, false));
  renderBulkUndo(); renderDebug();
  notify(`${kind === "cg" ? "CG" : "ラベル"} ${names.length}件を${on ? (kind === "cg" ? "見たこと" : "通過したこと") : "未設定"}にしました。「閲覧フラグを変える前に戻す」で元に戻せます。`);
}
document.querySelectorAll("[data-bulk]").forEach(b => b.addEventListener("click", () => {
  const [kind, mode] = b.dataset.bulk.split("-");
  bulkFlags(kind, mode === "on");
}));
$("#dbgBulkUndo").addEventListener("click", () => {
  let snap = null; try { snap = JSON.parse(store.get(bulkKey())); } catch {}
  if (!snap) return renderBulkUndo();
  const p = dbgTarget.player, map = {};
  for (const [n, v] of Object.entries(snap)) map[n] = v === null ? undefined : v;
  if (p.setVars) p.setVars(map); else for (const [n, v] of Object.entries(map)) v === undefined ? (p.unsetVar && p.unsetVar(n)) : p.setVar(n, v);
  store.set(bulkKey(), "");
  renderBulkUndo(); renderDebug();
  notify("閲覧フラグを、変える前の状態に戻しました。");
});
renderBulkUndo();

