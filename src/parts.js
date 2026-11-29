
// ---------- 立ち絵の重ね合わせ：体と顔を重ねた見本と、ドラッグでの顔の位置合わせ（エディタ） ----------
const PARTS_SEL = {}; // キャラごとに選んでいる服装・表情
function partsXY(ch, costume) { return ch.bodyPos[costume] || ch.facePos || null; }
function renderPartsInfo() {
  const box = $("#partsInfo"); if (!box) return;
  const list = Object.entries(cfg.chars).filter(([, ch]) => hasBody(ch));
  if (!list.length) { box.innerHTML = `<p class="sub">config.md のキャラに <code>- 体: ファイル</code>（または <code>### 服装</code>）を書くと、体の上に顔だけの画像を重ねて表示します。</p>`; return; }
  const kb = n => n >= 1048576 ? mb(n) : Math.max(1, Math.round(n / 1024)) + "KB";
  box.innerHTML = list.map(([name, ch]) => {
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
      <div class="parts-view"><div class="parts-box"><img class="body" alt="" draggable="false"><img class="face" alt="${esc(name)}の顔" draggable="false" tabindex="0"></div></div>
      ${sum(bodies) && ch.order.length > 1 ? `<p class="sub">体 ${ch.costumes.length}枚 ${kb(sum(bodies))}・顔 ${ch.order.length}枚 ${kb(sum(faces))}（表情ごとに1枚絵にすると約 ${kb(flat)}）</p>` : ""}
    </div>`;
  }).join("") + `<p class="sub">顔をドラッグすると、config.md の「顔の位置」を書き換えます（矢印キーで 1px、Shift を押しながらで 10px）。顔の画像が体と同じ大きさなら、位置は使わずにそのまま重ねます。</p>`;
  box.querySelectorAll(".parts").forEach(el => setupPartsView(el, el.dataset.char));
}
function setupPartsView(el, name) {
  const ch = cfg.chars[name], sel = PARTS_SEL[name];
  const body = el.querySelector("img.body"), face = el.querySelector("img.face"), info = el.querySelector(".parts-xy");
  let xy = partsXY(ch, sel.costume), same = false;
  const place = () => {
    const W = body.naturalWidth || 1, H = body.naturalHeight || 1;
    same = !face.naturalWidth || (face.naturalWidth === W && face.naturalHeight === H);
    const p = xy || { x: 0, y: 0 };
    Object.assign(face.style, same || !xy ? { left: "0", top: "0", width: same ? "100%" : (face.naturalWidth / W * 100) + "%" }
      : { left: (p.x / W * 100) + "%", top: (p.y / H * 100) + "%", width: (face.naturalWidth / W * 100) + "%" });
    face.classList.toggle("fixed", same);
    const bodyUrl = resolveAsset(ch.bodies[sel.costume]), faceUrl = resolveAsset(ch.faces[sel.face]);
    info.textContent = !bodyUrl ? "体の画像が読み込まれていません" : !faceUrl ? "顔の画像が読み込まれていません"
      : same ? "体と同じ大きさ（そのまま重ねる）" : xy ? `横 ${Math.round(p.x)}・縦 ${Math.round(p.y)}` : "顔の位置が未設定";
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
  const end = () => { if (!drag) return; drag = null; writeFacePos(name, sel.costume, xy); };
  face.addEventListener("pointerup", end); face.addEventListener("pointercancel", end);
  let t = null;
  face.addEventListener("keydown", e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || same) return;
    e.preventDefault();
    const k = e.shiftKey ? 10 : 1, p = xy || { x: 0, y: 0 };
    xy = { x: p.x + d[0] * k, y: p.y + d[1] * k }; place();
    clearTimeout(t); t = setTimeout(() => writeFacePos(name, sel.costume, xy, true), 400);
  });
}
// config.md に書き込む：服装ごとの位置があればその行、なければ「顔の位置」の行（なければキャラの見出しの直後に足す）
function writeFacePos(name, costume, xy, keepFocus) {
  if (!xy) return;
  const ch = cfg.chars[name], lines = edC.value.split("\n"), text = `横=${xy.x} 縦=${xy.y}`;
  if (ch.bodyPos[costume]) {
    const i = ch.bodyLines[costume] - 1;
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
