
// ---------- 立ち絵の重ね合わせ：体と顔を重ねた見本と、ドラッグでの顔の位置合わせ（エディタ） ----------
const PARTS_SEL = {}; // キャラごとに選んでいる服装・表情
// 顔を置く位置：表情ごとの位置 → 服装ごとの位置 → キャラの「顔の位置」の順に使う
function partsXY(ch, costume, face) { return (ch.faceXY && ch.faceXY[face]) || ch.bodyPos[costume] || ch.facePos || null; }
function renderPartsInfo() {
  const box = $("#partsInfo"); if (!box) return;
  const list = Object.entries(cfg.chars).filter(([, ch]) => hasBody(ch));
  const imp = `<div id="diffImport"></div>`;
  if (!list.length) { box.innerHTML = imp + `<p class="sub">config.md のキャラに <code>- 下地: ファイル</code>（<code>- 体:</code> でも可。または <code>### 服装</code>）を書くと、下地の上に顔だけの画像を重ねて表示します。</p>`; renderDiffImport(); return; }
  const kb = n => n >= 1048576 ? mb(n) : Math.max(1, Math.round(n / 1024)) + "KB";
  box.innerHTML = imp + list.map(([name, ch]) => {
    const sel = PARTS_SEL[name] = PARTS_SEL[name] || {};
    if (!ch.costumes.includes(sel.costume)) sel.costume = ch.costumes[0];
    if (!(sel.face in ch.faces)) sel.face = ch.def in ch.faces ? ch.def : ch.order[0];
    const size = p => { const f = resolveFile(p); return f ? f.size : 0; };
    const bodies = ch.costumes.map(k => size(ch.bodies[k])), faces = ch.order.map(k => size(ch.faces[k]));
    const sum = a => a.reduce((x, y) => x + y, 0);
    const flat = sum(bodies) * Math.max(1, ch.order.length); // 服装×表情の数だけ体ごと描いた場合の目安
    const opt = (arr, cur, label = x => x) => arr.map(x => `<option value="${esc(x)}"${x === cur ? " selected" : ""}>${esc(label(x))}</option>`).join("");
    return `<div class="parts" data-char="${esc(name)}">
      <div class="row">
        <b>${esc(name)}</b>
        ${ch.costumes.length > 1 || ch.costumes[0] ? `<label>服装 <select data-k="costume">${opt(ch.costumes, sel.costume, x => x || "（体）")}</select></label>` : ""}
        ${ch.order.length ? `<label>表情 <select data-k="face">${opt(ch.order, sel.face)}</select></label>` : ""}
        <span class="sub parts-xy"></span>
      </div>
      <div class="parts-view"><div class="parts-box"><img class="body" alt="" draggable="false"><img class="face" alt="${esc(name)}の顔" draggable="false" tabindex="0">${[ch.front, ch.restore].filter(Boolean).map(() => `<img class="over" alt="" draggable="false">`).join("")}</div></div>
      ${sum(bodies) && ch.order.length > 1 ? `<p class="sub">体 ${ch.costumes.length}枚 ${kb(sum(bodies))}・顔 ${ch.order.length}枚 ${kb(sum(faces))}（表情ごとに1枚絵にすると約 ${kb(flat)}）</p>` : ""}
    </div>`;
  }).join("") + `<p class="sub">顔をドラッグすると、config.md の位置を書き換えます（表情の行に位置があればその表情の行、なければ「顔の位置」。矢印キーで 1px、Shift を押しながらで 10px）。顔の画像が下地と同じ大きさなら、位置は使わずにそのまま重ねます。前髪・復元は、顔の上にそのまま重ねて見せます。</p>`;
  box.querySelectorAll(".parts").forEach(el => setupPartsView(el, el.dataset.char));
  renderDiffImport();
}
function setupPartsView(el, name) {
  const ch = cfg.chars[name], sel = PARTS_SEL[name];
  const body = el.querySelector("img.body"), face = el.querySelector("img.face"), info = el.querySelector(".parts-xy");
  let xy = partsXY(ch, sel.costume, sel.face), same = false;
  el.querySelectorAll("img.over").forEach((im, i) => { const o = [ch.front, ch.restore].filter(Boolean)[i], u = o && resolveAsset(o.path); if (u) im.src = u; else im.hidden = true; });
  const place = () => {
    const W = body.naturalWidth || 1, H = body.naturalHeight || 1;
    same = !face.naturalWidth || (face.naturalWidth === W && face.naturalHeight === H);
    const p = xy || { x: 0, y: 0 };
    Object.assign(face.style, same || !xy ? { left: "0", top: "0", width: same ? "100%" : (face.naturalWidth / W * 100) + "%" }
      : { left: (p.x / W * 100) + "%", top: (p.y / H * 100) + "%", width: (face.naturalWidth / W * 100) + "%" });
    face.classList.toggle("fixed", same);
    const bodyUrl = resolveAsset(ch.bodies[sel.costume]), faceUrl = resolveAsset(ch.faces[sel.face]);
    const amb = [ch.bodies[sel.costume], ch.faces[sel.face]].map(p => p && typeof assetAmbiguous === "function" && assetAmbiguous(p)).find(Boolean);
    info.textContent = amb ? `「${amb[0].split("/").pop()}」が ${amb.length}つあり、どれを使うか決められません（別のキャラの画像かもしれません）` : !bodyUrl ? "下地の画像が読み込まれていません" : ch.faces[sel.face] === "" ? "顔を重ねない（下地の顔のまま）" : !faceUrl ? "顔の画像が読み込まれていません"
      : same ? "下地と同じ大きさ（そのまま重ねる）" : xy ? `横 ${Math.round(p.x)}・縦 ${Math.round(p.y)}` : "顔の位置が未設定";
  };
  const bodyUrl = resolveAsset(ch.bodies[sel.costume]), faceUrl = resolveAsset(ch.faces[sel.face]);
  body.src = bodyUrl || phChara(name, sel.face, ch.color);
  if (faceUrl && bodyUrl) face.src = faceUrl; else face.hidden = true;
  Promise.all([body.decode(), faceUrl ? face.decode() : null].map(p => p && p.catch(() => {}))).then(place);
  el.querySelectorAll("select").forEach(s => s.addEventListener("change", () => { sel[s.dataset.k] = s.value; renderPartsInfo(); }));
  // ドラッグ：画面上の移動量を、体の画像の実際のピクセルに直す
  let drag = null;
  face.addEventListener("pointerdown", e => {
    if (same) return;
    e.preventDefault(); face.setPointerCapture(e.pointerId);
    drag = { sx: e.clientX, sy: e.clientY, x0: (xy || { x: 0 }).x, y0: (xy || { y: 0 }).y, k: body.naturalWidth / body.getBoundingClientRect().width };
  });
  face.addEventListener("pointermove", e => {
    if (!drag) return;
    xy = { x: Math.round(drag.x0 + (e.clientX - drag.sx) * drag.k), y: Math.round(drag.y0 + (e.clientY - drag.sy) * drag.k) };
    place();
  });
  const end = () => { if (!drag) return; drag = null; writeFacePos(name, sel.costume, xy, false, sel.face); };
  face.addEventListener("pointerup", end); face.addEventListener("pointercancel", end);
  let t = null;
  face.addEventListener("keydown", e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || same) return;
    e.preventDefault();
    const k = e.shiftKey ? 10 : 1, p = xy || { x: 0, y: 0 };
    xy = { x: p.x + d[0] * k, y: p.y + d[1] * k }; place();
    clearTimeout(t); t = setTimeout(() => writeFacePos(name, sel.costume, xy, true, sel.face), 400);
  });
}
// config.md に書き込む：表情ごとの位置があればその表情の行、服装ごとの位置があればその行、なければ「顔の位置」の行（なければキャラの見出しの直後に足す）
function writeFacePos(name, costume, xy, keepFocus, face) {
  if (!xy) return;
  const ch = cfg.chars[name], lines = edC.value.split("\n"), text = `横=${xy.x} 縦=${xy.y}`;
  const row = ch.faceXY && ch.faceXY[face] ? ch.faceLines[face] : ch.bodyPos[costume] ? ch.bodyLines[costume] : 0;
  if (row) {
    const i = row - 1;
    lines[i] = lines[i].replace(/\s*(?:横|x)\s*[=＝]\s*-?[\d.]+/i, "").replace(/\s*(?:縦|y)\s*[=＝]\s*-?[\d.]+/i, "").replace(/\s+$/, "") + " " + text;
  } else if (ch.facePos) {
    const i = ch.facePos.line - 1;
    lines[i] = lines[i].replace(/^(\s*[-*+]\s+[^:：]+[:：]\s*).*$/, `$1${text}`);
  } else lines.splice(ch.line, 0, `- 顔の位置: ${text}`);
  edC.value = lines.join("\n");
  edC.ta.dispatchEvent(new Event("input"));
  compile();
  if (keepFocus) { const f = $(`#partsInfo .parts[data-char="${CSS.escape(name)}"] img.face`); if (f) f.focus(); }
}

// ---------- 表情差分ツール（Hagoromo Diff）の manifest.json から、config.md のキャラを作る ----------
const DIFF_CACHE = new WeakMap(); // File → 読んだ manifest（読めなければ null）
// manifest と、それが置かれたフォルダ（素材のパスの書き方）から、config.md の「## 名前」の塊を作る
// 書くパスは、読み込んだ素材にそのままあるものを選ぶ（layers/・parts/ を作らずにファイルを1つのフォルダへまとめた場合も合うように）
function diffConfigBlock(m, dir, name, exists = typeof assetExact === "function" ? assetExact : () => false) {
  const pre = dir ? dir + "/" : "";
  // 見つからないファイルは、ほかのファイルと同じ置き方（フォルダ分けあり／なし）で書く
  const all = [m.base, m.layers && m.layers.under, ...((m.layers && m.layers.over) || []), ...(m.expressions || []).map(e => e.part && e.part.file)].filter(f => f && /\//.test(f));
  const flat = all.filter(f => exists(pre + f.split("/").pop())).length > all.filter(f => exists(pre + f)).length;
  const P = f => { const s = String(f).replace(/^\.?\//, ""), a = pre + s, b = pre + s.split("/").pop(); return exists(a) ? a : exists(b) || flat ? b : a; };
  const see = !!(m.layers && m.layers.mode === "seethrough");
  const lines = [`## ${name}`, `- 下地: ${P(see ? m.layers.under : m.base)}`];
  if (see) {
    const [front, restore] = m.layers.over || [];
    if (front) lines.push(`- 前髪: ${P(front)}`);
    if (restore) lines.push(`- 復元: ${P(restore)}`);
  }
  const outfits = (m.outfits || []).filter(o => see ? o.under || o.full : o.full);
  if (outfits.length) { lines.push("### 服装"); for (const o of outfits) lines.push(`- ${o.name}: ${P(see && o.under ? o.under : o.full)}`); }
  lines.push("### 表情");
  const ex = (m.expressions || []).filter(e => e && e.name);
  // 元の顔（無表情）を先頭に。通常モードは下地の顔がそのまま元の顔なので「なし」
  const orig = ex.filter(e => e.original), rest = ex.filter(e => !e.original);
  if (!see && !orig.length) lines.push(`- ${ex.some(e => e.name === "neutral") ? "original" : "neutral"}: なし`);
  for (const e of [...orig, ...rest]) {
    const p = e.part;
    lines.push(p && p.file ? `- ${e.name}: ${P(p.file)} 横=${Math.round(p.x || 0)} 縦=${Math.round(p.y || 0)}` : `- ${e.name}: ${P(e.full)}`);
  }
  return lines.join("\n");
}
// config.md にキャラの塊を入れる。同じ名前のキャラがあれば置き換える（色・位置・表示名・既定の行は残す）
function insertCharBlock(text, name, block) {
  const lines = text.split("\n"), isH = (l, n) => new RegExp(`^#{1,${n}}\\s`).test(l);
  const secIdx = lines.findIndex(l => /^#\s+(キャラクター|キャラ|characters?|chars)\s*$/i.test(l));
  const start = lines.findIndex((l, i) => i > secIdx && secIdx >= 0 && /^##\s/.test(l) && l.replace(/^##\s+/, "").trim() === name);
  if (start >= 0 && lines.slice(secIdx + 1, start).every(l => !/^#\s/.test(l))) {
    let end = start + 1; while (end < lines.length && !isH(lines[end], 2)) end++;
    const keep = [];
    for (let i = start + 1; i < end && !/^###\s/.test(lines[i]); i++) {
      const kv = lines[i].match(/^\s*[-*+]\s+(.+?)\s*[:：]/), pk = kv && CHARKEY[kv[1].trim().toLowerCase()];
      if (["color", "pos", "display", "default"].includes(pk)) keep.push(lines[i]);
    }
    const b = block.split("\n"); b.splice(1, 0, ...keep);
    while (end > start + 1 && !lines[end - 1].trim()) end--;
    lines.splice(start, end - start, ...b);
  } else if (secIdx >= 0) {
    let end = secIdx + 1; while (end < lines.length && !/^#\s/.test(lines[end])) end++;
    while (end > secIdx + 1 && !lines[end - 1].trim()) end--;
    lines.splice(end, 0, "", block);
  } else {
    const first = lines.findIndex(l => /^#\s/.test(l) && !/^#\s+(設定|settings?)\s*$/i.test(l));
    const at = first >= 0 ? first : lines.length;
    lines.splice(at, 0, "# キャラクター", "", block, "");
  }
  return lines.join("\n");
}
function renderDiffImport() {
  const box = $("#diffImport"); if (!box) return;
  const found = [...new Set(assets.values())].filter(e => /(^|\/)manifest\.json$/i.test(e.path));
  if (!found.length) { box.innerHTML = ""; return; }
  const todo = found.filter(e => !DIFF_CACHE.has(e.file));
  if (todo.length) {
    Promise.all(todo.map(e => e.file.text().then(t => { const m = JSON.parse(t); return m && m.format === "hagoromo-diff" ? m : null; }).catch(() => null).then(m => DIFF_CACHE.set(e.file, m))))
      .then(() => renderDiffImport());
    return;
  }
  const list = found.filter(e => DIFF_CACHE.get(e.file));
  if (!list.length) { box.innerHTML = ""; return; }
  box.innerHTML = `<p class="sub">表情差分ツールの <code>manifest.json</code> から、config.md にキャラを登録できます（下地 → 表情 → 前髪 → 復元の順に重ねます）。</p>` + list.map((e, i) => {
    const m = DIFF_CACHE.get(e.file), dir = e.path.split("/").slice(0, -1).join("/");
    const guess = (m.source || dir.split("/").pop() || "").replace(/\.[^.]+$/, "").replace(/^\d{8}[-_]?\d{0,6}[-_]?/, "") || "キャラ";
    const see = m.layers && m.layers.mode === "seethrough";
    return `<div class="diff-imp row" data-i="${i}">
      <code>${esc(e.path)}</code> <span class="sub">${see ? "See-through レイヤー" : "通常"}・表情 ${(m.expressions || []).length}・衣装 ${(m.outfits || []).length}</span>
      <label>キャラ名 <input type="text" class="diff-name" value="${esc(guess)}" size="10"></label>
      <button type="button" class="btn sm diff-reg">config.md に登録</button>
      ${dir ? "" : `<span class="sub warn">フォルダ名のない場所に読み込まれています。キャラが2人以上いると同じ名前のファイル（under.png など）がぶつかり、別のキャラの画像で上書きされます。「フォルダを読み込む」で出力フォルダごと読み込み直してください。</span>`}
    </div>`;
  }).join("");
  box.querySelectorAll(".diff-imp").forEach(row => {
    const e = list[+row.dataset.i], m = DIFF_CACHE.get(e.file), dir = e.path.split("/").slice(0, -1).join("/");
    const btn = row.querySelector(".diff-reg"), inp = row.querySelector(".diff-name");
    const upd = () => { const n = inp.value.trim(); btn.textContent = n && cfg.chars[n] ? `「${n}」を置き換える` : "config.md に登録"; btn.disabled = !n || /[#\n]/.test(n); };
    inp.addEventListener("input", upd); upd();
    btn.addEventListener("click", () => {
      const n = inp.value.trim(); if (!n) return;
      edC.value = insertCharBlock(edC.value, n, diffConfigBlock(m, dir, n));
      edC.ta.dispatchEvent(new Event("input"));
      compile();
      notify(`config.md にキャラ「${n}」を登録しました。`);
    });
  });
}
