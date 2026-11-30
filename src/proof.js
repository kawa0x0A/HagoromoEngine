
// ---------- 原稿の表記：ゆれ・約物の使い方を調べる。読み合わせ用の台本を書き出す（エディタ） ----------
// テキストのファイルを保存する（claude.ai では保存の確認、ふつうのブラウザではダウンロード）
async function saveTextFile(fname, data, mime, done) {
  try {
    const dl = await getDownloads();
    if (dl) await dl.save({ filename: fname, data });
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type: mime })); a.download = fname; document.body.append(a); a.click(); a.remove(); }
    notify(done);
  } catch (e) {
    if (e && e.code === "declined") notify("保存をキャンセルしました。");
    else notify(`書き出せませんでした（${(e && (e.code || e.message)) || "不明なエラー"}）`, "err");
  }
}
const fileBase = () => (cfg.settings.title || "novel").replace(/[\\/:*?"<>|\s]+/g, "_");

// 本文として読む部分（台詞・地の文・選択肢の文言）。命令のタグと {変数} は除く
function proseLines() {
  const out = [];
  const plain = segs => segs.map(s => s.t === "s" ? s.s.replace(RE_INTERP, "") : s.t === "r" ? s.base + s.ruby : "[").join(""); // 命令のタグは [ にして、区切りとして扱う
  for (const n of prog.nodes) {
    if (n.type === "text") out.push({ line: n.line, text: plain(n.segs) });
    else if (n.type === "choice") n.options.forEach(o => out.push({ line: o.line, text: String(o.text).replace(RE_INTERP, "") }));
  }
  return out;
}
// 調べる項目。find：見つける正規表現、fix：まとめて置換するときの置換後（検索と置換の欄に入れて、確かめてから置換する）
const PROOF_RULES = [
  { id: "dots", title: "三点リーダ", note: "「……」（2つ続け）にそろえるのが一般的です。",
    kinds: [{ label: "「...」「・・・」", re: /\.{3,}|・{3,}|…\.+|\.+…/g, fix: "……" }, { label: "「…」が奇数個", re: /(?<!…)(?:……)*…(?!…)/g, fix: "$&…" }] },
  { id: "dash", title: "ダッシュ", note: "「――」（2つ続け）にそろえるのが一般的です。",
    kinds: [{ label: "「—」「--」", re: /—+|-{2,}/g, fix: "――" }, { label: "「―」が奇数個", re: /(?<!―)(?:――)*―(?!―)/g, fix: "$&―" }] },
  { id: "space", title: "「！」「？」のあとの空き", note: "文が続くときは、「！」「？」のあとに全角スペースを入れるのが一般的です。",
    kinds: [{ label: "空きがない", re: /[！？]+(?=[^\s　！？!?」』）)\[\]】…―〜～])/g, fix: "$&　" }] },
];
// 混在だけを知らせる項目（どちらかに統一されていればよい）
const PROOF_MIX = [
  { id: "wave", title: "波ダッシュ", a: { label: "〜", re: /〜/g }, b: { label: "～", re: /～/g } },
  { id: "bang", title: "感嘆符・疑問符の全角と半角", a: { label: "全角（！？）", re: /[！？]/g }, b: { label: "半角（!?）", re: /[!?]/g } },
  { id: "num", title: "数字の全角と半角", a: { label: "全角（１２３）", re: /[０-９]/g }, b: { label: "半角（123）", re: /[0-9]/g } },
];
// # 表記 で「なし」にした項目は調べない
const proofOn = id => !cfg.proof || cfg.proof[id] !== false;
function proofIssues() {
  const lines = proseLines(), out = [];
  const hits = re => { const r = []; for (const l of lines) { re.lastIndex = 0; const n = (l.text.match(re) || []).length; if (n) r.push({ line: l.line, n, text: l.text }); } return r; };
  for (const rule of PROOF_RULES.filter(r => proofOn(r.id))) for (const k of rule.kinds) {
    const h = hits(k.re); if (!h.length) continue;
    out.push({ id: rule.id, title: `${rule.title}：${k.label}`, note: rule.note, lines: h, count: h.reduce((a, x) => a + x.n, 0), find: k.re.source, fix: k.fix });
  }
  for (const m of PROOF_MIX.filter(r => proofOn(r.id))) {
    const ha = hits(m.a.re), hb = hits(m.b.re);
    if (!ha.length || !hb.length) continue;
    const na = ha.reduce((a, x) => a + x.n, 0), nb = hb.reduce((a, x) => a + x.n, 0);
    const [few, many, fewH] = na < nb ? [m.a, m.b, ha] : [m.b, m.a, hb];
    const fix = m.id === "wave" ? many.label : null;
    out.push({ id: m.id, title: `${m.title}が混ざっています`, note: `${m.a.label} ${na}か所・${m.b.label} ${nb}か所。少ないほう（${few.label}）の行を並べます。`,
      lines: fewH, count: Math.min(na, nb), find: fix ? few.re.source : null, fix });
  }
  return out;
}
function bindProofToggles(box) {
  box.querySelectorAll("[data-proof]").forEach(c => c.addEventListener("change", () => setProofOption(c.dataset.proof, c.checked)));
}
// config.md の # 表記 に「- 名前: あり/なし」を書く（項目があれば書き換え、なければ足す。見出しがなければ作る）
function setProofOption(id, on) {
  const cf = parseConfig(edC.value), lines = edC.value.split("\n"), text = `- ${PROOF_NAMES[id]}: ${on ? "あり" : "なし"}`;
  if (cf.proofLines[id]) lines[cf.proofLines[id] - 1] = lines[cf.proofLines[id] - 1].replace(/^(\s*).*$/, `$1${text}`);
  else if (cf.proofSection != null) {
    const after = Math.max(cf.proofSection, ...Object.values(cf.proofLines));
    lines.splice(after, 0, text);
  } else {
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    lines.push("", "# 表記", "<!-- 構成タブの「表記のゆれ」で調べる項目。なし にすると調べない -->", text, "");
  }
  edC.value = lines.join("\n");
  edC.ta.dispatchEvent(new Event("input"));
  compile();
}
function renderProof() {
  const box = $("#proofInfo"); if (!box) return;
  const issues = proofIssues();
  // 調べる項目の切り替え（config.md の # 表記 を書き換える）
  const toggles = `<div class="proof-toggles" role="group" aria-label="調べる項目">${Object.entries(PROOF_NAMES).map(([id, name]) =>
    `<label class="toggle sm"><input type="checkbox" data-proof="${id}"${proofOn(id) ? " checked" : ""}> ${esc(name)}</label>`).join("")}</div>`;
  if (!issues.length) { box.innerHTML = toggles + `<p class="sub">表記のゆれは見つかりませんでした。</p>`; bindProofToggles(box); return; }
  box.innerHTML = toggles + issues.map((is, i) => `<div class="proof">
    <div class="row"><b>${esc(is.title)}</b><span class="chip">${is.count}か所</span>${is.find ? `<button type="button" class="btn sm" data-fix="${i}">まとめて置換…</button>` : ""}</div>
    <p class="sub">${esc(is.note)}</p>
    <ul class="flist">${is.lines.slice(0, 8).map(l => `<li><button type="button" class="lbl" data-line="${l.line}">${esc(lineShort(l.line))}</button> ${esc(l.text.length > 40 ? l.text.slice(0, 40) + "…" : l.text)}</li>`).join("")}${is.lines.length > 8 ? `<li class="sub">ほか ${is.lines.length - 8}行</li>` : ""}</ul>
  </div>`).join("");
  box.querySelectorAll(".lbl").forEach(b => b.addEventListener("click", () => gotoLine(+b.dataset.line)));
  bindProofToggles(box);
  box.querySelectorAll("[data-fix]").forEach(b => b.addEventListener("click", () => {
    const is = issues[+b.dataset.fix];
    showTab("scenario");
    $("#findRe").checked = true; $("#findQ").value = is.find; $("#findR").value = is.fix;
    openFind(edS, true);
    notify("検索と置換の欄に入れました。見つかった箇所を確かめてから「すべて置換」を押してください（Ctrl+Z で戻せます）。");
  }));
}

// ---------- 読み合わせ用の台本：台詞と地の文を中心に、演出をト書きにする ----------
function scriptItems() {
  const items = [], segText = segs => segs.map(s => s.t === "s" ? s.s : s.t === "r" ? `${s.base}（${s.ruby}）` : "").join("").trim();
  const dir = t => items.push({ t: "dir", text: t });
  const cmd = c => {
    const a = c.args;
    switch (c.name) {
      case "bg": dir(`背景：${a[0] || ""}`); break;
      case "chara": { const r = charaArgs(cfg.chars[a[0]], a.slice(1)); dir(`${a[0]} 登場${[r.costume, r.face].filter(Boolean).length ? "（" + [r.costume, r.face].filter(Boolean).join("・") + "）" : ""}`); break; }
      case "hide": dir(`${a[0] && !ALL.has(a[0]) ? a[0] : "全員"} 退場`); break;
      case "clear": dir("全員 退場"); break;
      case "bgm": dir(!a[0] || STOP.has(a[0]) ? "BGM 停止" : `BGM：${a[0]}`); break;
      case "stopbgm": dir("BGM 停止"); break;
      case "se": dir(`効果音：${a[0] || ""}`); break;
      case "video": dir(`動画：${a[0] || ""}`); break;
      case "scene": dir(`場面：${a[0] || ""}`); break;
      case "fadeout": dir("暗転"); break;
      case "fadein": dir("明転"); break;
      case "shake": dir("画面が揺れる"); break;
      case "flash": dir("フラッシュ"); break;
      case "screen": dir(`画面：${a[0] || ""}`); break;
      case "nameinput": dir(`名前入力：${a[0] || ""}`); break;
      case "jump": items.push({ t: "flow", text: `→「${a[0] || ""}」へ` }); break;
      case "end": items.push({ t: "flow", text: "（おわり）" }); break;
      case "if": items.push({ t: "flow", text: `〔もし ${c.raw}〕` }); break;
      case "elseif": items.push({ t: "flow", text: `〔でなければもし ${c.raw}〕` }); break;
      case "else": items.push({ t: "flow", text: "〔でなければ〕" }); break;
      case "endif": items.push({ t: "flow", text: "〔ここまで〕" }); break;
    }
  };
  let curFile = null;
  prog.nodes.forEach((n, i) => {
    if (scnMulti()) { const f = scnLoc(n.line).name; if (f !== curFile) { curFile = f; items.push({ t: "file", text: f }); } }
    for (const l of (prog.labelsAt && prog.labelsAt[i]) || []) items.push({ t: "label", text: l, line: prog.labelLines[l] });
    if (n.type === "cmd") cmd(n);
    else if (n.type === "choice") items.push({ t: "choice", options: n.options.map(o => ({ text: o.text, to: o.target, cond: o.cond })) });
    else if (n.type === "text") {
      const ch = n.speaker && cfg.chars[n.speaker];
      items.push({ t: n.speaker ? "talk" : "narr", who: n.speaker ? ((ch && ch.display) || n.speaker) : null, face: n.face, voice: n.voice, text: segText(n.segs), line: n.line });
    }
  });
  return items;
}
function scriptText() {
  const out = [`『${cfg.settings.title || "無題"}』 台本`, ""];
  for (const it of scriptItems()) {
    if (it.t === "file") out.push("", `━━━━ ${it.text} ━━━━`);
    else if (it.t === "label") out.push("", `■ ${it.text}`, "");
    else if (it.t === "dir") out.push(`　　（${it.text}）`);
    else if (it.t === "flow") out.push(`　　${it.text}`);
    else if (it.t === "choice") { out.push("　　【選択肢】"); it.options.forEach(o => out.push(`　　　・${o.text}${o.to ? ` →「${o.to}」` : ""}${o.cond ? `（${o.cond}のとき）` : ""}`)); }
    else if (it.t === "talk") out.push(`${it.who}${it.face ? `（${it.face}）` : ""}${it.voice ? `［${it.voice}］` : ""}${it.text}`);
    else out.push(it.text);
  }
  return out.join("\r\n") + "\r\n";
}
function scriptHtml() {
  const title = esc(cfg.settings.title || "無題");
  const body = scriptItems().map(it => {
    if (it.t === "file") return `<h1 class="file">${esc(it.text)}</h1>`;
    if (it.t === "label") return `<h2>${esc(it.text)}</h2>`;
    if (it.t === "dir") return `<p class="dir">（${esc(it.text)}）</p>`;
    if (it.t === "flow") return `<p class="flow">${esc(it.text)}</p>`;
    if (it.t === "choice") return `<div class="choice"><b>選択肢</b><ul>${it.options.map(o => `<li>${esc(o.text)}${o.to ? ` <span>→「${esc(o.to)}」</span>` : ""}${o.cond ? ` <span>（${esc(o.cond)}のとき）</span>` : ""}</li>`).join("")}</ul></div>`;
    if (it.t === "talk") return `<p class="talk"><span class="who">${esc(it.who)}${it.face ? `<small>（${esc(it.face)}）</small>` : ""}</span><span class="say">${esc(it.text)}${it.voice ? ` <small class="v">${esc(it.voice)}</small>` : ""}</span><span class="ln">${it.line ? scnLoc(it.line).line : ""}</span></p>`;
    return `<p class="narr"><span class="say">${esc(it.text)}</span><span class="ln">${scnLoc(it.line).line}</span></p>`;
  }).join("\n");
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} 台本</title>
<style>
body { font-family: "Hiragino Mincho ProN", "Yu Mincho", serif; max-width: 46em; margin: 2em auto; padding: 0 16px; line-height: 1.9; color: #1c1c1c; background: #fff; }
h1 { font-size: 1.5em; text-align: center; margin-bottom: 1.5em; }
h1.file { font-size: 1.2em; text-align: left; margin: 2.5em 0 .5em; padding: .3em .6em; background: #eee; break-before: page; }
h1.file:first-of-type { break-before: auto; }
h2 { font-size: 1.1em; border-bottom: 1px solid #999; margin: 2em 0 .8em; padding-bottom: .2em; break-after: avoid; }
p { margin: .2em 0; display: grid; grid-template-columns: 7em 1fr 2.5em; gap: .8em; break-inside: avoid; }
.who { font-weight: bold; text-align: right; } .who small, small { font-weight: normal; color: #666; }
.narr .say { grid-column: 2; } .ln { color: #aaa; font-size: .75em; text-align: right; font-family: sans-serif; }
.dir, .flow { display: block; padding-left: 8.6em; color: #666; font-size: .9em; }
.flow { color: #335; }
.choice { margin: .6em 0 .6em 8.6em; padding: .4em .8em; border-left: 3px solid #889; background: #f4f4f8; break-inside: avoid; }
.choice ul { margin: .2em 0; padding-left: 1.2em; } .choice span { color: #666; font-size: .9em; }
.v { font-family: sans-serif; }
@media print { body { margin: 0; max-width: none; } }
</style></head><body><h1>『${title}』 台本</h1>
${body}
</body></html>`;
}
function exportScript(kind) {
  compile();
  if (kind === "html") saveTextFile(fileBase() + "_台本.html", scriptHtml(), "text/html", `台本（印刷用）を書き出しました：${fileBase()}_台本.html`);
  else saveTextFile(fileBase() + "_台本.txt", "﻿" + scriptText(), "text/plain", `台本を書き出しました：${fileBase()}_台本.txt`);
}
