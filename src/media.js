
// ---------- 音声と動画の診断：長さ・1秒あたりのデータ量・チャンネル・解像度・すぐ再生できるか（エディタ） ----------
const MEDIA_INFO = new WeakMap(); // File → Promise<情報>
// 種類ごとの目安（kbps）。これを大きく超えるものは、作り直すと軽くなる
const MEDIA_TARGET = { bgm: 128, se: 96, voice: 56, video: 2500 };
const fmtSec = t => t == null || !isFinite(t) ? "—" : t >= 60 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}` : `${t.toFixed(1)}秒`;
const extOf = f => (f.name.match(/\.([a-z0-9]+)$/i) || [, ""])[1].toLowerCase();

async function audioInfo(f) {
  const info = { ext: extOf(f) };
  try {
    const ctx = new OfflineAudioContext(1, 1, 44100);
    const buf = await ctx.decodeAudioData(await f.arrayBuffer());
    info.duration = buf.duration; info.channels = buf.numberOfChannels;
    if (buf.numberOfChannels === 2) { // 左右がほぼ同じなら、見かけだけのステレオ
      const l = buf.getChannelData(0), r = buf.getChannelData(1), step = Math.max(1, Math.floor(l.length / 20000));
      let diff = 0; for (let i = 0; i < l.length; i += step) diff = Math.max(diff, Math.abs(l[i] - r[i]));
      info.fakeStereo = diff < 0.002;
    }
  } catch {
    info.duration = await new Promise(res => { const a = new Audio(); a.preload = "metadata"; a.onloadedmetadata = () => res(a.duration); a.onerror = () => res(null); a.src = URL.createObjectURL(f); });
  }
  return info;
}

// MP4 / MOV の箱（box）を順に読み、moov（再生に必要な情報）が mdat（中身）より前にあるか、コーデック・大きさ・長さを調べる
async function mp4Info(f) {
  const boxes = []; let off = 0, moov = null;
  while (off + 8 <= f.size && boxes.length < 64) {
    const h = new DataView(await f.slice(off, off + 16).arrayBuffer());
    let size = h.getUint32(0); const type = String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7));
    if (size === 1 && h.byteLength >= 16) size = Number(h.getBigUint64(8)); else if (size === 0) size = f.size - off;
    if (size < 8) break;
    boxes.push(type);
    if (type === "moov" && size < 64 * 1048576) moov = new Uint8Array(await f.slice(off, off + size).arrayBuffer());
    off += size;
  }
  if (!boxes.length || !/^(ftyp|moov|mdat|free|wide|skip)$/.test(boxes[0])) return null;
  const info = { faststart: boxes.indexOf("moov") >= 0 && (boxes.indexOf("mdat") < 0 || boxes.indexOf("moov") < boxes.indexOf("mdat")) };
  if (moov) {
    const dv = new DataView(moov.buffer), find = (t, from = 0) => { for (let i = from; i < moov.length - 4; i++) if (moov[i] === t.charCodeAt(0) && moov[i + 1] === t.charCodeAt(1) && moov[i + 2] === t.charCodeAt(2) && moov[i + 3] === t.charCodeAt(3)) return i; return -1; };
    const mv = find("mvhd");
    if (mv > 0) { const v = moov[mv + 4], ts = v ? dv.getUint32(mv + 24) : dv.getUint32(mv + 16), du = v ? Number(dv.getBigUint64(mv + 28)) : dv.getUint32(mv + 20); if (ts) info.duration = du / ts; }
    for (let i = find("tkhd"); i > 0; i = find("tkhd", i + 4)) {
      const size = dv.getUint32(i - 4), w = dv.getUint32(i - 4 + size - 8) / 65536, h = dv.getUint32(i - 4 + size - 4) / 65536;
      if (w > (info.width || 0)) { info.width = Math.round(w); info.height = Math.round(h); }
    }
    info.codec = ["avc1", "avc3", "hvc1", "hev1", "av01", "vp09"].find(c => find(c) > 0) || null;
  }
  return info;
}
async function videoInfo(f) {
  const info = { ext: extOf(f) };
  if (/^(mp4|m4v|mov)$/.test(info.ext)) Object.assign(info, await mp4Info(f).catch(() => null) || {});
  if (!info.width || !info.duration) {
    const m = await new Promise(res => {
      const v = document.createElement("video"); v.preload = "metadata"; v.muted = true;
      const t = setTimeout(() => res(null), 4000);
      v.onloadedmetadata = () => { clearTimeout(t); res({ width: v.videoWidth, height: v.videoHeight, duration: v.duration }); };
      v.onerror = () => { clearTimeout(t); res(null); };
      v.src = URL.createObjectURL(f);
    });
    if (m) { info.width = info.width || m.width; info.height = info.height || m.height; info.duration = info.duration || m.duration; }
  }
  if (info.ext === "webm" && !info.codec) info.codec = "webm";
  return info;
}
function mediaInfo(f, kind) {
  if (!MEDIA_INFO.has(f)) MEDIA_INFO.set(f, (kind === "video" ? videoInfo(f) : audioInfo(f)).catch(() => ({ ext: extOf(f) })));
  return MEDIA_INFO.get(f);
}

// 気づいたことと、目安まで下げたときに減らせる容量
function mediaAdvice(kind, f, info, loop) {
  const tips = [], kbps = info.duration ? f.size * 8 / info.duration / 1000 : null;
  const tip = (level, msg) => tips.push({ level, msg });
  if (kind === "video") {
    if (info.faststart === false) tip("warn", "再生に必要な情報がファイルの最後にあり、全部読むまで再生が始まらないことがあります。ffmpeg の <code>-movflags +faststart</code> で直せます");
    if (info.codec === "hvc1" || info.codec === "hev1") tip("warn", "HEVC（H.265）は、パソコンの Chrome や Firefox で再生できないことがあります。H.264 にしてください");
    if (info.codec === "av01") tip("info", "AV1 は古い iPhone や Mac では再生できません。H.264 の MP4 が無難です");
    if (info.codec === "webm" || info.codec === "vp09") tip("info", "WebM・VP9 は古い iPhone（iOS 16 以前）で再生できないことがあります。H.264 の MP4 が無難です");
    if (info.height > 720) tip("info", `${info.width}×${info.height} です。スマホ向けなら 1280×720 で十分で、容量は半分ほどになります`);
    if (kbps > 4000) tip("warn", `1秒あたり ${Math.round(kbps)}kbps と重めです。720p なら 2000〜3000kbps で十分です`);
  } else {
    if (/^(wav|flac|aiff?)$/.test(info.ext)) tip("warn", "圧縮していない形式です。m4a（AAC）か ogg（Opus）にすると 1/5〜1/10 になります");
    if (kind !== "bgm" && info.channels === 2) tip("warn", info.fakeStereo ? "左右が同じ音のステレオです。モノラルにすると半分になります" : `${kind === "voice" ? "ボイス" : "効果音"}はモノラルで十分なことがほとんどです`);
    if (kind === "bgm" && info.fakeStereo) tip("info", "左右が同じ音のステレオです。モノラルにすると半分になります");
    if (kbps && kbps > MEDIA_TARGET[kind] * 1.5 && !/^(wav|flac|aiff?)$/.test(info.ext)) tip("warn", `1秒あたり ${Math.round(kbps)}kbps です。${kind === "bgm" ? "BGM は 128kbps" : kind === "voice" ? "ボイスは 48〜64kbps" : "効果音は 96kbps"} ほどで十分です`);
    if (kind === "bgm" && loop && loop.end != null && info.duration && loop.end > info.duration + 0.05) tip("warn", `ループの終わり（${loop.end}秒）が曲の長さ（${info.duration.toFixed(1)}秒）を超えています`);
    if (kind === "bgm" && !loop && info.duration > 150) tip("info", "曲の中でループを何周か入れているなら、<code>ループ=始まり-終わり</code> を書いて1周分だけにすると軽くなります");
  }
  let save = 0;
  if (info.duration && MEDIA_TARGET[kind]) {
    const target = MEDIA_TARGET[kind] * (kind === "bgm" && info.fakeStereo ? 0.5 : 1) * 1000 / 8 * info.duration;
    if (tips.some(t => t.level === "warn")) save = Math.max(0, f.size - target);
  }
  return { tips, kbps, save };
}

function renderMediaInfo() {
  const box = $("#mediaInfo"); if (!box) return;
  const u = analyzeUsage(), items = [];
  const bgmName = {}; for (const [k, p] of Object.entries(cfg.bgm)) bgmName[normPath(p)] = k;
  for (const [p, kind] of u.used) if (["bgm", "se", "voice", "video"].includes(kind)) { const f = resolveFile(p); if (f) items.push({ p, kind, f }); }
  if (!items.length) { box.innerHTML = `<p class="sub">シナリオで使う音声・動画を読み込むと、ここで重さを調べます。</p>`; return; }
  const gen = (renderMediaInfo.gen = (renderMediaInfo.gen || 0) + 1);
  box.innerHTML = `<div class="stats"><div><span>音声と動画</span><b>${items.length}件・${mb(items.reduce((a, x) => a + x.f.size, 0))}</b></div><div class="media-save"><span>目安まで下げると</span><b>調べています…</b></div></div>
    <div class="tw"><table class="atable mtable"><tr><th>ファイル</th><th>種類</th><th>長さ</th><th>容量</th><th>kbps</th><th>内容</th></tr>
    ${items.map((x, i) => `<tr data-i="${i}"><td><code>${esc(x.p.split("/").pop())}</code></td><td>${KIND_JA[x.kind]}</td><td class="n m-dur">…</td><td class="n">${mb(x.f.size)}</td><td class="n m-kbps"></td><td class="m-what"></td></tr><tr class="m-tips" data-t="${i}" hidden><td colspan="6"></td></tr>`).join("")}
    </table></div>`;
  let saved = 0, left = items.length;
  items.forEach((x, i) => mediaInfo(x.f, x.kind).then(info => {
    if (gen !== renderMediaInfo.gen) return;
    const a = mediaAdvice(x.kind, x.f, info, x.kind === "bgm" ? cfg.bgmLoop[bgmName[x.p]] : null);
    const row = box.querySelector(`tr[data-i="${i}"]`), tr = box.querySelector(`tr[data-t="${i}"]`);
    row.querySelector(".m-dur").textContent = fmtSec(info.duration);
    row.querySelector(".m-kbps").textContent = a.kbps ? Math.round(a.kbps) : "—";
    row.querySelector(".m-what").textContent = x.kind === "video"
      ? [info.width ? `${info.width}×${info.height}` : null, { avc1: "H.264", avc3: "H.264", hvc1: "HEVC", hev1: "HEVC", av01: "AV1", vp09: "VP9", webm: "WebM" }[info.codec], info.faststart === true ? "すぐ再生できる" : null].filter(Boolean).join("・")
      : [info.ext.toUpperCase(), info.channels ? (info.channels === 1 ? "モノラル" : info.channels === 2 ? "ステレオ" : `${info.channels}ch`) : null].filter(Boolean).join("・");
    if (a.tips.length) { tr.hidden = false; tr.firstElementChild.innerHTML = `<ul class="flist">${a.tips.map(t => `<li class="${t.level}">${t.msg}</li>`).join("")}</ul>`; }
    saved += a.save;
    if (!--left) box.querySelector(".media-save b").textContent = saved > 0 ? `約 ${mb(saved)} 減` : "問題なし";
  }));
}
