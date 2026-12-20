function validate(prog, cfg) {
  const P = [...prog.problems, ...cfg.problems];
  const label = (name, line, file = "scenario") => {
    if (name && !(name in prog.labels)) P.push({ file, line, level: "error", msg: `飛び先のラベル「${name}」がありません` });
  };
  const checkCmd = (c, file) => {
    const a0 = c.args[0];
    switch (c.name) {
      case "bg": if (!a0) P.push({ file, line: c.line, level: "error", msg: "背景の名前がありません" });
        else if (!isNoBg(cfg, a0) && !cfg.bg[a0] && !cfg.cg[a0] && !looksFile(a0)) P.push({ file, line: c.line, level: "warn", msg: `背景「${a0}」が config.md の # 背景・# CG にありません（仮の画像で表示します）` }); break;
      case "chara": {
        const ch = cfg.chars[a0];
        if (!ch) P.push({ file, line: c.line, level: "warn", msg: `キャラ「${a0 || ""}」が config.md にありません` });
        else {
          const r = charaArgs(ch, c.args.slice(1));
          c.args.slice(1).forEach(x => { if (!POS[x] && x !== r.costume && !(x in ch.faces)) P.push({ file, line: c.line, level: "warn", msg: hasBody(ch) ? `${a0}の表情・服装「${x}」がありません` : `${a0}の表情「${x}」がありません` }); });
        }
        break;
      }
      case "bgm": if (a0 && !STOP.has(a0) && !cfg.bgm[a0] && !looksFile(a0)) P.push({ file, line: c.line, level: "warn", msg: `BGM「${a0}」が config.md にありません` }); break;
      case "layer":
        if (!a0) P.push({ file, line: c.line, level: "error", msg: "レイヤーの名前がありません" });
        else if (c.args[1] && !cfg.images[c.args[1]] && !cfg.cg[c.args[1]] && !looksFile(c.args[1])) P.push({ file, line: c.line, level: "warn", msg: `画像「${c.args[1]}」が config.md の # 画像 にありません（仮の画像で表示します）` });
        break;
      case "timer": {
        const m = (c.raw || "").match(/^(.*?)\s*(?:→|->|=>|⇒)\s*(\S+)/);
        if (!m || !isNum(m[1].trim().split(/\s+/)[0])) P.push({ file, line: c.line, level: "error", msg: "「@タイマー 10秒 → ラベル」の形で書いてください" });
        else label(m[2], c.line);
        break;
      }
      case "comment": if (!parseComment(c).text.trim()) P.push({ file, line: c.line, level: "error", msg: "コメントの本文がありません（例：@コメント 視聴者A「こんばんは」）" }); break;
      case "commentbox": {
        const st = c.opts["形式"] ?? c.opts.style;
        if (st != null && !/^(チャット|chat|流れる|flow|scroll|ニコニコ)$/i.test(st)) P.push({ file, line: c.line, level: "warn", msg: `形式「${st}」はありません（チャット・流れる のどちらか）` });
        if (a0 && !/^(非表示|消去|hide|off|none|なし|チャット|chat|流れる|flow|scroll|ニコニコ)$/i.test(a0)) P.push({ file, line: c.line, level: "warn", msg: `「${a0}」は使われません（消すときは @コメント欄 非表示）` });
        break;
      }
      case "end": if (a0 && !/^(タイトル|title)$/i.test(a0)) P.push({ file, line: c.line, level: "warn", msg: `「${a0}」は使われません（タイトル画面に戻すときは @終了 タイトル）` }); break;
      case "screen": if (!cfg.screens[a0]) P.push({ file, line: c.line, level: "error", msg: `画面「${a0 || ""}」が config.md の # 画面 にありません` }); break;
      case "video": if (!a0) P.push({ file, line: c.line, level: "error", msg: "動画の名前がありません" }); else if (!cfg.videos[a0] && !looksFile(a0)) P.push({ file, line: c.line, level: "warn", msg: `動画「${a0}」が config.md の # 動画 にありません` }); break;
      case "anime": if (!a0) P.push({ file, line: c.line, level: "error", msg: "アニメの名前がありません" }); else if (!cfg.animes[c.args.join(" ")]) P.push({ file, line: c.line, level: "warn", msg: `アニメ「${c.args.join(" ")}」が config.md の # アニメ にありません` }); break;
      case "nameinput":
        if (!a0) P.push({ file, line: c.line, level: "error", msg: "名前を入れる変数がありません（例：@名前入力 主人公 既定=ユウ）" });
        else if (c.opts.max != null && !(num(c.opts.max, 0) >= 1)) P.push({ file, line: c.line, level: "warn", msg: "最大は 1 以上の数で書いてください" });
        break;
      case "stopse": if (a0 && !isNum(a0) && !cfg.se[a0] && !looksFile(a0)) P.push({ file, line: c.line, level: "warn", msg: `効果音「${a0}」が config.md にありません` }); break;
      case "se": if (a0 && !cfg.se[a0] && !looksFile(a0)) P.push({ file, line: c.line, level: "warn", msg: `効果音「${a0}」が config.md にありません` }); break;
      case "jump": if (!a0) P.push({ file, line: c.line, level: "error", msg: "ジャンプ先がありません" }); else if (file === "scenario") label(a0, c.line); break;
      case "scene": if (!cfg.scenes[a0]) P.push({ file, line: c.line, level: "error", msg: `場面「${a0 || ""}」が config.md にありません` }); break;
    }
  };
  for (const n of prog.nodes) {
    if (n.type === "cmd") checkCmd(n, "scenario");
    else if (n.type === "choice") n.options.forEach(o => label(o.target, o.line));
    else if (n.type === "text") {
      if (n.face && !cfg.chars[n.speaker]) P.push({ file: "scenario", line: n.line, level: "warn", msg: `表情を指定していますが「${n.speaker}」は config.md にいません` });
      else if (n.face && !(n.face in cfg.chars[n.speaker].faces)) P.push({ file: "scenario", line: n.line, level: "warn", msg: `${n.speaker}の表情「${n.face}」がありません` });
      n.segs.forEach(s => { if (s.t === "c") checkCmd(s.c, "scenario"); });
    }
  }
  // 立ち絵の重ね合わせ：服装と表情の名前が重なると、@キャラ でどちらの意味か決められない
  const fronts = {}; // 前髪はキャラごとに違うはず。同じファイルなら、表情差分ツールの出力がフォルダ名なしで読み込まれてぶつかっている
  for (const [name, ch] of Object.entries(cfg.chars)) {
    if (ch.front && hasBody(ch)) {
      const k = normPath(ch.front.path).toLowerCase(), other = fronts[k];
      if (other) P.push({ file: "config", line: ch.front.line, level: "warn", msg: `${name}の前髪が${other}と同じファイルです。表情差分ツールの出力は、キャラごとのフォルダ名を付けて読み込み、登録し直してください（同じ名前のファイルは後から読み込んだもので上書きされます）` });
      else fronts[k] = name;
    }
    // パスどおりのファイルがなく、同じ名前のファイルが複数ある：ファイル名だけで選ぶと別のキャラの画像になることがある
    if (typeof assetAmbiguous === "function") {
      const refs = [...ch.costumes.map(k => [ch.bodies[k], ch.bodyLines[k]]), ...ch.order.map(k => [ch.faces[k], ch.faceLines[k]]), ...[ch.front, ch.restore].filter(Boolean).map(o => [o.path, o.line])];
      for (const [p, line] of refs) {
        const xs = p && assetAmbiguous(p);
        if (xs) P.push({ file: "config", line, level: "warn", msg: `「${p}」というファイルはなく、同じ名前のファイルが ${xs.length}つ（${xs.slice(0, 3).join("、")}${xs.length > 3 ? "…" : ""}）あるため、どれを使うか決められません。フォルダ名から書いてください` });
      }
    }
    for (const k of ch.costumes) if (k && k in ch.faces) P.push({ file: "config", line: ch.bodyLines[k], level: "warn", msg: `${name}の服装「${k}」が表情の名前と同じです（@キャラ では服装として扱います）` });
    for (const o of [ch.front, ch.restore]) if (o && !hasBody(ch)) P.push({ file: "config", line: o.line, level: "warn", msg: `${name}には「下地」（体）がないため、前髪・復元は重ねません` });
    if (!hasBody(ch) && Object.keys(ch.faceXY || {}).length) P.push({ file: "config", line: ch.faceLines[Object.keys(ch.faceXY)[0]], level: "warn", msg: `${name}には「下地」（体）がないため、表情の位置は使われません` });
    if (!hasBody(ch) && ch.facePos) P.push({ file: "config", line: ch.facePos.line, level: "warn", msg: `${name}には「下地」（体）がないため、顔の位置は使われません` });
  }
  // 原稿：かっこの対応、たどり着けないラベル
  const PAIRS = [["「", "」"], ["『", "』"], ["（", "）"]];
  for (const n of prog.nodes) if (n.type === "text") {
    const t = n.segs.map(s => s.t === "s" ? s.s : s.t === "r" ? s.base : "").join("");
    for (const [o, c] of PAIRS) {
      const a = t.split(o).length - 1, b = t.split(c).length - 1;
      if (a !== b) { P.push({ file: "scenario", line: n.line, level: "warn", msg: `${o}${c}の数が合っていません（${o} ${a}つ・${c} ${b}つ）` }); break; }
    }
  }
  if (Object.keys(prog.labels).length) {
    const reach = reachableLabels(prog, cfg);
    for (const name of reach.graph.nodes) if (!reach.has(name)) P.push({ file: "scenario", line: prog.labelLines[name], level: "warn", msg: `ラベル「${name}」には、どこからもたどり着けません` });
  }
  // ボイス：同じファイルを指す台詞の重複、収録を始めたあとの抜け
  const vseen = new Map(), voiced = prog.nodes.filter(n => n.type === "text" && n.voice);
  const anyVoiceFile = voiced.some(n => resolveFile(voicePath(cfg, n)));
  for (const n of voiced) {
    const p = voicePath(cfg, n);
    if (vseen.has(p)) P.push({ file: "scenario", line: n.line, level: "warn", msg: `ボイス「${n.voice}」は ${vseen.get(p)}行目と同じファイル（${p}）です` });
    else vseen.set(p, n.line);
    if (anyVoiceFile && !resolveFile(p)) P.push({ file: "scenario", line: n.line, level: "warn", msg: `ボイスのファイル「${p}」が読み込まれていません` });
  }
  for (const [name, items] of Object.entries(cfg.scenes)) items.forEach(it => {
    const c = parseCommand(it.text, it.line);
    if (!c.name) P.push({ file: "config", line: it.line, level: "error", msg: `場面「${name}」: 「${c.head}」という命令はありません` });
    else checkCmd(c, "config");
  });
  // # 画面：動作の飛び先、画像、領域の大きさ
  for (const [name, sc] of Object.entries(cfg.screens)) for (const it of sc.items) {
    const a = it.action;
    if (a && a.type === "jump" && !(a.label in prog.labels)) P.push({ file: "config", line: it.line, level: "error", msg: `画面「${name}」: 飛び先のラベル「${a.label}」がありません` });
    if (a && a.type === "recall" && !(a.label in prog.labels) && !cfg.recallMap[a.label]) P.push({ file: "config", line: it.line, level: "error", msg: `画面「${name}」: 回想のラベル「${a.label}」がありません` });
    if (a && a.type === "screen" && !cfg.screens[a.name]) P.push({ file: "config", line: it.line, level: "error", msg: `画面「${name}」: 画面「${a.name}」がありません` });
    if (it.kind === "gallery" && !cfg.cgGroups.length) P.push({ file: "config", line: it.line, level: "warn", msg: `画面「${name}」: ギャラリーに出す CG を # CG に登録してください` });
    if (it.group != null && (it.opts.x != null || it.opts.y != null)) P.push({ file: "config", line: it.line, level: "warn", msg: `画面「${name}」: ### 並べる の中の部品では 横= 縦= は使われません（並べる位置は ### 並べる に書きます）` });
    if (it.kind === "area" && !(it.opts.w && it.opts.h) && !it.opts.image) P.push({ file: "config", line: it.line, level: "warn", msg: `画面「${name}」: 領域には 幅= と 高さ= を書いてください` });
    for (const nm of [it.kind === "bg" || it.kind === "image" ? it.text : null, it.opts.image, it.opts.hover]) {
      if (!nm) continue;
      const f = screenImageFile(cfg, nm);
      if (!f) P.push({ file: "config", line: it.line, level: "warn", msg: `画面「${name}」: 画像「${nm}」が # 画像 にありません（仮の画像で表示します）` });
      else if (!resolveFile(f)) P.push({ file: "config", line: it.line, level: "warn", msg: `画面「${name}」: 画像「${f}」が読み込まれていません` });
    }
  }
  // シーン回想
  for (const r of cfg.recalls) {
    if (r.label && !(r.label in prog.labels)) P.push({ file: "config", line: r.line, level: "error", msg: `回想「${r.name}」: ラベル「${r.label}」がありません` });
    if (r.image && !screenImageFile(cfg, r.image)) P.push({ file: "config", line: r.line, level: "warn", msg: `回想「${r.name}」: 画像「${r.image}」が # CG・# 背景・# 画像 にありません` });
  }
  for (const [name, sc] of Object.entries(cfg.screens)) for (const it of sc.items) {
    if (it.kind === "recalls" && !cfg.recalls.length) P.push({ file: "config", line: it.line, level: "warn", msg: `画面「${name}」: 回想の一覧に出す場面を # 回想 に登録してください` });
  }
  // 画面のその場の動作（アニメ・表示・隠す）と、# アニメ で動かす部品の名前
  const known = new Set(["背景", "bg", "画面", "screen", ...Object.keys(cfg.chars)]);
  for (const n of prog.nodes) if (n.type === "cmd" && n.name === "layer" && n.args[0]) known.add(n.args[0]);
  for (const sc of Object.values(cfg.screens)) for (const it of sc.items) { if (it.part) known.add(it.part); if (it.opts.name) known.add(it.opts.name); }
  for (const [name, sc] of Object.entries(cfg.screens)) {
    const parts = new Set(sc.items.flatMap(it => [it.part, it.opts.name].filter(Boolean)));
    for (const it of sc.items) for (const a of it.inline || []) {
      if (a.type === "anime" && !cfg.animes[a.name]) P.push({ file: "config", line: it.line, level: "error", msg: `画面「${name}」: アニメ「${a.name}」が # アニメ にありません` });
      if ((a.type === "show" || a.type === "hide") && !parts.has(a.part)) P.push({ file: "config", line: it.line, level: "error", msg: `画面「${name}」: 部品「${a.part}」がこの画面にありません（画像の名前か 名前= を書きます）` });
    }
  }
  for (const [name, an] of Object.entries(cfg.animes)) {
    if (!an.steps.length) P.push({ file: "config", line: an.line, level: "warn", msg: `アニメ「${name}」に動きがありません` });
    for (const st of an.steps) if (st.target && !known.has(st.target)) P.push({ file: "config", line: st.line, level: "warn", msg: `アニメ「${name}」: 「${st.target}」という部品・レイヤーが見つかりません（画面の画像の名前、名前=、@レイヤー の名前、背景・画面・キャラ）` });
  }
  // # UI の画像・フォント
  for (const k of UI_IMAGE_KEYS) {
    const it = cfg.ui[k];
    if (it && !resolveFile(it.path)) P.push({ file: "config", line: it.line, level: "warn", msg: `UI の画像「${it.path}」が読み込まれていません（画像なしの表示になります）` });
  }
  if (cfg.ui.font) {
    const p = cfg.ui.font.path;
    if (!/\.(ttf|otf|woff2?)$/i.test(p)) P.push({ file: "config", line: cfg.ui.font.line, level: "warn", msg: "フォントは .ttf .otf .woff .woff2 のどれかにしてください" });
    else if (!resolveFile(p)) P.push({ file: "config", line: cfg.ui.font.line, level: "warn", msg: `フォント「${p}」が読み込まれていません（端末のフォントで表示します）` });
    else if (/\.woff2?$/i.test(p)) P.push({ file: "config", line: cfg.ui.font.line, level: "warn", msg: "WOFF/WOFF2 は使う文字だけに絞れないため、そのまま書き出します。絞りたいときは .ttf か .otf を使ってください" });
  }
  // 変数：値を一度も入れていないのに読んでいる箇所を知らせる（読むと 0 として扱われ、{名前} はそのまま表示される）
  const setVars = new Set(), reads = [];
  const readExpr = (e, line) => exprVars(e).forEach(v => reads.push({ v, line }));
  const readText = (t, line) => { for (const m of String(t).matchAll(RE_INTERP)) reads.push({ v: toHalf(m[1]), line, interp: true }); };
  for (const n of prog.nodes) {
    if (n.type === "cmd") {
      if (n.name === "set" && !n.bad) { setVars.add(n.var); readExpr(n.expr, n.line); }
      if (n.name === "nameinput" && n.args[0]) setVars.add(toHalf(n.args[0]));
      if ((n.name === "if" || n.name === "elseif") && !n.bad) {
        readExpr(n.expr, n.line);
        if (n.target) label(n.target, n.line);
      }
    } else if (n.type === "choice") n.options.forEach(o => { readText(o.text, o.line); if (o.cond) readExpr(o.cond, o.line); });
    else if (n.type === "text") { if (n.speaker) readText((cfg.chars[n.speaker] && cfg.chars[n.speaker].display) || n.speaker, n.line); n.segs.forEach(sg => { if (sg.t === "s") readText(sg.s, n.line); }); }
  }
  const warned = new Set();
  for (const r of reads) {
    if (setVars.has(r.v) || warned.has(r.v + "@" + r.line)) continue;
    warned.add(r.v + "@" + r.line);
    P.push({ file: "scenario", line: r.line, level: "warn", msg: r.interp
      ? `変数「${r.v}」に値を入れている行がないため、{${r.v}} がそのまま表示されます`
      : `変数「${r.v}」に値を入れている行がありません（0 として扱います）` });
  }
  return P;
}


