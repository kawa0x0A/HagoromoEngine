
// ---------- ボイス：台詞にボイス ID を振る・収録台本を書き出す（エディタ） ----------
function voiceStats() {
  const talk = prog.nodes.filter(n => n.type === "text" && n.speaker);
  const voiced = prog.nodes.filter(n => n.type === "text" && n.voice);
  const missing = voiced.filter(n => !resolveFile(voicePath(cfg, n)));
  return { talk, voiced, missing };
}
function renderVoiceInfo() {
  const box = $("#voiceInfo"); if (!box) return;
  const st = voiceStats();
  box.innerHTML = `<p>台詞 ${st.talk.length}行のうち、ボイスあり ${st.voiced.length}行・ファイルがない ${st.missing.length}行。
    ファイルの場所は <code>${esc(cfg.voice.folder)}ID.${esc(cfg.voice.ext)}</code>（<code>{キャラ}</code> は話している人）。</p>
    <div class="row"><button class="btn sm" id="voiceAssign" type="button">ボイスIDを振る</button>
    <button class="btn sm" id="voiceScript" type="button">収録台本を書き出す（CSV）</button></div>`;
  $("#voiceAssign").addEventListener("click", assignVoiceIds);
  $("#voiceScript").addEventListener("click", exportVoiceScript);
}
// まだ ID のない台詞に、キャラごとに続きの番号（001, 002 …）を付ける
function assignVoiceIds() {
  compile();
  const lines = edS.value.split("\n"), next = {};
  for (const n of prog.nodes) if (n.voice && n.speaker && /^\d+$/.test(n.voice)) next[n.speaker] = Math.max(next[n.speaker] || 0, +n.voice);
  let count = 0;
  for (const n of prog.nodes) {
    if (n.type !== "text" || !n.speaker || n.voice) continue;
    next[n.speaker] = (next[n.speaker] || 0) + 1;
    lines[n.line - 1] = lines[n.line - 1].replace(/\s+$/, "") + `[v ${String(next[n.speaker]).padStart(3, "0")}]`;
    count++;
  }
  if (!count) { notify("ボイス ID のない台詞はありません。"); return; }
  edS.value = lines.join("\n");
  edS.ta.dispatchEvent(new Event("input"));
  notify(`${count}行の台詞にボイス ID を振りました。`);
}
// 収録台本：キャラ・ID・ファイル・台詞・行・ファイルの有無（Excel でも開ける BOM 付き CSV）
async function exportVoiceScript() {
  compile();
  const rows = [["キャラ", "ID", "ファイル", "台詞", "行", "ファイル"]];
  for (const n of prog.nodes) {
    if (n.type !== "text" || !n.voice) continue;
    const text = n.segs.map(s => s.t === "s" ? s.s : s.t === "r" ? `${s.base}（${s.ruby}）` : "").join("").trim();
    const p = voicePath(cfg, n);
    rows.push([n.speaker || "地の文", n.voice, p, text, n.line, resolveFile(p) ? "あり" : "なし"]);
  }
  if (rows.length === 1) { notify("ボイス ID のある台詞がありません。先に「ボイスIDを振る」を押してください。"); return; }
  const cell = c => /[",\r\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c);
  const csv = "﻿" + rows.map(r => r.map(cell).join(",")).join("\r\n");
  const fname = (cfg.settings.title || "novel").replace(/[\\/:*?"<>|\s]+/g, "_") + "_収録台本.csv";
  try {
    const dl = await getDownloads();
    if (dl) await dl.save({ filename: fname, data: csv });
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = fname; document.body.append(a); a.click(); a.remove(); }
    notify(`収録台本を書き出しました：${fname}（${rows.length - 1}行）`);
  } catch (e) {
    if (e && e.code === "declined") notify("保存をキャンセルしました。");
    else notify(`書き出せませんでした（${(e && (e.code || e.message)) || "不明なエラー"}）`, "err");
  }
}
