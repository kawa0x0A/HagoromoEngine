
// ---------- 構成：ラベルごとの分量・行き先・たどり着けないラベル、キャラごとの台詞 ----------
// 本文の文字数（ルビは親文字だけ、かぎかっこと空白は数えない）
function textChars(n) {
  return n.segs.map(s => s.t === "s" ? s.s : s.t === "r" ? s.base : "").join("").replace(/[\s　「」『』]/g, "").length;
}
// 冒頭と、画面定義のボタン（開始・飛び先・回想）からたどれるラベル
function reachableLabels(prog, cfg) {
  const g = labelGraph(prog), first = {};
  for (const n of g.nodes) first[prog.labels[n]] = n;
  const head = name => first[prog.labels[name]];
  const roots = g.nodes.length ? [g.nodes[0]] : [];
  for (const sc of Object.values(cfg.screens || {})) for (const it of sc.items) {
    const a = it.action;
    const lb = a && a.type === "recall" && cfg.recallMap && cfg.recallMap[a.label] ? cfg.recallMap[a.label].label : a && a.label;
    if (a && (a.type === "jump" || a.type === "recall") && lb in prog.labels) roots.push(head(lb));
    // 回想の一覧から始める場面
    if (it.kind === "recalls") for (const r of cfg.recalls || []) if (r.label in prog.labels) roots.push(head(r.label));
  }
  const seen = new Set(roots), q = [...roots];
  while (q.length) for (const b of g.edges.get(q.shift()) || []) if (!seen.has(b)) { seen.add(b); q.push(b); }
  return { graph: g, has: name => seen.has(head(name)) };
}
// 1分あたりに読む文字数の目安
const READ_PER_MIN = 500;
function renderOutline() {
  const box = $("#ed-outline"); if (!box || !prog) return;
  const reach = reachableLabels(prog, cfg), g = reach.graph;
  const starts = g.nodes.map(n => prog.labels[n]);
  const rows = g.nodes.map((name, k) => {
    const s = starts[k], e = k + 1 < starts.length ? starts[k + 1] : prog.nodes.length;
    let chars = 0, talk = 0, choices = 0;
    for (let i = s; i < e; i++) { const n = prog.nodes[i]; if (n.type === "text") { chars += textChars(n); if (n.speaker) talk++; } else if (n.type === "choice") choices++; }
    const aliases = Object.keys(prog.labels).filter(l => prog.labels[l] === s && l !== name);
    return { name, aliases, line: prog.labelLines[name], chars, talk, choices, to: [...(g.edges.get(name) || [])], ok: reach.has(name), depth: g.depth[name] };
  });
  // 冒頭のラベルより前の文章も数える
  let pre = 0; for (let i = 0; i < (starts[0] ?? prog.nodes.length); i++) if (prog.nodes[i].type === "text") pre += textChars(prog.nodes[i]);
  const total = pre + rows.reduce((a, r) => a + r.chars, 0);
  const chars = new Map();
  for (const n of prog.nodes) if (n.type === "text" && n.speaker) {
    const c = chars.get(n.speaker) || { lines: 0, chars: 0, voice: 0 }; c.lines++; c.chars += textChars(n); if (n.voice) c.voice++; chars.set(n.speaker, c);
  }
  const narr = prog.nodes.filter(n => n.type === "text" && !n.speaker);
  const bad = rows.filter(r => !r.ok);
  const mins = Math.max(1, Math.round(total / READ_PER_MIN));
  const link = (name, line) => `<button type="button" class="lbl" data-line="${line}">${esc(name)}</button>`;
  box.innerHTML = `
    <div class="row"><button type="button" class="btn sm" id="scriptTxt">台本を書き出す（テキスト）</button><button type="button" class="btn sm" id="scriptHtml">台本を書き出す（印刷用 HTML）</button></div>
    <p class="sub">読み合わせ用に、台詞と地の文を並べ、演出をト書き（かっこ書き）にした台本を作ります。</p>
    <h3>分量</h3>
    <div class="stats">
      <div><span>本文の文字数</span><b>${total.toLocaleString()}字</b></div>
      <div><span>読む時間の目安</span><b>約${mins}分</b></div>
      <div><span>ラベル</span><b>${rows.length}</b></div>
      <div><span>選択肢</span><b>${prog.nodes.filter(n => n.type === "choice").length}か所</b></div>
      <div class="${bad.length ? "warn" : ""}"><span>たどり着けないラベル</span><b>${bad.length}</b></div>
    </div>
    <p>読む時間は、1分に${READ_PER_MIN}字読むとしたときの、すべてのルートを合わせた目安です。</p>
    ${scnMulti() ? `<h3>ファイル</h3>
    <p>config.md の # シナリオ の順につなげています。ファイルの最後に @ジャンプ や @終了 がないときは、次のファイルの先頭に続きます。</p>
    <div class="tw"><table class="atable"><tr><th>ファイル</th><th>文字数</th><th>台詞</th><th>最後まで来たら</th></tr>
    ${scnMap().map((m, k, all) => {
      const ns = prog.nodes.filter(n => n.type === "text" && n.line >= m.start && n.line < m.start + m.lines);
      const ft = scnFallThrough().find(x => x.fi === m.fi);
      return `<tr><td>${link(m.name, m.start)}</td><td class="n">${ns.reduce((a, n) => a + textChars(n), 0).toLocaleString()}</td><td class="n">${ns.filter(n => n.speaker).length}</td>
        <td>${k === all.length - 1 ? '<span class="sub">終わり</span>' : ft && ft.continues ? `<span class="cont">→ 次の「${esc(ft.to)}」へ続く</span>` : '<span class="sub">ここで分かれる（ジャンプ・終了）</span>'}</td></tr>`;
    }).join("")}
    </table></div>` : ""}
    <h3>ラベル</h3>
    <p>冒頭からたどった順に、そのラベルから次のラベルまでの分量と行き先を並べています。名前を押すとその行に移ります。</p>
    <div class="tw"><table class="atable otable"><tr><th>ラベル</th><th>文字数</th><th>台詞</th><th>行き先</th></tr>
    ${[...rows].sort((a, b) => a.depth - b.depth || a.line - b.line).map(r => `<tr class="${r.ok ? "" : "unreach"}"><td>${"　".repeat(Math.min(r.depth, 6))}${link(r.name, r.line)}${r.aliases.length ? `<span class="sub">別名 ${r.aliases.map(esc).join("、")}</span>` : ""}${r.ok ? "" : '<span class="sub">たどり着けません</span>'}</td>
      <td class="n">${r.chars.toLocaleString()}</td><td class="n">${r.talk}</td>
      <td>${r.choices ? `<span class="sub">選択肢 ${r.choices}</span>` : ""}${r.to.length ? r.to.map(t => link(t, rows.find(x => x.name === t).line)).join(" ") : '<span class="sub">終わり</span>'}</td></tr>`).join("")}
    </table></div>
    <h3>表記のゆれ</h3>
    <p>三点リーダ・ダッシュの数、「！」「？」のあとの空き、全角と半角の混在を調べます。行の番号を押すとその行に移ります。</p>
    <div id="proofInfo"></div>
    <h3>キャラごとの台詞</h3>
    <div class="tw"><table class="atable"><tr><th>キャラ</th><th>台詞</th><th>文字数</th>${cfg.voice && [...chars.values()].some(c => c.voice) ? "<th>ボイス</th>" : ""}</tr>
    ${[...chars].sort((a, b) => b[1].chars - a[1].chars).map(([name, c]) => `<tr><td>${esc(name)}${cfg.chars[name] ? "" : '<span class="sub">config.md にいない</span>'}</td><td class="n">${c.lines}</td><td class="n">${c.chars.toLocaleString()}</td>${[...chars.values()].some(x => x.voice) ? `<td class="n">${c.voice}/${c.lines}</td>` : ""}</tr>`).join("")}
    <tr><td><span class="sub">地の文</span></td><td class="n">${narr.length}</td><td class="n">${narr.reduce((a, n) => a + textChars(n), 0).toLocaleString()}</td>${[...chars.values()].some(x => x.voice) ? "<td></td>" : ""}</tr>
    </table></div>`;
  box.querySelectorAll(".lbl").forEach(b => b.addEventListener("click", () => gotoLine(+b.dataset.line)));
  $("#scriptTxt").addEventListener("click", () => exportScript("txt"));
  $("#scriptHtml").addEventListener("click", () => exportScript("html"));
  renderProof();
}
