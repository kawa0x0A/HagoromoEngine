
// ---------- 書き出し時に素材を軽くする（PNG → WebP / JPEG、WAV → MP3）。元の素材と config.md は変えず、zip に入れるものだけ ----------
// 透明な部分がある画像は WebP（透明を保つ）、ない画像は JPEG。音は MP3（lamejs を書き出すときだけ読み込む。ゲームには入らない）
const CONV_PRESETS = {
  high: { label: "高め", q: 0.92, kbps: { bgm: 160, se: 128, voice: 80 } },
  std: { label: "標準", q: 0.85, kbps: { bgm: 128, se: 96, voice: 64 } },
  low: { label: "軽め", q: 0.75, kbps: { bgm: 96, se: 80, voice: 48 } },
};
const MP3_DELAY = 1105; // lamejs で作った MP3 の頭に入る無音（44.1kHz・48kHz のときのサンプル数）。ループ位置をこの分ずらす
function loadConvSel() {
  const d = { on: false, q: "std", shrink: false };
  try { const v = JSON.parse(store.get("hagoromo.exportConv") || "null"); if (v && typeof v === "object") return { ...d, ...v, q: CONV_PRESETS[v.q] ? v.q : "std" }; } catch (e) {}
  return d;
}
let convSel = loadConvSel();
const saveConvSel = () => store.set("hagoromo.exportConv", JSON.stringify(convSel));
const convImgOk = (f, p) => /\.(png|bmp)$/i.test(p) || /^image\/(png|bmp)$/.test(f.type || "");
const convSndOk = (f, p) => /\.wav$/i.test(p) || /^audio\/(wav|x-wav|wave)$/.test(f.type || "");
// 変換できる素材の数（書き出す素材の選択の欄に出す）
function convCount(u) {
  let img = 0, snd = 0;
  for (const [p, k] of u.used) {
    const f = resolveFile(p); if (!f) continue;
    if (k === "img" && convImgOk(f, p)) img++;
    else if ((k === "bgm" || k === "se" || k === "voice") && convSndOk(f, p)) snd++;
  }
  return { img, snd };
}

let lameP = null;
function loadLame() {
  if (window.lamejs) return Promise.resolve(window.lamejs);
  if (!lameP) lameP = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js";
    s.onload = () => window.lamejs ? res(window.lamejs) : rej(new Error("MP3 に変換する部品を読み込めませんでした"));
    s.onerror = () => { lameP = null; rej(new Error("MP3 に変換する部品を読み込めませんでした（ネットにつながっているか確かめてください）")); };
    document.head.append(s);
  });
  return lameP;
}
let webpP = null;
const webpOk = () => webpP || (webpP = new Promise(res => { const c = document.createElement("canvas"); c.width = c.height = 1; c.toBlob(b => res(!!b && b.type === "image/webp"), "image/webp", 0.8); }));
const toBlobP = (c, type, q) => new Promise(res => c.toBlob(res, type, q));
const yieldUi = () => new Promise(r => setTimeout(r, 0));

// 画像：透明な部分があれば WebP、なければ JPEG。縮めるときは、立ち絵は高さ 1080、背景・CG は 1920×1080 に収める
async function convertImage(f, kind, sel) {
  const bmp = await createImageBitmap(f);
  let w = bmp.width, h = bmp.height;
  const s = !sel.shrink ? 1 : kind === "chara" ? Math.min(1, 1080 / h) : kind === "bg" || kind === "cg" ? Math.min(1, 1920 / w, 1080 / h) : 1;
  w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingQuality = "high"; g.drawImage(bmp, 0, 0, w, h); bmp.close && bmp.close();
  const px = g.getImageData(0, 0, w, h).data;
  let alpha = false; for (let i = 3; i < px.length; i += 4) if (px[i] < 255) { alpha = true; break; }
  const q = CONV_PRESETS[sel.q].q;
  let type = alpha ? "image/webp" : "image/jpeg";
  if (alpha && !(await webpOk())) return null; // WebP を作れないブラウザ（iPhone の Safari など）では、透明な画像はそのまま
  const out = await toBlobP(c, type, q);
  if (!out || out.type !== type) return null;
  if (out.size >= f.size && s === 1) return null; // 軽くならなければそのまま
  return { blob: out, ext: type === "image/webp" ? ".webp" : ".jpg", info: { w, h, scaled: s < 1 } };
}
// WAV の標本化周波数（fmt チャンク）。読めなければ 44100
function wavRate(ab) {
  const v = new DataView(ab); let i = 12;
  while (i + 8 <= v.byteLength) {
    const id = String.fromCharCode(v.getUint8(i), v.getUint8(i + 1), v.getUint8(i + 2), v.getUint8(i + 3)), len = v.getUint32(i + 4, true);
    if (id === "fmt " && i + 16 <= v.byteLength) return v.getUint32(i + 12, true);
    i += 8 + len + (len & 1);
  }
  return 44100;
}
// 音：MP3 に。BGM・効果音はステレオのまま（モノラルの音はモノラル）、ボイスはモノラル。48kHz 以外は 44.1kHz にそろえる
async function convertAudio(f, kind, sel) {
  const lame = await loadLame();
  const ab = await f.arrayBuffer(), sr = wavRate(ab) === 48000 ? 48000 : 44100;
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const buf = await new Promise((ok, ng) => new Ctx(1, 1, sr).decodeAudioData(ab, ok, ng));
  const ch = kind === "voice" ? 1 : Math.min(2, buf.numberOfChannels), n = buf.length;
  const src = [...Array(buf.numberOfChannels)].map((_, i) => buf.getChannelData(i));
  const pcm = c => {
    const o = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      let v = ch === 1 && src.length > 1 ? src.reduce((a, d) => a + d[i], 0) / src.length : src[Math.min(c, src.length - 1)][i];
      v = Math.max(-1, Math.min(1, v)); o[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return o;
  };
  const L = pcm(0), R = ch === 2 ? pcm(1) : null;
  const enc = new lame.Mp3Encoder(ch, sr, CONV_PRESETS[sel.q].kbps[kind] || 128), parts = [];
  for (let i = 0, k = 0; i < n; i += 1152, k++) {
    const d = R ? enc.encodeBuffer(L.subarray(i, i + 1152), R.subarray(i, i + 1152)) : enc.encodeBuffer(L.subarray(i, i + 1152));
    if (d.length) parts.push(new Uint8Array(d));
    if (k % 400 === 399) await yieldUi(); // 画面が固まらないように、ときどき手を離す
  }
  const e = enc.flush(); if (e.length) parts.push(new Uint8Array(e));
  const blob = new Blob(parts, { type: "audio/mpeg" });
  if (blob.size >= f.size) return null;
  return { blob, ext: ".mp3", trim: [MP3_DELAY / sr, n / sr] };
}

// 変換した結果は、ブラウザに覚えておく（同じファイル・同じ設定なら次の書き出しで使い回す）
const convMem = new Map();
let convDbP = null;
function convDb() {
  if (!convDbP) convDbP = new Promise(res => {
    try {
      const r = indexedDB.open("hagoromo-conv", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("c");
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
  return convDbP;
}
async function convCache(key, val) {
  const db = await convDb(); if (!db) return null;
  return new Promise(res => {
    try {
      const tx = db.transaction("c", val === undefined ? "readonly" : "readwrite"), st = tx.objectStore("c");
      const r = val === undefined ? st.get(key) : st.put(val, key);
      r.onsuccess = () => res(val === undefined ? r.result || null : true); r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}
// 1つの素材を変換する。変換しない・できないときは null
async function convertAsset(f, p, kind, sel) {
  const img = kind === "chara" || kind === "bg" || kind === "cg" || kind === "img";
  if (img ? !convImgOk(f, p) : !((kind === "bgm" || kind === "se" || kind === "voice") && convSndOk(f, p))) return null;
  const key = [f.name, f.size, f.lastModified, kind, sel.q, img && sel.shrink ? 1 : 0].join("|");
  if (convMem.has(key)) return convMem.get(key);
  let r = await convCache(key);
  if (r === null || r === undefined) {
    r = img ? await convertImage(f, kind, sel) : await convertAudio(f, kind, sel);
    convCache(key, r || { none: true });
  }
  if (r && r.none) r = null;
  convMem.set(key, r);
  return r;
}
