// ---------- 端末をつなぐ：パソコンとスマホを直接つないで、作品（シナリオ・config.md・素材）を送り合う ----------
// 作品の中身は WebRTC で端末どうし直接やり取りし、どこにも保存しない。
// つなぐための合図（接続情報の短い文）だけ、公開の中継（ntfy.sh）を通す。テストでは window.HAGOROMO_SIGNAL で差し替える

// ---- QR コード（バイトモード・誤り訂正 M・型番 1〜10）。つなぐための URL を出すだけなので、ライブラリを使わず小さく作る ----
const QR_ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const QR_BLK_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
function qrGfMul(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 0xff; }
function qrRsDivisor(d) {
  const r = new Array(d).fill(0); r[d - 1] = 1; let root = 1;
  for (let i = 0; i < d; i++) { for (let j = 0; j < d; j++) { r[j] = qrGfMul(r[j], root); if (j + 1 < d) r[j] ^= r[j + 1]; } root = qrGfMul(root, 2); }
  return r;
}
function qrRsRemainder(data, div) {
  const r = new Array(div.length).fill(0);
  for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= qrGfMul(c, f); }); }
  return r;
}
function qrRawModules(v) { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; }
const qrDataCodewords = v => Math.floor(qrRawModules(v) / 8) - QR_ECC_M[v] * QR_BLK_M[v];
function qrAlign(v) {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, out = [6];
  for (let p = v * 4 + 10; out.length < n; p -= step) out.splice(1, 0, p);
  return out;
}
function qrFormatBits(mask) { // 誤り訂正 M は 00
  const data = (0 << 3) | mask; let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
// 文字列から、モジュール（true が黒）の2次元配列を作る
function qrEncode(text, forceMask = -1) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1; while (v <= 10 && 4 + (v <= 9 ? 8 : 16) + 8 * bytes.length > qrDataCodewords(v) * 8) v++;
  if (v > 10) throw new Error("QR コードに入りきりません");
  const bits = [], put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(bytes.length, v <= 9 ? 8 : 16); bytes.forEach(b => put(b, 8));
  const cap = qrDataCodewords(v) * 8;
  put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
  for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  // 誤り訂正：ブロックに分けて訂正符号を付け、互い違いに並べる
  const nb = QR_BLK_M[v], el = QR_ECC_M[v], raw = Math.floor(qrRawModules(v) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = qrRsDivisor(el), blocks = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const dat = data.slice(k, k + shortLen - el + (i < nShort ? 0 : 1)); k += dat.length;
    const ecc = qrRsRemainder(dat, div); if (i < nShort) dat.push(0);
    blocks.push(dat.concat(ecc));
  }
  const all = [];
  for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - el || j >= nShort) all.push(b[i]); });
  // 決まった模様
  const size = v * 4 + 17, mod = [...Array(size)].map(() => Array(size).fill(false)), fn = [...Array(size)].map(() => Array(size).fill(false));
  const setF = (x, y, d) => { mod[y][x] = d; fn[y][x] = true; };
  for (let i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]])
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) setF(x, y, d !== 2 && d !== 4);
    }
  const al = qrAlign(v), na = al.length;
  for (let i = 0; i < na; i++) for (let j = 0; j < na; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setF(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const drawFormat = mask => {
    const b = qrFormatBits(mask), bit = i => ((b >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) setF(8, i, bit(i));
    setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8));
    for (let i = 9; i < 15; i++) setF(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) setF(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) setF(8, size - 15 + i, bit(i));
    setF(8, size - 8, true);
  };
  drawFormat(0);
  if (v >= 7) {
    let rem = v; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const b = (v << 12) | rem;
    for (let i = 0; i < 18; i++) { const d = ((b >>> i) & 1) !== 0, a = size - 11 + i % 3, c = Math.floor(i / 3); setF(a, c, d); setF(c, a, d); }
  }
  // データを右下から2列ずつ、上下に折り返しながら置く
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
      if (!fn[y][x] && i < all.length * 8) { mod[y][x] = ((all[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0; i++; }
    }
  }
  const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
  const apply = m => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASK[m](x, y)) mod[y][x] = !mod[y][x]; };
  // 読み取りやすい模様を選ぶ（同じ色の連続・2×2 の塊・白黒の偏りが少ないもの）
  const penalty = () => {
    let p = 0, dark = 0;
    for (let a = 0; a < size; a++) for (const row of [true, false]) {
      let run = 1;
      for (let b = 1; b <= size; b++) {
        const same = b < size && (row ? mod[a][b] === mod[a][b - 1] : mod[b][a] === mod[b - 1][a]);
        if (same) run++; else { if (run >= 5) p += run - 2; run = 1; }
      }
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (mod[y][x]) dark++;
      if (x < size - 1 && y < size - 1) { const c = mod[y][x]; if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3; }
    }
    return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  };
  let best = forceMask, bestP = Infinity;
  if (best < 0) for (let m = 0; m < 8; m++) { apply(m); drawFormat(m); const p = penalty(); if (p < bestP) { bestP = p; best = m; } apply(m); }
  apply(best); drawFormat(best);
  return mod;
}
function qrCanvas(text, scale = 6) {
  const m = qrEncode(text), n = m.length, q = 4, c = document.createElement("canvas");
  c.width = c.height = (n + q * 2) * scale;
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#000";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) g.fillRect((x + q) * scale, (y + q) * scale, scale, scale);
  return c;
}

// ---- 合図の中継（ntfy.sh）。テストでは window.HAGOROMO_SIGNAL に差し替える ----
const LINK_SIG = window.HAGOROMO_SIGNAL || {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
  listen(topic, onMsg) {
    return new Promise((res, rej) => {
      const es = new EventSource(`https://ntfy.sh/${topic}/sse`);
      const t = setTimeout(() => { es.close(); rej(new Error("中継につながりません")); }, 10000);
      es.onopen = () => { clearTimeout(t); res(() => es.close()); };
      es.onmessage = e => { try { const d = JSON.parse(e.data); if (d.event === "message") onMsg(JSON.parse(d.message)); } catch (err) {} };
    });
  },
  async send(topic, obj) {
    const r = await fetch(`https://ntfy.sh/${topic}`, { method: "POST", body: JSON.stringify(obj) });
    if (!r.ok) throw new Error("中継に送れません（HTTP " + r.status + "）");
  },
};
const LINK_EDITOR_URL = "https://kawa0x0a.github.io/HagoromoEngine/";
const LINK_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 読み間違えやすい 0 O 1 I を外す
const LINK = { state: "idle", code: "", me: Math.random().toString(36).slice(2, 10), pc: null, ch: null, stopSig: null, peerName: "", busy: false, progress: "", undo: null, err: "" };
const linkMyName = () => matchMedia("(pointer: coarse)").matches ? "スマホ" : "パソコン";
const linkTopic = code => "hagoromo-link-" + code.toLowerCase();
function linkUrl(code) {
  const own = /^https?:$/.test(location.protocol) && window.top === window && !/claude\.ai$/.test(location.hostname);
  return (own ? location.origin + location.pathname : LINK_EDITOR_URL) + "#link=" + code;
}
function linkReset(keepPanel) {
  if (LINK.stopSig) { try { LINK.stopSig(); } catch (e) {} LINK.stopSig = null; }
  if (LINK.ch) { try { LINK.ch.close(); } catch (e) {} LINK.ch = null; }
  if (LINK.pc) { try { LINK.pc.close(); } catch (e) {} LINK.pc = null; }
  clearTimeout(LINK.timer); LINK.busy = false; LINK.progress = "";
  LINK.state = "idle"; LINK.code = ""; LINK.peerName = "";
  updateLinkChip(); if (keepPanel) renderLink();
}
function linkFail(msg) { linkReset(); LINK.state = "error"; LINK.err = msg; renderLink(); }
// 接続情報は、候補を集め終わってから1回で送る（合図のやり取りを少なくする）
function linkGathered(pc) {
  return new Promise(res => {
    if (pc.iceGatheringState === "complete") return res();
    const t = setTimeout(res, 3000);
    pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); res(); } });
  });
}
function linkNewPc() {
  const pc = new RTCPeerConnection({ iceServers: LINK_SIG.iceServers || [] });
  pc.addEventListener("connectionstatechange", () => {
    if (pc !== LINK.pc) return;
    if (pc.connectionState === "failed") linkFail("つながりませんでした。パソコンとスマホを同じ Wi-Fi につないで、もう一度試してください。");
    if (pc.connectionState === "disconnected" || pc.connectionState === "closed") if (LINK.state === "connected") { linkReset(); LINK.state = "error"; LINK.err = "接続が切れました。もう一度つないでください。"; renderLink(); }
  });
  LINK.pc = pc; return pc;
}
// コードを出して待つ側
async function linkHost() {
  linkReset();
  LINK.code = [...crypto.getRandomValues(new Uint8Array(6))].map(b => LINK_CHARS[b % LINK_CHARS.length]).join("");
  LINK.state = "hosting"; renderLink();
  const topic = linkTopic(LINK.code);
  try {
    LINK.stopSig = await LINK_SIG.listen(topic, async m => {
      if (!m || m.from === LINK.me) return;
      if (m.t === "hello" && LINK.state === "hosting") {
        LINK.state = "connecting"; LINK.peer = m.from; renderLink();
        const pc = linkNewPc(), ch = pc.createDataChannel("hagoromo", { ordered: true });
        linkUseChannel(ch);
        await pc.setLocalDescription(await pc.createOffer());
        await linkGathered(pc);
        await LINK_SIG.send(topic, { t: "offer", from: LINK.me, to: m.from, sdp: pc.localDescription.sdp });
        LINK.timer = setTimeout(() => { if (LINK.state === "connecting") linkFail("つながりませんでした。パソコンとスマホを同じ Wi-Fi につないで、もう一度試してください。"); }, 30000);
      }
      if (m.t === "answer" && m.to === LINK.me && LINK.pc) await LINK.pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
    });
  } catch (e) { linkFail(`つなぐための中継に接続できませんでした（${e.message}）。インターネットにつながっているか確かめてください。`); }
}
// コードを入れてつなぐ側
async function linkJoin(code) {
  code = (code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6) { notify("コードは6文字です。", "err"); return; }
  linkReset(); LINK.code = code; LINK.state = "connecting"; renderLink();
  const topic = linkTopic(code);
  try {
    LINK.stopSig = await LINK_SIG.listen(topic, async m => {
      if (!m || m.to !== LINK.me || m.t !== "offer" || LINK.pc) return;
      const pc = linkNewPc();
      pc.addEventListener("datachannel", e => linkUseChannel(e.channel));
      await pc.setRemoteDescription({ type: "offer", sdp: m.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await linkGathered(pc);
      await LINK_SIG.send(topic, { t: "answer", from: LINK.me, to: m.from, sdp: pc.localDescription.sdp });
    });
    await LINK_SIG.send(topic, { t: "hello", from: LINK.me });
    LINK.timer = setTimeout(() => { if (LINK.state === "connecting") linkFail("相手の端末が見つかりませんでした。コードが合っているか、相手のエディタでコードを出したままにしているか確かめてください。"); }, 30000);
  } catch (e) { linkFail(`つなぐための中継に接続できませんでした（${e.message}）。インターネットにつながっているか確かめてください。`); }
}

// ---- つながったあと：作品を送る・受け取る ----
const LINK_CHUNK = 16384;
const linkHashes = new WeakMap();
async function linkHash(file) {
  if (!linkHashes.has(file)) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
    linkHashes.set(file, [...h.slice(0, 16)].map(b => b.toString(16).padStart(2, "0")).join(""));
  }
  return linkHashes.get(file);
}
function linkUniqueAssets() {
  const seen = new Set(), out = [];
  for (const a of assets.values()) if (!seen.has(a.file)) { seen.add(a.file); out.push({ path: a.path || a.file.name, file: a.file }); }
  return out;
}
let linkIn = null; // 受け取り中の作品
function linkUseChannel(ch) {
  ch.binaryType = "arraybuffer"; ch.bufferedAmountLowThreshold = 1 << 20; LINK.ch = ch;
  ch.addEventListener("open", () => {
    clearTimeout(LINK.timer);
    if (LINK.stopSig) { try { LINK.stopSig(); } catch (e) {} LINK.stopSig = null; } // つながったら中継は使わない
    LINK.state = "connected"; linkSend({ t: "hi", name: linkMyName() }); renderLink(); updateLinkChip();
  });
  ch.addEventListener("close", () => { if (LINK.ch === ch && LINK.state === "connected") { linkReset(); LINK.state = "error"; LINK.err = "接続が切れました。もう一度つないでください。"; renderLink(); } });
  ch.addEventListener("message", e => linkOnMessage(e.data).catch(err => { LINK.busy = false; LINK.progress = ""; notify(`受け取れませんでした（${err.message}）`, "err"); renderLink(); }));
}
// 長い文（シナリオなど）は、端末によって1回に送れる大きさが違うので、分けて送る
function linkSend(obj) {
  const s = JSON.stringify(obj), N = 15000;
  if (s.length <= N) { LINK.ch.send(s); return; }
  for (let i = 0; i < s.length; i += N) LINK.ch.send(JSON.stringify({ t: "seg", d: s.slice(i, i + N), end: i + N >= s.length }));
}
async function linkWaitBuffer() {
  const ch = LINK.ch;
  if (ch.bufferedAmount < 4 << 20) return;
  await new Promise(res => { const f = () => { ch.removeEventListener("bufferedamountlow", f); res(); }; ch.addEventListener("bufferedamountlow", f); });
}
// 相手へ送る：まず中身の一覧を送り、相手が持っていない素材だけを送る
async function linkPush() {
  if (LINK.state !== "connected" || LINK.busy) return;
  LINK.busy = true; LINK.progress = "送る準備をしています…"; renderLink();
  scnSave();
  const list = linkUniqueAssets(), items = [];
  for (const a of list) items.push({ path: a.path, size: a.file.size, type: a.file.type, hash: await linkHash(a.file) });
  LINK.outFiles = new Map(); list.forEach((a, i) => LINK.outFiles.set(items[i].hash, a.file));
  linkSend({ t: "manifest", scenario: SCN.files.map(f => ({ name: f.name, text: f.text })), cur: SCN.files[SCN.cur] && SCN.files[SCN.cur].name, config: edC.value, assets: items, from: linkMyName() });
}
async function linkSendFiles(hashes) {
  const files = hashes.map(h => LINK.outFiles.get(h)).filter(Boolean), total = files.reduce((s, f) => s + f.size, 0);
  let sent = 0;
  for (const h of hashes) {
    const f = LINK.outFiles.get(h); if (!f) continue;
    linkSend({ t: "file", hash: h, size: f.size });
    for (let o = 0; o < f.size; o += LINK_CHUNK * 64) {
      const buf = await f.slice(o, o + LINK_CHUNK * 64).arrayBuffer();
      for (let k = 0; k < buf.byteLength; k += LINK_CHUNK) { await linkWaitBuffer(); LINK.ch.send(buf.slice(k, k + LINK_CHUNK)); }
      sent += buf.byteLength; LINK.progress = `素材を送っています… ${mb(sent)} / ${mb(total)}`; renderLinkProgress();
    }
  }
  linkSend({ t: "done" });
}
async function linkOnMessage(data) {
  if (typeof data !== "string") { // 素材の中身
    if (!linkIn || !linkIn.cur) return;
    linkIn.cur.parts.push(data); linkIn.cur.got += data.byteLength; linkIn.got += data.byteLength;
    if (linkIn.cur.got >= linkIn.cur.size) { linkIn.files.set(linkIn.cur.hash, linkIn.cur.parts); linkIn.cur = null; }
    LINK.progress = `${LINK.peerName || "相手"}から受け取っています… ${mb(linkIn.got)} / ${mb(linkIn.total)}`; renderLinkProgress();
    return;
  }
  let m = JSON.parse(data);
  if (m.t === "seg") { LINK.seg = (LINK.seg || "") + m.d; if (!m.end) return; m = JSON.parse(LINK.seg); LINK.seg = ""; }
  if (m.t === "hi") { LINK.peerName = m.name; renderLink(); updateLinkChip(); }
  else if (m.t === "pull") linkPush();
  else if (m.t === "manifest") {
    // 持っている素材（同じ中身）は送ってもらわない
    LINK.busy = true;
    const have = new Map();
    for (const a of linkUniqueAssets()) have.set(await linkHash(a.file), a.file);
    const need = [...new Set(m.assets.filter(a => !have.has(a.hash)).map(a => a.hash))];
    const total = m.assets.filter(a => need.includes(a.hash)).reduce((s, a, i, arr) => arr.findIndex(b => b.hash === a.hash) === i ? s + a.size : s, 0);
    linkIn = { m, have, files: new Map(), cur: null, got: 0, total };
    LINK.progress = need.length ? `${m.from || "相手"}から受け取っています…` : "受け取っています…"; renderLink();
    linkSend({ t: "need", hashes: need });
  }
  else if (m.t === "need") { await linkSendFiles(m.hashes); }
  else if (m.t === "file") { linkIn.cur = { hash: m.hash, size: m.size, got: 0, parts: [] }; if (!m.size) { linkIn.files.set(m.hash, []); linkIn.cur = null; } }
  else if (m.t === "done") {
    if (linkIn) { await linkApply(linkIn); linkIn = null; linkSend({ t: "applied" }); }
  }
  else if (m.t === "applied") { LINK.busy = false; LINK.progress = ""; notify(`${LINK.peerName || "相手"}へ送りました。`); renderLink(); }
}
// 受け取った作品で、今の内容を置き換える（前の内容は「受け取る前に戻す」で戻せる）
async function linkApply(inc) {
  const m = inc.m;
  const list = m.assets.map(a => {
    const file = inc.have.get(a.hash) || new File(inc.files.get(a.hash) || [], a.path.split("/").pop(), { type: a.type || mimeOf(a.path) || "application/octet-stream" });
    if (!inc.have.has(a.hash)) linkHashes.set(file, a.hash);
    return { path: a.path, file };
  });
  scnSave();
  LINK.undo = { scenario: SCN.files.map(f => ({ name: f.name, text: f.text })), cur: SCN.files[SCN.cur] && SCN.files[SCN.cur].name, config: edC.value, assets: linkUniqueAssets(), from: m.from };
  const added = await linkReplace({ scenario: m.scenario, cur: m.cur, config: m.config, assets: list });
  LINK.busy = false; LINK.progress = "";
  notify(`${m.from || "相手"}から受け取りました：シナリオ ${m.scenario.length}ファイル・素材 ${list.length}件（新しく届いた素材 ${added}件）。`);
  renderLink();
}
async function linkReplace({ scenario, cur, config, assets: list }) {
  const ci = Math.max(0, scenario.findIndex(f => f.name === cur));
  scnSetFiles(scenario.length ? scenario : [{ name: "scenario.md", text: "" }], ci);
  edC.value = config;
  let added = 0;
  if (typeof proj !== "undefined" && proj) {
    // 作業フォルダ：シナリオと config.md を書き込み、新しい・変わった素材をフォルダに書く（フォルダのファイルは消さない）
    markDirty("config"); SCN.files.forEach(f => markDirty("scenario", f.name)); await saveProject();
    const now = new Map(); for (const a of linkUniqueAssets()) now.set(a.path.toLowerCase(), a.file);
    for (const a of list) {
      const old = now.get(a.path.toLowerCase());
      if (old && old === a.file) continue;
      if (old && (await linkHash(old)) === (await linkHash(a.file))) continue;
      await writePath(a.path, a.file); added++;
    }
    await rescanAssets(true);
  } else {
    scnSave(); store.set("hagoromo.config", config);
    const want = new Map(list.map(a => [a.path.toLowerCase(), a]));
    const gone = linkUniqueAssets().filter(a => { const w = want.get(a.path.toLowerCase()); return !w || w.file !== a.file; }).map(a => a.file);
    if (gone.length) removeAssets(gone);
    const have = new Set(linkUniqueAssets().map(a => a.file));
    const fresh = list.filter(a => !have.has(a.file));
    added = fresh.length;
    if (fresh.length) addAssetEntries(fresh, { persist: true, replay: false });
  }
  compile(); play(lastStartLine, true);
  return added;
}
async function linkUndo() {
  const u = LINK.undo; if (!u) return;
  LINK.undo = null;
  await linkReplace(u);
  notify("受け取る前の内容に戻しました。");
  renderLink();
}

// ---- 画面 ----
function updateLinkChip() {
  const b = $("#linkBtn"); if (!b) return;
  b.classList.toggle("on", LINK.state === "connected");
  b.textContent = LINK.state === "connected" ? `${LINK.peerName || "相手"}とつながっています` : "端末とつなぐ";
}
function renderLinkProgress() { const p = $("#linkProgress"); if (p) p.textContent = LINK.progress; }
function renderLink() {
  const body = $("#linkBody"); if (!body) return;
  const peer = LINK.peerName || (linkMyName() === "スマホ" ? "パソコン" : "スマホ");
  let html = "";
  if (LINK.state === "idle" || LINK.state === "error") {
    html = `${LINK.state === "error" ? `<p class="lk-err">${esc(LINK.err)}</p>` : ""}
      <p>パソコンとスマホのエディタを直接つないで、シナリオ・config.md・素材を送り合います。作品の中身はどこにも保存されません（つなぐための短い合図だけ、公開の中継サービスを通します）。両方の端末でエディタを開き、できれば同じ Wi-Fi につないでください。</p>
      <div class="lk-row"><button type="button" class="btn primary" id="linkHostBtn">コードを出して待つ</button><span class="sub">もう一方の端末で QR コードを読むか、コードを入れます</span></div>
      <div class="lk-row"><input id="linkCodeIn" maxlength="7" placeholder="コード（6文字）" autocomplete="off" autocapitalize="characters"><button type="button" class="btn" id="linkJoinBtn">コードを入れてつなぐ</button></div>`;
  } else if (LINK.state === "hosting") {
    html = `<p>もう一方の端末のカメラでこの QR コードを読むか、そのエディタの「端末とつなぐ」で下のコードを入れてください。</p>
      <div class="lk-qr" id="linkQr"></div><p class="lk-code">${LINK.code.slice(0, 3)} ${LINK.code.slice(3)}</p>
      <p class="sub lk-url">${esc(linkUrl(LINK.code))}</p>
      <div class="lk-row"><button type="button" class="btn" id="linkCancel">やめる</button></div>`;
  } else if (LINK.state === "connecting") {
    html = `<p>つないでいます…（コード ${esc(LINK.code)}）</p><div class="lk-row"><button type="button" class="btn" id="linkCancel">やめる</button></div>`;
  } else if (LINK.state === "connected") {
    html = `<p class="lk-ok">${esc(peer)}とつながっています。</p>
      <div class="lk-row"><button type="button" class="btn primary" id="linkPushBtn"${LINK.busy ? " disabled" : ""}>${esc(peer)}へ送る</button><button type="button" class="btn" id="linkPullBtn"${LINK.busy ? " disabled" : ""}>${esc(peer)}から受け取る</button></div>
      <p class="sub">送ると、相手のシナリオ・config.md・素材をこの端末と同じにします。素材は相手が持っていないものだけを送ります。受け取った側は「受け取る前に戻す」で元に戻せます。</p>
      <p class="sub" id="linkProgress">${esc(LINK.progress)}</p>
      ${LINK.undo ? `<div class="lk-row"><button type="button" class="btn sm" id="linkUndoBtn">受け取る前に戻す</button></div>` : ""}
      <div class="lk-row"><button type="button" class="btn sm" id="linkCut">切る</button></div>`;
  }
  body.innerHTML = html;
  const on = (id, f) => { const e = $(id); if (e) e.addEventListener("click", f); };
  on("#linkHostBtn", linkHost);
  on("#linkJoinBtn", () => linkJoin($("#linkCodeIn").value));
  const ci = $("#linkCodeIn"); if (ci) ci.addEventListener("keydown", e => { if (e.key === "Enter") linkJoin(ci.value); });
  on("#linkCancel", () => linkReset(true));
  on("#linkCut", () => linkReset(true));
  on("#linkPushBtn", linkPush);
  on("#linkPullBtn", () => { if (LINK.busy) return; LINK.busy = true; LINK.progress = "受け取りを頼んでいます…"; renderLink(); linkSend({ t: "pull" }); });
  on("#linkUndoBtn", linkUndo);
  const q = $("#linkQr");
  if (q) { try { q.append(qrCanvas(linkUrl(LINK.code))); } catch (e) { q.textContent = "QR コードを作れませんでした。コードを入れてつないでください。"; } }
}
function openLinkPanel() { $("#linkPanel").hidden = false; renderLink(); }
$("#linkBtn").addEventListener("click", () => { const p = $("#linkPanel"); if (p.hidden) openLinkPanel(); else p.hidden = true; });
$("#linkClose").addEventListener("click", () => { $("#linkPanel").hidden = true; });
// QR コードから開いたとき（#link=コード）は、そのままつなぐ
(() => {
  const m = location.hash.match(/(?:^#|&)link=([A-Za-z0-9]{6})/);
  if (!m) return;
  try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
  openLinkPanel(); linkJoin(m[1]);
})();
