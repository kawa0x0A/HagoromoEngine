// ---------- 素材の試し表示：読み込んだ画像を、シナリオを書き換えずにプレビューに立ち絵として出す（大きさ・位置の確認用） ----------
const TV = { a: "", apos: "center", b: "", bpos: "right", bg: "", msg: true, on: false };
const TV_POS = [["left", "左"], ["center", "中央"], ["right", "右"]];
// 読み込んだ画像（同じファイルは1つにまとめる）
function tvImages() {
  const seen = new Set(), out = [];
  for (const a of assets.values()) if (IMG_EXT.test(a.path) && !seen.has(a.file)) { seen.add(a.file); out.push(a.path); }
  return out.sort((x, y) => x.localeCompare(y, "ja"));
}
function renderTestView() {
  const box = $("#testView"); if (!box) return;
  const imgs = tvImages();
  if (!imgs.length) { box.innerHTML = `<p class="sub">画像を読み込むと、ここから試しに表示できます。</p>`; return; }
  for (const k of ["a", "b", "bg"]) if (TV[k] && !imgs.includes(TV[k])) TV[k] = "";
  if (!TV.a) TV.a = imgs.find(p => /chara|立ち絵|キャラ/i.test(p)) || imgs[0];
  const opts = (cur, none) => (none ? `<option value="">${none}</option>` : "") + imgs.map(p => `<option value="${esc(p)}"${p === cur ? " selected" : ""}>${esc(p)}</option>`).join("");
  const pos = (cur) => TV_POS.map(([v, n]) => `<option value="${v}"${v === cur ? " selected" : ""}>${n}</option>`).join("");
  box.innerHTML = `<div class="parts tv">
    <div class="row"><label>画像1 <select id="tvA">${opts(TV.a)}</select></label><label>位置 <select id="tvApos">${pos(TV.apos)}</select></label></div>
    <div class="row"><label>画像2 <select id="tvB">${opts(TV.b, "（なし）")}</select></label><label>位置 <select id="tvBpos">${pos(TV.bpos)}</select></label></div>
    <div class="row"><label>背景 <select id="tvBg">${opts(TV.bg, "黒")}</select></label><label class="toggle"><input type="checkbox" id="tvMsg"${TV.msg ? " checked" : ""}> メッセージ枠を出す</label></div>
    <div class="row"><button type="button" class="btn sm primary" id="tvShow">プレビューに出す</button><button type="button" class="btn sm" id="tvBack"${TV.on ? "" : " disabled"}>再生に戻す</button></div>
    <div id="tvInfo" class="sub"></div></div>`;
  const bind = (id, k, ev = "change") => $(id).addEventListener(ev, e => { TV[k] = e.target.type === "checkbox" ? e.target.checked : e.target.value; if (TV.on && player.state === "idle") tvShow(); }); // 試し表示の最中だけ、選び直したら出し直す
  bind("#tvA", "a"); bind("#tvApos", "apos"); bind("#tvB", "b"); bind("#tvBpos", "bpos"); bind("#tvBg", "bg"); bind("#tvMsg", "msg");
  $("#tvShow").addEventListener("click", () => tvShow());
  $("#tvBack").addEventListener("click", () => { TV.on = false; play(lastStartLine, true); renderTestView(); });
}
// 「素材」タブの画像のファイル名を押したら、それを画像1にして出す
function tvShowPath(path) { TV.a = path; tvShow(); renderTestView(); const t = $("#testView"); if (t) t.scrollIntoView({ block: "nearest" }); }
async function tvShow() {
  if (rel) { notify("リリース版を検証している間は、試し表示を使えません。", "err"); return; }
  const url = p => { const a = p && lookupAsset(p); return a ? a.url : null; };
  player.stop(); TV.on = true;
  const bg = url(TV.bg);
  if (bg) { const l = document.createElement("div"); l.className = "bgimg"; l.style.backgroundImage = `url("${bg}")`; player.bgLayer.append(l); }
  const shown = [];
  for (const [p, pos] of [[TV.a, TV.apos], [TV.b, TV.bpos]]) {
    const u = url(p); if (!u) continue;
    const el = document.createElement("div"); el.className = "chara pos-" + pos; el.dataset.test = p;
    const img = document.createElement("img"); img.alt = ""; img.className = "body"; img.src = u; el.append(img);
    player.charaLayer.append(el); shown.push({ p, img, el });
  }
  if (TV.msg) {
    player.msg.classList.remove("gone"); player.nameEl.hidden = false; player.nameEl.textContent = "試し表示";
    player.textEl.textContent = "立ち絵の大きさと位置を確かめるための表示です。シナリオは変わりません。";
  }
  const tb = $("#tvBack"); if (tb) tb.disabled = false;
  await Promise.all(shown.map(s => s.img.decode().catch(() => {})));
  // 元の大きさと、標準の画面（横長 1920×1080・縦長 1080×1920）で出したときの大きさ
  const portrait = $("#stage").classList.contains("portrait"), H = portrait ? 1920 : 1080;
  const sh = $("#stage").getBoundingClientRect().height;
  const info = shown.map(({ p, img, el }) => {
    const w = img.naturalWidth, h = img.naturalHeight; if (!h) return `<div><code>${esc(p)}</code>：読み込めませんでした</div>`;
    const dh = el.getBoundingClientRect().height / sh * H, k = dh / h;
    return `<div><code>${esc(p)}</code>：元 ${w}×${h}px → ${portrait ? "1080×1920" : "1920×1080"} の画面で ${Math.round(w * k)}×${Math.round(dh)}px（${k.toFixed(2)}倍）${k > 1.05 ? `<b class="warn">　元の画像より大きく引き伸ばしています（ぼやけて見えます）</b>` : ""}</div>`;
  }).join("");
  const box = $("#tvInfo");
  if (box) box.innerHTML = info + `<div>立ち絵は、画像の大きさに関係なく画面の高さの${portrait ? "68" : "90"}%に合わせ、下を揃えて出します。</div>`;
}
