const HAGOROMO_VERSION = "0.5";
const HAGOROMO_FORMAT = 1; // 書き出しデータの形式。読み込むときに確認する

// ---------- asset analysis (どのノードで何の素材を使うか) ----------
const IMG_EXT = /\.(png|jpe?g|webp|avif|gif|svg)$/i;
const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i;
function normPath(p) {
  if (!p) return null;
  const s = String(p).trim().replace(/\\/g, "/").replace(/^(\.\/|\/)+/, "");
  if (!s || s.split("/").includes("..") || /^[a-z]+:/i.test(s)) return null;
  return s;
}
// ボイスのファイル：[v 001] なら # ボイス のフォルダ規則（{キャラ} は話している人）と形式から作る。ファイル名を直接書いてもよい
function voicePath(cfg, n) {
  if (!n || !n.voice) return null;
  const v = cfg.voice || { folder: "voice/{キャラ}/", ext: "m4a" };
  if (looksFile(n.voice)) return normPath(n.voice);
  return normPath(v.folder.replace(/\{キャラ\}/g, n.speaker || "地の文") + n.voice + "." + v.ext);
}
// 背景として出せる画像：# 背景、# CG、またはファイル名
// 書き出しで外した画像（立ち絵なし版の背景・CG など）の代わりに出す黒い画像
const OMIT_IMG = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='9'%3E%3Crect width='16' height='9'/%3E%3C/svg%3E";
// @背景 なし：背景を消して黒い画面にする（そういう名前の背景を登録していれば、そちらを出す）
const isNoBg = (cfg, n) => /^(なし|none)$/i.test(n || "") && !(n in cfg.bg) && !(cfg.cg && n in cfg.cg);
const bgFileOf = (cfg, n) => cfg.bg[n] ?? (cfg.cg && cfg.cg[n]) ?? (looksFile(n) ? n : null);
// 立ち絵：体（服装）があるキャラは、体の上に顔だけの画像を重ねる。ないキャラは表情ごとの1枚絵
const hasBody = ch => !!(ch && ch.costumes && ch.costumes.length);
// @キャラ の引数を、位置・服装・表情に分ける
function charaArgs(ch, args) {
  const r = { face: null, costume: null, pos: null };
  for (const x of args) {
    if (POS[x]) r.pos = POS[x];
    else if (hasBody(ch) && r.costume == null && Object.prototype.hasOwnProperty.call(ch.bodies, x) && x) r.costume = x;
    else if (!r.face) r.face = x;
  }
  return r;
}
const costumeOf = (ch, costume) => costume != null && Object.prototype.hasOwnProperty.call(ch.bodies, costume) ? costume : ch.costumes[0];
// 表示に使うファイル（体、顔の順）
function charaFiles(ch, face, costume) {
  if (!ch) return [];
  const f = ch.faces[face || ch.def || ch.order[0]];
  return hasBody(ch) ? [ch.bodies[costumeOf(ch, costume)], f, ch.front && ch.front.path, ch.restore && ch.restore.path].filter(Boolean) : [f];
}
function cmdAssets(c, cfg, out) {
  const a0 = c.args[0];
  const fileOf = (table, name) => table[name] ?? (looksFile(name) ? name : null);
  const push = (p, kind) => { p = normPath(p); if (p) out.push({ path: p, kind }); };
  switch (c.name) {
    case "bg": push(bgFileOf(cfg, a0), "img"); break;
    case "chara": {
      const ch = cfg.chars[a0]; if (!ch) break;
      const r = charaArgs(ch, c.args.slice(1));
      charaFiles(ch, r.face, r.costume ?? c.costumeGuess).forEach(p => push(p, "img")); break;
    }
    case "bgm": if (a0 && !STOP.has(a0)) push(fileOf(cfg.bgm, a0), "bgm"); break;
    case "se": push(fileOf(cfg.se, a0), "se"); break;
    case "video": push(fileOf(cfg.videos || {}, a0), "video"); break;
    case "layer": if (c.args[1]) push(cfg.images[c.args[1]] ?? (cfg.cg && cfg.cg[c.args[1]]) ?? (looksFile(c.args[1]) ? c.args[1] : null), "img"); break;
    case "screen": screenAssets(cfg, a0).forEach(x => out.push(x)); break;
    case "scene":
      for (const it of cfg.scenes[a0] || []) {
        const cc = parseCommand(it.text, it.line);
        if (cc.name && cc.name !== "scene") cmdAssets(cc, cfg, out);
      }
      break;
  }
}
function nodeAssets(n, cfg) {
  const out = [];
  if (n.type === "cmd") cmdAssets(n, cfg, out);
  else if (n.type === "text") {
    const ch = n.speaker && cfg.chars[n.speaker];
    if (ch) charaFiles(ch, n.face, n.costumeGuess).forEach(f => { const p = normPath(f); if (p) out.push({ path: p, kind: "img" }); });
    const vp = voicePath(cfg, n); if (vp) out.push({ path: vp, kind: "voice" });
    n.segs.forEach(s => { if (s.t === "c") cmdAssets(s.c, cfg, out); });
  }
  return out;
}
function annotate(prog, cfg) {
  // 服装は前の @キャラ から引き継ぐので、上から順に読んだときの服装を素材の見積もりに使う
  const wear = {};
  for (const n of prog.nodes) {
    if (n.type === "cmd" && n.name === "chara" && hasBody(cfg.chars[n.args[0]])) {
      const r = charaArgs(cfg.chars[n.args[0]], n.args.slice(1));
      if (r.costume != null) wear[n.args[0]] = r.costume;
      n.costumeGuess = wear[n.args[0]];
    } else if (n.type === "text" && n.speaker && hasBody(cfg.chars[n.speaker])) n.costumeGuess = wear[n.speaker];
  }
  prog.assets = prog.nodes.map(n => nodeAssets(n, cfg));
  // ラベルの位置（通過の記録に使う）と、画面・タイマーの行き先（先読みと経路の解析に使う）
  prog.labelsAt = {};
  for (const [name, idx] of Object.entries(prog.labels)) (prog.labelsAt[idx] = prog.labelsAt[idx] || []).push(name);
  for (const n of prog.nodes) {
    if (n.type !== "cmd") continue;
    if (n.name === "screen") n.targets = screenTargets(cfg, n.args[0]);
    if (n.name === "timer") { const m = (n.raw || "").match(/(?:→|->|=>|⇒)\s*(\S+)/); n.targets = m ? [m[1]] : []; }
  }
  return prog;
}
// 画面から行ける先のラベル（「画面 名前」でつながる画面もたどる）
function screenTargets(cfg, name, seen = new Set()) {
  const out = [], def = cfg.screens && cfg.screens[name];
  if (!def || seen.has(name)) return out;
  seen.add(name);
  for (const it of def.items) {
    const a = it.action; if (!a) continue;
    if (a.type === "jump") out.push(a.label);
    if (a.type === "screen") out.push(...screenTargets(cfg, a.name, seen));
  }
  return out;
}
// 画面定義で使う画像と音楽
function screenImageFile(cfg, name) { return name ? (cfg.images[name] ?? cfg.bg[name] ?? (cfg.cg && cfg.cg[name]) ?? (looksFile(name) ? name : null)) : null; }
function screenAssets(cfg, name) {
  const def = cfg.screens && cfg.screens[name], out = [];
  if (!def) return out;
  const push = (p, kind) => { p = normPath(p); if (p) out.push({ path: p, kind }); };
  for (const it of def.items) {
    if (it.kind === "bg" || it.kind === "image") push(screenImageFile(cfg, it.text), "img");
    if (it.kind === "bgm") push(cfg.bgm[it.text] ?? (looksFile(it.text) ? it.text : null), "bgm");
    push(screenImageFile(cfg, it.opts.image), "img"); push(screenImageFile(cfg, it.opts.hover), "img");
    if (it.kind === "gallery") Object.values(cfg.cg || {}).forEach(p => push(p, "img"));
  }
  return out;
}
// UI の画像とフォント（とタイトル画面）。ゲーム開始時に必ず使うので、先読みでは最優先にする
function uiAssets(cfg) {
  const ui = cfg.ui || {}, out = screenAssets(cfg, "タイトル");
  for (const k of UI_IMAGE_KEYS) { const p = ui[k] && normPath(ui[k].path); if (p) out.push({ path: p, kind: "img" }); }
  const f = ui.font && normPath(ui.font.path); if (f) out.push({ path: f, kind: "font" });
  return out;
}
function prefetchList(prog, cfg, i) {
  return uiAssets(cfg).map(a => a.path).concat(planPrefetch(prog, i, cfg.settings.depth).map(a => a.path));
}

// 現在位置から先に通る可能性のある素材を、近い順に並べる。
// 選択肢を1つ越えるごとにコストが1増え、depth を超えた先は読まない。
// ノード i から次に進みうる位置。choice: 選択肢を1つ越える（コスト1）。条件分岐はどちらにも進めるものとして扱う
function succ(prog, i) {
  const { nodes, labels } = prog, n = nodes[i], out = [];
  const add = (to, cost = 0) => { if (to != null && to >= 0 && to <= nodes.length) out.push([to, cost]); };
  if (!n) return out;
  if (n.type === "choice") n.options.forEach(o => add(o.target ? labels[o.target] : i + 1, 1));
  else if (n.type === "cmd") {
    switch (n.name) {
      case "jump": add(labels[n.args[0]]); break;
      case "end": break;
      case "if": if (n.target) { add(labels[n.target]); add(i + 1); } else { add(i + 1); add(n.next); } break;
      case "elseif": add(i + 1); add(n.next); add(n.end); break;
      case "else": add(i + 1); add(n.end); break;
      case "screen": (n.targets || []).forEach(l => add(labels[l], 1)); add(i + 1); break;
      case "timer": (n.targets || []).forEach(l => add(labels[l], 1)); add(i + 1); break;
      default: add(i + 1);
    }
  } else add(i + 1);
  return out;
}

// 現在位置から先に通る可能性のある素材を、近い順に並べる。
// 選択肢を1つ越えるごとにコストが1増え、depth を超えた先は読まない。
function planPrefetch(prog, start, depth = 1, maxNodes = 1500) {
  const best = new Map(), found = new Map();
  const dq = [[start, 0, 0]];
  let visited = 0;
  while (dq.length && visited < maxNodes) {
    const [i, cost, d] = dq.shift();
    if (i < 0 || i >= prog.nodes.length) continue;
    if (best.has(i) && best.get(i) <= cost) continue;
    best.set(i, cost); visited++;
    for (const a of prog.assets[i]) {
      if (a.kind === "voice" && (cost > 0 || d > 12)) continue; // ボイスは今のルートの数行先まで
      if (a.kind === "video") continue; // 動画は丸ごと読まず、再生しながら読む（直前に冒頭だけ準備する）
      const key = cost * 1e6 + (a.kind === "bgm" ? 5e5 : 0) + d;
      const prev = found.get(a.path);
      if (!prev || key < prev.key) found.set(a.path, { ...a, key, cost });
    }
    for (const [to, c] of succ(prog, i)) {
      if (cost + c > depth) continue;
      if (c) dq.push([to, cost + c, d + 1]); else dq.unshift([to, cost, d + 1]);
    }
  }
  return [...found.values()].sort((a, b) => a.key - b.key);
}

// 冒頭から target まで実際に通れる経路（ノード番号の列）を探す。選択肢や条件分岐はどちらにも進めるものとして扱う。
// 途中から再生するとき、この経路上の命令だけをたどって背景・立ち絵・BGM・変数を再現する（別ルートの命令を拾わない）
function pathTo(prog, target) {
  if (target <= 0) return [];
  const prev = new Map([[0, -1]]), q = [0];
  while (q.length) {
    const i = q.shift();
    if (i === target) break;
    for (const [j] of succ(prog, i)) if (!prev.has(j)) { prev.set(j, i); q.push(j); }
  }
  if (!prev.has(target)) return null;
  const path = [];
  for (let i = prev.get(target); i !== -1; i = prev.get(i)) path.push(i);
  return path.reverse();
}

// ラベル同士のつながり（フローチャート用）。各ラベルの範囲から出ていく先のラベルを集める
function labelGraph(prog) {
  const starts = [...new Set(Object.values(prog.labels))].sort((a, b) => a - b), first = {};
  for (const [n, i] of Object.entries(prog.labels)) if (!(i in first) || prog.labelLines[n] < prog.labelLines[first[i]]) first[i] = n;
  const nodes = starts.map(i => first[i]), edges = new Map();
  starts.forEach((s, k) => {
    const e = k + 1 < starts.length ? starts[k + 1] : prog.nodes.length, out = new Set();
    for (let i = s; i < e; i++) for (const [to] of succ(prog, i)) if ((to >= e || to < s) && first[to]) out.add(first[to]);
    edges.set(first[s], out);
  });
  // 冒頭のラベルからの距離で段を決める（たどれないラベルは一番下）
  const depth = {}, q = nodes.length ? [nodes[0]] : [];
  if (q.length) depth[q[0]] = 0;
  while (q.length) { const a = q.shift(); for (const b of edges.get(a) || []) if (!(b in depth)) { depth[b] = depth[a] + 1; q.push(b); } }
  const max = Math.max(0, ...Object.values(depth));
  nodes.forEach(n => { if (!(n in depth)) depth[n] = max + 1; });
  return { nodes, edges, depth };
}

// ---------- asset loader (書き出したゲームで使う) ----------
// 先読みは同時3本まで。必要になった素材は割り込みで最優先。通信エラーは再試行し続ける。
class AssetLoader {
  // fetcher: 素材の取り方を差し替える（エディタのプレビューでは読み込んだファイルを返す）
  // stream: BGMをまだ読み終わっていないときに使うURL
  constructor({ base = "assets/", manifest = {}, direct = false, fetcher = null, stream = null, cache = true } = {}) {
    this.base = base; this.manifest = manifest; this.direct = direct; this.fetcher = fetcher; this.stream = stream;
    this.items = new Map(); this.queue = []; this.active = 0; this.max = 3;
    this.onEvent = null;
    this.cacheName = "hagoromo-assets-v1";
    /*#if offline*/
    this.canCache = cache && !direct && !fetcher && typeof caches !== "undefined" && window.isSecureContext;
    this.cacheP = this.canCache ? caches.open(this.cacheName).catch(() => null) : Promise.resolve(null);
    /*#else*/
    this.canCache = false; this.cacheP = Promise.resolve(null);
    /*#end*/
  }
  ev(e) { if (this.onEvent) try { this.onEvent(e); } catch {} }
  status() {
    const s = { done: 0, loading: [], missing: 0, queued: this.queue.filter(p => !this.items.has(p)) };
    for (const [p, it] of this.items) {
      if (it.state === "done") s.done++; else if (it.state === "missing") s.missing++; else s.loading.push(p);
    }
    return s;
  }
  clear() {
    for (const it of this.items.values()) if (it.url && it.url.startsWith("blob:")) URL.revokeObjectURL(it.url);
    this.items.clear(); this.queue = [];
    this.ev({ kind: "clear" });
  }
  // 書き出し時に付けた名前（中身から作った値）があればそれを使う
  fileName(p) { const m = this.manifest[p]; return (m && typeof m === "object" && m.f) ? m.f : p; }
  sizeOf(p) { const m = this.manifest[p]; return typeof m === "number" ? m : (m && m.s) || 0; }
  href(p) { return this.base + this.fileName(p).split("/").map(encodeURIComponent).join("/"); }
  peek(p) {
    p = normPath(p); if (!p) return null;
    const it = this.items.get(p);
    if (!it) return undefined;
    return it.state === "done" ? it.url : it.state === "missing" ? null : undefined;
  }
  // 書き出しで外した素材：読みに行かず、決まった URL（黒い画像）を返す
  preset(p, url) { p = normPath(p); if (p) this.items.set(p, { state: "done", url, promise: Promise.resolve(url) }); }
  streamUrl(p) { p = normPath(p); return p ? (this.stream ? this.stream(p) : this.href(p)) : null; }
  get(p) { p = normPath(p); return p ? this.load(p, true) : Promise.resolve(null); }
  load(p, urgent) {
    let it = this.items.get(p);
    if (it) { if (urgent) it.urgent = true; return it.promise; }
    it = { state: "loading", urgent };
    this.items.set(p, it);
    it.promise = this.fetchItem(p, it);
    return it.promise;
  }
  async fetchItem(p, it) {
    const url = this.href(p), isImg = IMG_EXT.test(p);
    if (this.direct) {
      // file:// で直接開いたとき。fetch が使えないので画像は <img> で先読みだけする
      if (isImg) { try { const im = new Image(); im.src = url; await im.decode(); } catch { it.state = "missing"; return null; } }
      it.state = "done"; it.url = url; return url;
    }
    const t0 = performance.now();
    for (let attempt = 0; ; attempt++) {
      try {
        this.ev({ kind: "request", path: p, urgent: !!it.urgent, attempt });
        const cache = await this.cacheP;
        let res = cache ? await cache.match(url) : null;
        if (!res) res = this.fetcher ? await this.fetcher(p) : await fetch(url);
        if (res.status === 404) { it.state = "missing"; this.ev({ kind: "missing", path: p }); return null; }
        if (!res.ok) throw new Error("HTTP " + res.status);
        const blob = await res.blob();
        const obj = URL.createObjectURL(blob);
        if (isImg) { const im = new Image(); im.src = obj; try { await im.decode(); } catch {} }
        it.state = "done"; it.url = obj;
        this.ev({ kind: "done", path: p, ms: Math.round(performance.now() - t0), bytes: blob.size, urgent: !!it.urgent });
        return obj;
      } catch (e) {
        if (!it.urgent && attempt >= 2) { // 先読みは諦めて、必要になったときに読み直す
          if (this.items.get(p) === it) this.items.delete(p);
          this.ev({ kind: "give-up", path: p, error: String(e && e.message || e) });
          return null;
        }
        const wait = Math.min(8000, 500 * 2 ** attempt);
        this.ev({ kind: "retry", path: p, attempt: attempt + 1, wait, error: String(e && e.message || e) });
        await sleep(wait);
      }
    }
  }
  prefetch(paths) {
    this.queue = paths.map(normPath).filter(p => p && !this.items.has(p));
    this.pump();
  }
  pump() {
    while (this.active < this.max && this.queue.length) {
      const p = this.queue.shift();
      if (this.items.has(p)) continue;
      this.active++;
      this.load(p, false).finally(() => { this.active--; this.pump(); });
    }
  }
  // skip(p) が true の素材（オフラインに含めないボイスなど）は数えない
  totalBytes(skip) { return Object.keys(this.manifest).filter(p => !(skip && skip(p))).reduce((a, p) => a + this.sizeOf(p), 0); }
  isVoice(p) { const m = this.manifest[p]; return !!(m && m.k === "voice"); }
  kindOf(p) { const m = this.manifest[p]; return (m && m.k) || null; }
  /*#if offline*/
  async cachedBytes(skip) {
    const cache = await this.cacheP; if (!cache) return 0;
    let n = 0;
    for (const p of Object.keys(this.manifest)) if (!(skip && skip(p)) && await cache.match(this.href(p))) n += this.sizeOf(p);
    return n;
  }
  // 「オフライン用に全部ダウンロード」：Cache Storage に全素材を保存する
  async downloadAll(onProgress, skip) {
    const cache = await this.cacheP; if (!cache) throw new Error("このブラウザでは保存できません");
    const list = Object.keys(this.manifest).filter(p => !(skip && skip(p))).map(p => [p, this.sizeOf(p)]);
    let done = 0; const total = this.totalBytes(skip);
    const work = async ([p, size]) => {
      const url = this.href(p);
      if (!(await cache.match(url))) {
        for (let attempt = 0; ; attempt++) {
          try {
            const res = await fetch(url);
            if (res.status === 404) break;
            if (!res.ok) throw new Error("HTTP " + res.status);
            await cache.put(url, res);
            break;
          } catch (e) {
            if (attempt >= 5) throw e;
            await sleep(Math.min(8000, 500 * 2 ** attempt));
          }
        }
      }
      done += size; onProgress && onProgress(done, total);
    };
    const queue = list.slice();
    await Promise.all([0, 1, 2].map(async () => { while (queue.length) await work(queue.shift()); }));
  }
  /*#end*/
}

// ブラウザへの保存（使えない環境では何もしない）
const reduceMotion = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
// 「共通.」「通過.」で始まる変数はブラウザに残す。「通過.ラベル名」はラベルに着くと自動で true になる
const isGlobalVar = n => /^(共通|global|g|通過|見た)\./.test(n);
function strHash(s) { let h = 5381; for (const c of s) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); }

/*#if audio*/
// ループ位置つきの BGM：Web Audio で、イントロのあとの区間を継ぎ目なく繰り返す。
// <audio> と同じ使い方（volume・play・pause）にして、フェードや音量設定をそのまま使えるようにする
let audioCtx = null;
const getAudioCtx = () => audioCtx || (audioCtx = new (window.AudioContext || window.webkitAudioContext)());
const loopBufs = new Map(); // URL → 復号した音（BGM とループの効果音の、直近のものだけ持つ）
function loopBuffer(url) {
  if (!loopBufs.has(url)) {
    const ctx = getAudioCtx();
    loopBufs.set(url, fetch(url).then(r => r.arrayBuffer()).then(b => new Promise((ok, ng) => ctx.decodeAudioData(b, ok, ng))));
    while (loopBufs.size > 6) loopBufs.delete(loopBufs.keys().next().value);
  }
  return loopBufs.get(url);
}
class LoopBgm {
  constructor(url, loop, onError) {
    const ctx = getAudioCtx();
    this.v = 1; this.stopped = false; this.gain = ctx.createGain(); this.gain.connect(ctx.destination);
    this.ready = loopBuffer(url).then(buf => {
      if (this.stopped) return;
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
      s.loopStart = Math.min(loop.start, buf.duration); s.loopEnd = loop.end != null ? Math.min(loop.end, buf.duration) : buf.duration;
      s.connect(this.gain); s.start(0, Math.min(loop.offset || 0, buf.duration)); this.src = s;
    }).catch(e => onError && onError(e));
  }
  get volume() { return this.v; }
  set volume(v) { this.v = v; this.gain.gain.value = v; }
  get position() { return this.src ? this.src.context.currentTime : 0; }
  play() {
    const ctx = getAudioCtx();
    if (ctx.state === "running") return Promise.resolve();
    return ctx.resume().then(() => { if (ctx.state !== "running") throw new Error("suspended"); });
  }
  pause() { this.stopped = true; if (this.src) { try { this.src.stop(); } catch {} this.src.disconnect(); } this.gain.disconnect(); }
}
/*#end*/

/*#if audio*/
// ダブルクリックで開いたとき（file://）は、ブラウザが fetch での読み込みを止めるので Web Audio で鳴らせない。
// <audio> で鳴らし、ループ位置は再生位置を見て戻す（継ぎ目はわずかにずれる）。頭の無音（MP3 にした音）も飛ばす
const webAudioOk = () => !!(window.AudioContext || window.webkitAudioContext) && location.protocol !== "file:";
class LoopAudio {
  constructor(url, loop) {
    const a = this.a = new Audio(url), start = loop.start || 0, off = loop.offset || 0;
    a.preload = "auto";
    if (off) { const skip = () => { if (a.currentTime < off) a.currentTime = off; }; a.addEventListener("loadedmetadata", skip, { once: true }); try { a.currentTime = off; } catch (e) {} }
    a.addEventListener("ended", () => { a.currentTime = start; a.play().catch(() => {}); });
    this.t = loop.end != null ? setInterval(() => { if (a.currentTime >= loop.end) a.currentTime = start + Math.min(a.currentTime - loop.end, 0.05); }, 10) : null;
    if (loop.end == null && !off) a.loop = true;
  }
  get volume() { return this.a.volume; }
  set volume(v) { this.a.volume = v; }
  get position() { return this.a.currentTime; }
  play() { return this.a.play(); }
  pause() { clearInterval(this.t); this.a.pause(); }
}
/*#end*/
// ---------- player ----------
// 外から観察・操作するための口（on / snapshot / jumpTo / setTimeScale / setAuto）を持つ。
// 画面やボタンなどのデバッグ用UIはエンジンには持たせず、エディタ側に置く。
const CANCEL = Symbol("cancel");
const LOG_MAX = 500;
class Player {
  constructor(el, { res, debug = false } = {}) {
    this.el = el; this.debug = debug; this.tok = 0; this.charas = new Map(); this.costumes = {}; this.bgm = null;
    this.seLoops = new Map(); this.seWant = new Map(); // ループ中の効果音（名前 → 音）と、途中から再生するときに鳴らし直すもの
    this.listeners = new Set(); this.log = []; this.ts = 1; this.auto = false;
    this.state = "idle"; this.pos = null; this.bgName = null;
    this.vars = Object.create(null); this.trace = null; this.rp = null;
    this.setRes(res);
    el.innerHTML = `<div class="shaker"><div class="bglayer"></div><div class="layers-back"></div><div class="charalayer"></div><div class="layers-front"></div></div>
      <div class="overlay"></div><div class="flashlayer"></div>
      <div class="msg gone"><div class="name" hidden></div><div class="text"></div><div class="next" hidden></div></div>
      <div class="choices" hidden></div><div class="endcard" hidden></div><div class="toasts"></div>
      <div class="loading" hidden>読み込み中…</div><div class="sr-live" aria-live="polite" aria-atomic="true"></div>
      /*#if comfort*/<div class="qm"><button type="button" data-qm="log"></button><button type="button" data-qm="auto"></button><button type="button" data-qm="skip"></button><button type="button" data-qm="hide"></button>/*#if settings*/<button type="button" data-qm="settings"></button>/*#end*//*#if voice*/<button type="button" data-qm="voice" hidden></button>/*#end*//*#if screens*/<button type="button" data-qm="recallend" hidden></button>/*#end*/</div>
      <div class="backlog" hidden><div class="bl-list"></div><button type="button" class="bl-close"></button></div>/*#end*/`;
    const q = s => el.querySelector(s);
    this.liveEl = q(".sr-live");
    this.layers = new Map();
    Object.assign(this, { layersBack: q(".layers-back"), layersFront: q(".layers-front") });
    Object.assign(this, { shaker: q(".shaker"), bgLayer: q(".bglayer"), charaLayer: q(".charalayer"), overlay: q(".overlay"),
      flashL: q(".flashlayer"), msg: q(".msg"), nameEl: q(".name"), textEl: q(".text"), nextEl: q(".next"),
      choicesEl: q(".choices"), endEl: q(".endcard"), toastsEl: q(".toasts"), loadingEl: q(".loading") });
    el.addEventListener("click", () => this.advance());
    el.addEventListener("pointerdown", () => { if (this.pendingBgm) { this.pendingBgm.play().catch(() => {}); this.pendingBgm = null; } });
    el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.advance(); } });
    /*#if comfort*/
    this.history = []; this.autoPlay = false; this.skipMode = false; this.forceSkip = false;
    this.qmEl = el.querySelector(".qm"); this.blEl = el.querySelector(".backlog");
    this.blEl.setAttribute("role", "dialog");
    this.qmEl.addEventListener("click", e => {
      e.stopPropagation();
      const a = e.target.closest("[data-qm]"); if (!a) return;
      ({ log: () => this.openBacklog(), auto: () => this.setAutoPlay(!this.autoPlay), skip: () => this.setSkip(!this.skipMode), hide: () => this.hideUi(true),
        settings: () => this.openSettings(), voice: () => this.replayVoice(), recallend: () => { if (this.recall) this.endRecall(); } })[a.dataset.qm]();
    });
    this.blEl.addEventListener("click", e => { e.stopPropagation(); if (e.target.closest(".bl-close")) this.closeBacklog(); });
    // PC：ホイール上で履歴、Ctrl を押している間は未読も飛ばす、A/S/H/L キー
    el.addEventListener("wheel", e => {
      if (!this.blEl.hidden) { const l = this.blEl.querySelector(".bl-list"); if (e.deltaY > 0 && l.scrollTop + l.clientHeight >= l.scrollHeight - 2) this.closeBacklog(); return; }
      if (e.deltaY < 0) { e.preventDefault(); this.openBacklog(); }
    }, { passive: false });
    el.addEventListener("keydown", e => {
      if (e.key === "Control") { this.forceSkip = true; if (this.state === "click") this.advance(); }
      else if (e.key === "Escape") { this.closeBacklog(); this.hideUi(false); }
      else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "a") this.setAutoPlay(!this.autoPlay);
        else if (k === "s") this.setSkip(!this.skipMode);
        else if (k === "h") this.hideUi(!this.el.classList.contains("ui-hidden"));
        else if (k === "l" || e.key === "ArrowUp") this.openBacklog();
      }
    });
    el.addEventListener("keyup", e => { if (e.key === "Control") this.forceSkip = false; });
    el.ownerDocument.defaultView.addEventListener("blur", () => { this.forceSkip = false; });
    // スマホ：下にスワイプで履歴、長押しでメッセージ枠を隠す
    let t0 = null, lp = 0;
    el.addEventListener("touchstart", e => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0]; t0 = { x: t.clientX, y: t.clientY };
      clearTimeout(lp); lp = setTimeout(() => { t0 = null; this.suppressClick = true; this.hideUi(!this.el.classList.contains("ui-hidden")); }, 600);
    }, { passive: true });
    el.addEventListener("touchmove", () => clearTimeout(lp), { passive: true });
    el.addEventListener("touchend", e => {
      clearTimeout(lp);
      if (!t0 || !e.changedTouches.length) return;
      const t = e.changedTouches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y; t0 = null;
      if (dy > 60 && Math.abs(dx) < dy && this.blEl.hidden) { this.suppressClick = true; this.openBacklog(); }
    });
    /*#end*/
  }

  // ----- 観察される口 -----
  setRes(res) {
    this.res = res;
    if (res && "onEvent" in res) res.onEvent = e => this.emit("asset", e, e.kind === "request" || e.kind === "done" || e.kind === "clear");
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, data = {}, quiet = false) {
    const ev = { time: Date.now(), type, ...data };
    if (!quiet) { this.log.push(ev); if (this.log.length > LOG_MAX) this.log.splice(0, this.log.length - LOG_MAX); }
    for (const fn of this.listeners) { try { fn(ev); } catch {} }
  }
  setState(s) { if (this.state !== s) { this.state = s; this.emit("state", { state: s }, true); } }
  // ---- 読み上げとキーボード操作 ----
  // 読み上げソフトに伝える（画面には出さない）。スキップ中は読み上げない
  announce(t) { if (this.liveEl && !(this.skipMode || this.forceSkip)) this.liveEl.textContent = t; }
  // フォーカスがゲームの中（またはどこにもない）か。エディタで入力中のときは、フォーカスを奪わない
  ownsFocus() { const d = this.el.ownerDocument, a = d.activeElement; return !a || a === d.body || this.el.contains(a); }
  refocus() { if (this.ownsFocus() && this.el.ownerDocument.activeElement !== this.el) this.el.focus({ preventScroll: true }); }
  labelAt(index) {
    if (!this.prog) return null;
    let best = null, bi = -1;
    for (const [name, i] of Object.entries(this.prog.labels)) if (i <= index && i >= bi) { best = name; bi = i; }
    return best;
  }
  snapshot() {
    const idx = this.pos ? this.pos.index : null;
    return {
      state: this.state,
      line: this.pos ? this.pos.line : null,
      index: idx,
      label: idx == null ? null : this.labelAt(idx),
      bg: this.bgName,
      charas: [...this.charas].map(([name, c]) => ({ name, face: c.face, pos: c.pos, costume: c.costume || null })),
      bgm: this.bgmName, seLoops: [...this.seLoops.keys()],
      layers: [...this.layers.keys()],
      timeScale: this.ts, auto: this.auto,
      vars: { ...this.vars }, replaying: !!this.rp,
      assets: this.res && this.res.status ? this.res.status() : null,
    };
  }
  jumpTo(label) {
    if (!this.prog || !(label in this.prog.labels)) return false;
    this.start(this.prog, this.cfg, this.prog.labels[label]);
    return true;
  }
  setTimeScale(k) { this.ts = Math.max(0, +k || 0); this.emit("control", { timeScale: this.ts }, true); }
  setAuto(on) {
    this.auto = !!on; this.emit("control", { auto: this.auto }, true);
    if (this.auto && this.state === "click") this.advance();
  }
  T(ms) { return /*#if comfort*/(this.skipMode || this.forceSkip) ? 0 : /*#end*/ms * this.ts; }
  getVars() { return { ...this.vars }; }
  // 変数をなかったことにする（デバッグパネルの「未設定」）
  unsetVar(name) {
    if (!hasVar(this.vars, name)) return;
    const from = this.vars[name]; delete this.vars[name];
    /*#if flags*/
    if (isGlobalVar(name)) this.saveGlobals();
    /*#end*/
    this.emit("var", { name, from, to: undefined, by: "外部" });
    this.redrawScreen();
  }
  // デバッグ用：変数をまとめて変える（値が undefined なら消す）。ブラウザに残す保存と画面の描き直しは1回だけ
  setVars(map) {
    const names = Object.keys(map);
    for (const k of names) { if (map[k] === undefined) delete this.vars[k]; else this.vars[k] = map[k]; }
    /*#if flags*/
    if (names.some(isGlobalVar)) this.saveGlobals();
    /*#end*/
    this.emit("var", { name: `${names.length}件をまとめて`, by: "外部" });
    this.redrawScreen();
  }
  // 表示中の画面を、今の変数で描き直す（ギャラリーやフローチャートは描いた時点の記録で作るため）
  redrawScreen() { const c = this.screenCtx; if (c && !c.closed) { if (c.redraw) c.redraw(); else c.refresh(); } }
  setVar(name, value, line = null) {
    const from = hasVar(this.vars, name) ? this.vars[name] : undefined;
    this.vars[name] = value;
    /*#if flags*/
    if (isGlobalVar(name)) this.saveGlobals();
    /*#end*/
    this.emit("var", { name, from, to: value, line, by: line == null ? "外部" : null });
    this.redrawScreen();
  }

  // ----- 不具合報告用の記録と、その再現 -----
  // 記録するのは「どこから始めて、どの選択肢を選んだか」だけ。選択が同じなら進み方は毎回同じになる
  report(meta = {}) {
    const p = this.pos || {};
    return {
      kind: "hagoromo-report", format: HAGOROMO_FORMAT, engine: HAGOROMO_VERSION, lang: (this.cfg && this.cfg.settings.lang) || "ja", ...meta,
      time: new Date().toISOString(),
      start: this.trace ? this.trace.start : 0,
      choices: this.trace ? this.trace.choices.slice() : [],
      pos: { index: p.index ?? null, line: p.line ?? null, label: p.index == null ? null : this.labelAt(p.index) },
      state: this.state, vars: this.maskNames({ ...this.vars }),
      log: this.log.slice(-80).map(ev => { const o = { ...ev }; delete o.time; return this.maskNames(o, true); }),
    };
  }
  // 入力された名前は記録に残さない（変数は既定の名前に戻し、文中の名前は {変数} に置き換える）。再現でも既定の名前で進む
  maskNames(o, isEvent) {
    /*#if nameinput*/
    const nv = this.nameVars || {};
    for (const [k, def] of Object.entries(nv)) {
      const v = this.vars[k];
      if (!isEvent) { if (k in o) o[k] = def; continue; }
      if (o.type === "var" && o.name === k) { o.to = def; delete o.from; }
      if (v && v !== def) for (const f of ["text", "options"]) {
        if (typeof o[f] === "string") o[f] = o[f].split(v).join(`{${k}}`);
        else if (Array.isArray(o[f])) o[f] = o[f].map(x => typeof x === "string" ? x.split(v).join(`{${k}}`) : x);
      }
    }
    /*#end*/
    return o;
  }
  replay(rec, prog = this.prog, cfg = this.cfg) {
    this.start(prog, cfg, rec.start || 0, { replay: rec });
  }
  endReplay(reason) {
    const rp = this.rp; if (!rp) return;
    this.rp = null; this.ts = rp.prevTs; this.auto = rp.prevAuto;
    const diff = [];
    if (reason === "reached" && rp.vars) {
      for (const k of new Set([...Object.keys(rp.vars), ...Object.keys(this.vars)])) {
        if (JSON.stringify(rp.vars[k]) !== JSON.stringify(this.vars[k])) diff.push(`${k}: 記録 ${fmtVal(rp.vars[k] ?? "なし")} / 再現 ${fmtVal(this.vars[k] ?? "なし")}`);
      }
    }
    if (reason !== "mismatch") this.emit("replay", { phase: "end", reason, line: this.pos && this.pos.line, diff });
    this.emit("control", { timeScale: this.ts, auto: this.auto }, true);
  }

  // テキストウィンドウ（と枠の上のボタン）を、暗転のときと同じようにフェードで消す
  async hideWindow(ms) {
    if (!this.msg.classList.contains("gone") && ms) {
      this.el.style.setProperty("--ui-fade", ms + "ms"); this.el.classList.add("ui-fading");
      await sleep(ms);
    }
    this.msg.classList.add("gone"); this.el.classList.remove("ui-fading");
  }
  // @ウィンドウ非表示 で消したウィンドウを戻す前に、1回クリックを待つ（消している間の演出を見せきるため）
  async releaseWindow() {
    if (!this.windowHeld) return;
    this.windowHeld = false;
    await this.waitWindowClick();
  }
  // クリックを待つ（スキップ中は待たない。オートでは少し見せてから進む）
  async waitWindowClick() {
    /*#if comfort*/
    if (this.skipMode || this.forceSkip) return;
    /*#end*/
    this.lastLen = 0;
    await this.waitClick();
  }
  // ----- 進行 -----
  check(tok) { if (tok !== this.tok) throw CANCEL; }
  advance() {
    if (this.pendingBgm) { this.pendingBgm.play().catch(() => {}); this.pendingBgm = null; }
    if (this.pendingSe) { this.pendingSe.forEach(au => au.play().catch(() => {})); this.pendingSe = null; }
    if (this.state === "screen" || this.state === "input" || this.settingsOpen) return;
    /*#if comfort*/
    if (this.suppressClick) { this.suppressClick = false; return; }
    if (!this.blEl.hidden) return this.closeBacklog();
    if (this.el.classList.contains("ui-hidden")) return this.hideUi(false);
    /*#end*/
    if (this.choosing) return;
    if (this.typing) { this.skip = true; return; }
    const r = this.clickResolve; this.clickResolve = null; if (r) r();
  }
  waitClick() {
    this.setState("click");
    if (this.timerHit) return Promise.resolve();
    return new Promise(r => {
      this.clickResolve = r;
      this.cancelWait = () => { if (this.clickResolve === r) { this.clickResolve = null; r(); } };
      if (this.auto) setTimeout(() => { if (this.clickResolve === r) { this.clickResolve = null; r(); } }, Math.max(80, this.T(600)));
      /*#if comfort*/
      else this.armAutoPlay();
      /*#end*/
    });
  }
  /*#if comfort*/
  // ---- 遊びやすさの機能：オート・既読スキップ・メッセージ枠を隠す・履歴 ----
  armAutoPlay() {
    const r = this.clickResolve;
    if (!r || !this.autoPlay) return;
    // ボイスがあれば、終わるのを待ってから少し間を置いて進む
    if (this.voiceEnd) {
      this.voiceEnd.then(() => setTimeout(() => { if (this.autoPlay && this.clickResolve === r && this.blEl.hidden && !this.el.classList.contains("ui-hidden")) { this.clickResolve = null; r(); } }, 500 * this.autoFactor()));
      return;
    }
    // 文字数に応じて待つ（1文字 70ms ＋ 1.2秒）
    setTimeout(() => { if (this.autoPlay && this.clickResolve === r && this.blEl.hidden && !this.el.classList.contains("ui-hidden")) { this.clickResolve = null; r(); } }, (1200 + (this.lastLen || 0) * 70) * this.autoFactor());
  }
  setAutoPlay(on) {
    this.autoPlay = !!on; if (on) this.skipMode = false;
    this.updateQm(); this.emit("control", { autoPlay: this.autoPlay }, true);
    if (on && this.state === "click") this.armAutoPlay();
  }
  setSkip(on) {
    this.skipMode = !!on; if (on) this.autoPlay = false;
    this.updateQm(); this.emit("control", { skip: this.skipMode }, true);
    if (on && this.state === "click") this.advance();
  }
  updateQm() {
    this.qmEl.querySelector('[data-qm="auto"]').classList.toggle("on", this.autoPlay);
    this.qmEl.querySelector('[data-qm="skip"]').classList.toggle("on", this.skipMode);
  }
  hideUi(on) { this.el.classList.toggle("ui-hidden", !!on); }
  readKeyOf(n) { return strHash((n.speaker || "") + "\u0000" + n.segs.map(s => s.s || s.base || "").join("")); }
  loadPersist() {
    const t = (this.cfg.settings.title || "") + "|";
    this.readKey = "hagoromo.read." + t;
    try { this.readSet = new Set(JSON.parse(lsGet(this.readKey) || "[]")); } catch (e) { this.readSet = new Set(); }
  }
  markRead(key) {
    if (this.readSet.has(key)) return;
    this.readSet.add(key);
    clearTimeout(this.readSave);
    this.readSave = setTimeout(() => lsSet(this.readKey, JSON.stringify([...this.readSet])), 500);
  }
  pushHistory(n) {
    const box = this.textEl.cloneNode(true);
    box.querySelectorAll(".next").forEach(x => x.remove());
    this.history.push({ name: n.speaker ? this.nameEl.textContent : "", html: box.innerHTML, line: n.line, voice: voicePath(this.cfg, n), speaker: n.speaker });
    if (this.history.length > 300) this.history.shift();
  }
  openBacklog() {
    if (!this.history.length) return;
    const list = this.blEl.querySelector(".bl-list");
    list.innerHTML = "";
    for (const h of this.history) {
      const d = document.createElement("div"); d.className = "bl-item";
      if (h.name) { const b = document.createElement("b"); b.textContent = h.name; d.append(b); }
      /*#if voice*/
      if (h.voice) {
        const vb = document.createElement("button"); vb.type = "button"; vb.className = "bl-voice"; vb.textContent = "▶"; vb.setAttribute("aria-label", tr(this.cfg, "ボイス"));
        vb.addEventListener("click", e => { e.stopPropagation(); this.playVoice(h.voice, h.speaker); });
        d.append(vb);
      }
      /*#end*/
      const p = document.createElement("p"); p.innerHTML = h.html; d.append(p);
      list.append(d);
    }
    this.blEl.hidden = false;
    list.scrollTop = list.scrollHeight;
    if (this.ownsFocus()) this.blEl.querySelector(".bl-close").focus({ preventScroll: true });
  }
  closeBacklog() {
    if (this.blEl.hidden) return;
    const had = this.blEl.contains(this.el.ownerDocument.activeElement);
    this.blEl.hidden = true; if (had) this.el.focus({ preventScroll: true });
    if (this.state === "click") this.armAutoPlay();
  }
  /*#else*/
  loadPersist() {} markRead() {} pushHistory() {} setSkip() {}
  /*#end*/

  // 素材のURLを得る。読み込みが間に合っていなければ「読み込み中」を出して待つ
  async url(path) {
    path = normPath(path); if (!path) return null;
    const r = this.res.peek(path);
    if (r !== undefined) return r;
    const prev = this.state; this.setState("loading");
    const t0 = performance.now();
    this.emit("wait", { path, line: this.pos && this.pos.line });
    this.waiting = (this.waiting || 0) + 1;
    const t = setTimeout(() => { this.loadingEl.hidden = false; }, 300);
    try {
      const u = await this.res.get(path);
      this.emit("ready", { path, ms: Math.round(performance.now() - t0), ok: !!u });
      return u;
    } finally { clearTimeout(t); if (--this.waiting === 0) this.loadingEl.hidden = true; this.setState(prev); }
  }
  prefetchFrom(i) {
    if (this.res.prefetch) this.res.prefetch(prefetchList(this.prog, this.cfg, i));
    this.prepareVideos(i);
  }

  // # UI の画像・文字色・文字サイズ・フォントを画面に当てる
  async applyUi() {
    const ui = this.cfg.ui || {}, st = this.el.style, cl = this.el.classList;
    cl.toggle("vertical", ui.dir === "v");
    st.setProperty("--ruby-gap", ui.rubyGap || 0); st.setProperty("--ruby-size", ui.rubySize || 0.5);
    /*#if skin*/
    const unit = n => `calc(${n} * 100cqmin / 720)`;
    for (const k of UI_IMAGE_KEYS) {
      const o = ui[k], url = o ? await this.url(o.path) : null;
      cl.toggle("sk-" + k, !!url);
      if (!url) continue;
      st.setProperty(`--ui-${k}`, `url("${url}")`);
      st.setProperty(`--ui-${k}-sl`, o.slice.join(" "));
      st.setProperty(`--ui-${k}-bw`, o.slice.map(unit).join(" "));
    }
    cl.toggle("sk-color", !!ui.color);
    if (ui.color) st.setProperty("--ui-color", ui.color);
    st.setProperty("--ui-size", ui.size || 1);
    /*#end*/
    /*#if font*/
    const doc = this.el.ownerDocument;
    if (ui.font) {
      const url = await this.url(ui.font.path);
      if (url && this.fontUrl !== url) {
        try {
          const ff = new FontFace("HagoromoGameFont", `url("${url}")`);
          await ff.load(); doc.fonts.add(ff);
          if (this.fontFace) doc.fonts.delete(this.fontFace);
          this.fontFace = ff; this.fontUrl = url;
        } catch (e) { this.emit("error", { msg: `フォントを読み込めませんでした: ${ui.font.path}` }); }
      }
      doc.documentElement.style.setProperty("--font-game", this.fontFace ? '"HagoromoGameFont"' : "");
    } else doc.documentElement.style.removeProperty("--font-game");
    /*#end*/
  }

  reset() {
    this.stopBgm(0); this.stopSe(null, 0); this.seWant.clear();
    this.el.classList.remove("ui-fading"); this.windowHeld = false;
    this.bgLayer.innerHTML = ""; this.charaLayer.innerHTML = ""; this.charas.clear(); this.costumes = {}; this.bgName = null; this.heldFace = {};
    this.layersBack.innerHTML = ""; this.layersFront.innerHTML = ""; this.layers.clear(); this.bgProps = null; this.screenProps = null; this.scrState = null;
    this.el.querySelectorAll(".screen").forEach(e => e.remove()); this.el.classList.remove("screen-open"); // 古い再生が出した画面も片付ける
    this.stopTimer(); this.timerHit = null; this.cancelWait = null; this.closeComments();
    this.el.querySelectorAll(".settings").forEach(e => e.remove()); this.settingsOpen = null;
    this.stopVoice(); this.stopVideo();
    for (const e of [this.bgLayer, this.shaker]) { e.style.transform = ""; e.style.opacity = ""; e.style.mixBlendMode = ""; e.style.transition = ""; }
    this.overlay.style.transition = "none"; this.overlay.style.opacity = 0; this.overlay.style.background = "#000";
    this.msg.classList.add("gone"); this.nameEl.hidden = true; this.textEl.textContent = ""; this.nextEl.hidden = true;
    this.choicesEl.hidden = true; this.choicesEl.innerHTML = ""; this.endEl.hidden = true; this.toastsEl.innerHTML = "";
    this.loadingEl.hidden = true; this.waiting = 0;
    this.typing = false; this.choosing = false; this.clickResolve = null; this.pendingBgm = null; this.bgmName = null;
    /*#if comfort*/
    // タイトルに戻ったときなど、前の遊びの履歴をホイールで開けないように消す
    this.history = []; if (this.blEl) this.blEl.hidden = true;
    /*#end*/
  }
  stop() { this.tok++; this.reset(); this.pos = null; this.setState("idle"); }

  async start(prog, cfg, index = 0, { instantFirst = false, replay = null, recall = null } = {}) {
    const tok = ++this.tok;
    this.prog = prog; this.cfg = cfg; this.reset();
    this.recall = recall; // 回想中なら、戻る画面
    this.vars = Object.create(null);
    /*#if flags*/
    this.loadGlobals(replay);
    // 回想ごとの変数（変数=好感度:3）で始める。ブラウザに残る変数を上書きしたときは、回想の間は保存しない
    if (recall && recall.vars) {
      for (const [k, v] of Object.entries(recall.vars)) this.vars[k] = v;
      if (Object.keys(recall.vars).some(isGlobalVar)) this.noGlobalSave = true;
    }
    /*#end*/
    if (this.rp && !replay) this.endReplay("cancel");
    if (replay) {
      const prevTs = this.rp ? this.rp.prevTs : this.ts, prevAuto = this.rp ? this.rp.prevAuto : this.auto;
      this.rp = { choices: (replay.choices || []).slice(), stop: replay.pos ? replay.pos.index : null, stopLine: replay.pos ? replay.pos.line : null,
        vars: replay.vars || null, prevTs, prevAuto, sameLang: (replay.lang || "ja") === (cfg.settings.lang || "ja") };
      this.ts = 0; this.auto = true;
    }
    if (!prog.assets) annotate(prog, cfg);
    this.loadingEl.textContent = tr(cfg, "読み込み中…");
    this.loadPersist(); this.loadSettings();
    /*#if comfort*/
    this.history = []; this.skipMode = false; this.hideUi(false); this.blEl.hidden = true; this.updateQm();
    { const rb = this.qmEl.querySelector('[data-qm="recallend"]'); if (rb) rb.hidden = !recall; } // 回想中だけ「回想を終える」を出す
    for (const [k, label] of [["log", "履歴"], ["auto", "オート"], ["skip", "スキップ"], ["hide", "隠す"], ["settings", "設定"], ["voice", "もう一度"], ["recallend", "回想を終える"]]) {
      const b = this.qmEl.querySelector(`[data-qm="${k}"]`); if (b) b.textContent = tr(cfg, label);
    }
    this.blEl.querySelector(".bl-close").textContent = tr(cfg, "履歴を閉じる");
    this.blEl.setAttribute("aria-label", tr(cfg, "履歴"));
    /*#end*/
    const first = prog.nodes[index];
    this.pos = { index, line: first ? first.line : null };
    this.setState("running");
    // 途中から再生するとき：冒頭からそこまで通る経路をたどって、背景・立ち絵・BGMの状態を再現する。
    // どこからも辿り着けない位置なら、ファイルの上から順にたどる
    let path = recall ? [] : pathTo(prog, index), reach = true; // 回想は何もない状態から始める
    if (!path) { reach = false; path = [...Array(Math.min(index, prog.nodes.length)).keys()]; }
    this.trace = { start: index, choices: [] };
    this.emit("start", { line: this.pos.line, label: this.labelAt(index), unreachable: !reach });
    if (replay) this.emit("replay", { phase: "start", n: this.rp.choices.length, line: this.pos.line });
    this.prefetchFrom(index);
    try {
      await this.applyUi(); this.check(tok);
      for (const k of path) {
        const n = prog.nodes[k];
        if (n.type === "cmd" && !["jump", "end", "wait", "shake", "flash"].includes(n.name)) await this.exec(n, tok, true); // 効果音は、ループのものだけ覚えておく
        else if (n.type === "text" && n.speaker && cfg.chars[n.speaker]) await this.speakerChara(n.speaker, n.face, 0);
        this.check(tok);
      }
      // ループ中のはずの効果音を鳴らし直す
      for (const [nm, vol] of this.seWant) this.playSeLoop(nm, vol);
      this.seWant.clear();
      await this.loop(index, tok, instantFirst);
    } catch (e) {
      if (e !== CANCEL) { console.error(e); this.emit("error", { line: this.pos && this.pos.line, msg: e.message }); this.finish(`エラー: ${e.message}`); }
    }
  }

  async loop(i, tok, instant) {
    const { nodes, labels } = this.prog;
    let guard = 0, jumped = false;
    const fail = msg => { this.emit("error", { line: this.pos.line, msg }); return this.finish(msg); };
    while (i < nodes.length) {
      this.check(tok);
      if (++guard > 5000) return fail("演出だけが続いてループしています。@jump の飛び先を確認してください。");
      /*#if timer*/
      // タイマーが切れたら行き先へ（再現中は、記録した位置で切れたことにする）
      if (this.rp && this.rp.choices.length && this.rp.choices[0].timer && this.rp.choices[0].index === i && this.timer) {
        this.rp.choices.shift(); this.fireTimer();
      }
      if (this.timerHit) {
        const t = this.timerHit; this.timerHit = null;
        if (!(t in labels)) return fail(`ラベル「${t}」が見つかりません`);
        this.emit("timer", { line: nodes[i] ? nodes[i].line : null, phase: "fire", to: t });
        jumped = true; i = labels[t]; this.prefetchFrom(i); continue;
      }
      /*#end*/
      const n = nodes[i];
      /*#if screens*/
      // 回想：始めたラベルから続けて読み進め、次のラベルに入ったら終える（ジャンプや選択肢で移ったときは続ける）
      if (this.recall && !jumped && i !== this.recall.start && (this.prog.labelsAt[i] || []).length) return this.endRecall();
      // 回想：ジャンプや条件分岐で、まだ通っていないラベルへ入ろうとしたら、そこで終える（未開放のルートは見せない）
      if (this.recall && jumped && i !== this.recall.start && !this.recallOpen(i)) { this.emit("recall", { phase: "locked", line: n.line }); return this.endRecall(); }
      /*#end*/
      jumped = false;
      this.pos = { index: i, line: n.line };
      /*#if flags*/
      for (const l of this.prog.labelsAt[i] || []) {
        const k = "通過." + l;
        if (this.vars[k] !== true) { this.vars[k] = true; this.saveGlobals(); }
      }
      /*#end*/
      // 再現中：記録した選択をすべて使い切り、記録した位置まで来たら、そこからは手で操作できるようにする
      if (this.rp && !this.rp.choices.length && (this.rp.stop == null || i === this.rp.stop)) this.endReplay("reached");
      this.onLine && this.onLine(n.line);
      if (n.type === "text") {
        this.emit("say", { line: n.line, speaker: n.speaker, text: n.segs.filter(s => s.t === "s").map(s => s.s).join("").slice(0, 48) });
        await this.say(n, tok, instant); instant = false; guard = 0; i++;
      } else if (n.type === "choice") {
        const opt = await this.choose(n, tok); guard = 0;
        if (opt && opt.ended) return opt.ended; // 回想：選べる選択肢がなく、回想を終えた
        if (!opt) { i++; continue; }
        this.stopTimer();
        this.trace.choices.push({ line: opt.line, oi: opt.oi, text: opt.text });
        this.emit("chosen", { line: opt.line, text: opt.text, target: opt.target, oi: opt.oi });
        if (!opt.target) { i++; this.prefetchFrom(i); continue; }
        if (!(opt.target in labels)) return fail(`ラベル「${opt.target}」が見つかりません`);
        jumped = true; i = labels[opt.target]; this.prefetchFrom(i);
      /*#if screens*/
      } else if (n.name === "screen") {
        const act = await this.runScreen(n.args[0], n.line); this.check(tok); guard = 0;
        if (act.type !== "timeout") this.stopTimer();
        if (act.type === "recall") return this.playRecall(this.prog, this.cfg, act.label, act.screen);
        if (act.type === "jumpstart") return this.start(this.prog, this.cfg, labels[act.label]);
        if (act.type === "jump") {
          if (!(act.label in labels)) return fail(`ラベル「${act.label}」が見つかりません`);
          this.emit("jump", { line: n.line, to: act.label });
          jumped = true; i = labels[act.label]; this.prefetchFrom(i);
        } else if (act.type === "start") return this.start(this.prog, this.cfg, 0);
        else if (act.type === "title") return this.onTitle ? this.onTitle() : this.showTitle(this.prog, this.cfg);
        else i++;
      /*#end*/
      } else if (n.bad) {
        this.emit("error", { line: n.line, msg: `@${n.head}: ${n.bad}（この行は飛ばします）` }); i++;
      /*#if flags*/
      } else if (n.name === "if" || n.name === "elseif" || n.name === "else" || n.name === "endif") {
        if (n.name === "if") {
          const v = !!evalExpr(n.expr, this.vars);
          this.emit("cond", { line: n.line, text: n.raw, result: v });
          if (n.target) {
            if (!v) { i++; continue; }
            if (!(n.target in labels)) return fail(`ラベル「${n.target}」が見つかりません`);
            this.emit("jump", { line: n.line, to: n.target });
            jumped = true; i = labels[n.target]; this.prefetchFrom(i);
          } else i = v ? i + 1 : this.enterBranch(n.next);
        } else if (n.name === "endif") i++;
        else i = n.end; // 前の分岐を実行し終えて @でなければ 等に来たときは、ブロックの外へ
      /*#end*/
      } else {
        this.setState("running");
        this.emit("cmd", { line: n.line, name: n.name, text: (n.head + " " + (n.raw || "")).trim() });
        const r = await this.exec(n, tok, false);
        if (r && r.end) return r.title ? this.finishToTitle(r.fade, tok) : this.finish();
        if (r && r.jump != null) {
          if (!(r.jump in labels)) return fail(`ラベル「${r.jump}」が見つかりません`);
          this.emit("jump", { line: n.line, to: r.jump });
          jumped = true; i = labels[r.jump]; this.prefetchFrom(i);
        } else i++;
      }
    }
    this.finish();
  }

  /*#if flags*/
  // CG を見たら「見た.名前」を true にしてブラウザに残す（ギャラリーで使う）
  markSeen(name) {
    if (!this.cfg.cg || !(name in this.cfg.cg)) return;
    const k = "見た." + name;
    if (this.vars[k] !== true) { this.vars[k] = true; this.saveGlobals(); this.emit("var", { name: k, from: undefined, to: true, line: this.pos && this.pos.line }, true); }
  }
  // 「共通.」で始まる変数は、セーブに関係なくブラウザに残す（クリア済み・回想の解放など）
  globalsKey() { return "hagoromo.global." + (this.cfg.settings.title || "") + "|"; }
  loadGlobals(replay) {
    let g = {};
    try { g = JSON.parse(lsGet(this.globalsKey()) || "{}") || {}; } catch (e) {}
    // 不具合報告の再現では、遊んだ人の環境の値を使う（保存はしない）
    if (replay && replay.vars) { g = {}; for (const k of Object.keys(replay.vars)) if (isGlobalVar(k)) g[k] = replay.vars[k]; this.noGlobalSave = true; }
    else this.noGlobalSave = false;
    for (const k of Object.keys(g)) if (isGlobalVar(k)) this.vars[k] = g[k];
  }
  saveGlobals() {
    if (this.noGlobalSave) return;
    const g = {};
    for (const k of Object.keys(this.vars)) if (isGlobalVar(k)) g[k] = this.vars[k];
    lsSet(this.globalsKey(), JSON.stringify(g));
  }
  // 条件が外れたとき：次の @でなければもし を順に調べ、入る分岐の先頭を返す
  enterBranch(j) {
    const nodes = this.prog.nodes;
    for (let guard = 0; guard < 1000; guard++) {
      const n = nodes[j];
      if (!n || n.type !== "cmd") return j;
      if (n.name === "elseif") {
        const v = !n.bad && !!evalExpr(n.expr, this.vars);
        this.emit("cond", { line: n.line, text: n.raw, result: v });
        if (v) return j + 1;
        j = n.next;
      } else return j + 1; // else / endif
    }
    return j;
  }
  /*#else*/
  markSeen() {}
  /*#end*/

  finish(err) {
    /*#if screens*/
    if (this.recall && !err) return this.endRecall();
    /*#end*/
    this.onLine && this.onLine(null);
    this.stopSe(null, 0); // ループ中の効果音は、ゲームが終わったら止める
    this.setState("end");
    if (!err) this.emit("end", { line: this.pos && this.pos.line });
    this.endEl.innerHTML = `<b>${esc(tr(this.cfg, "おわり"))}</b>${err ? `<div class="err">${esc(err)}</div>` : ""}<button type="button">${esc(tr(this.cfg, "最初から"))}</button>`;
    this.endEl.hidden = false;
    this.endEl.querySelector("button").addEventListener("click", e => { e.stopPropagation(); this.onRestart && this.onRestart(); });
  }

  async finishToTitle(ms, tok) {
    /*#if screens*/
    if (this.recall) return this.endRecall();
    /*#end*/
    if (ms) { await this.fade(1, ms); if (tok !== this.tok) return; }
    this.onLine && this.onLine(null);
    this.emit("end", { line: this.pos && this.pos.line, to: "title" });
    const go = this.onTitle || this.onRestart;
    const r = go ? go() : this.showTitle(this.prog, this.cfg);
    if (ms) {
      // 暗転したまま戻ったので、タイトル画面を同じ時間でフェードインする（標準のタイトルは画面の外の要素なので、それも）
      const ov = this.overlay; ov.style.transition = "none"; ov.style.opacity = 1; ov.getBoundingClientRect();
      this.fade(0, ms);
      const t = this.el.ownerDocument.getElementById("title");
      if (t && !t.hidden && t.animate) t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: "ease" });
    }
    return r;
  }

  async exec(c, tok, inst) {
    const o = c.opts, a = c.args;
    const F = (v, d) => inst ? 0 : this.T(parseMs(v, d));
    switch (c.name) {
      case "bg": await this.setBg(a[0] || "", F(o.fade ?? (isNum(a[1]) ? a[1] : undefined), 500)); break;
      case "chara": {
        const r = charaArgs(this.cfg.chars[a[0]], a.slice(1));
        await this.showChara(a[0], r.face, POS[o.pos] || r.pos, F(o.fade, 250), r.costume); break;
      }
      case "hide": case "clear": {
        const fade = F(o.fade ?? (isNum(a[1]) ? a[1] : undefined), 250);
        if (c.name === "clear" || !a[0] || ALL.has(a[0])) await this.hideAll(fade); else await this.hideChara(a[0], fade);
        break;
      }
      case "bgm":
        if (!a[0] || STOP.has(a[0])) this.stopBgm(F(o.fade, 800));
        else this.playBgm(a[0], num(o.vol, 0.8), F(o.fade, 0));
        break;
      case "stopbgm": this.stopBgm(F(o.fade ?? a[0], 800)); break;
      case "se": {
        // 「ループ」（ループ=あり）なら、@効果音停止 まで繰り返す
        const loop = a.slice(1).some(x => /^(ループ|loop)$/i.test(x)) || parseBool(o["ループ"] ?? o.loop ?? "", false);
        if (loop) { if (inst) this.seWant.set(a[0], num(o.vol, 1)); else await this.playSeLoop(a[0], num(o.vol, 1)); }
        else if (!inst) await this.playSe(a[0], num(o.vol, 1));
        break;
      }
      case "stopse": {
        // 名前を省くと、ループ中の効果音をすべて止める。時間を書くとフェードアウト
        const nm = a[0] && !(isNum(a[0]) && !this.cfg.se[a[0]]) ? a[0] : null, t = nm ? a[1] : a[0];
        if (inst) { if (nm) this.seWant.delete(nm); else this.seWant.clear(); }
        this.stopSe(nm, F(o.fade ?? o.time ?? t, 0));
        break;
      }
      case "video": if (!inst) await this.playVideo(a[0], o); break;
      case "anime": await this.playAnime(a.join(" "), null, inst); break;
      case "nameinput": await this.nameInput(c, inst); break;
      case "wait": if (!inst) await sleep(this.T(parseMs(a[0] ?? o.time, 500))); break;
      case "shake": if (!inst && this.ts) await this.shake(o.power ?? a[0], this.T(parseMs(o.time ?? a[1], 400))); break;
      case "flash": if (!inst && this.ts) await this.flash(o.color ?? a[0] ?? "#fff", this.T(parseMs(o.time ?? a[1], 300))); break;
      case "fadeout": await this.fade(1, F(a[0] ?? o.time, 600), o.color ?? a[1]); break;
      case "fadein": await this.fade(0, F(a[0] ?? o.time, 600)); break;
      /*#if flags*/
      case "set": {
        if (c.bad) break;
        // 途中から再生するための状態の再現では、ブラウザに残る変数（共通.・通過.）には触らない
        if (inst && isGlobalVar(c.var)) break;
        const had = hasVar(this.vars, c.var), cur = had ? this.vars[c.var] : 0, v = evalExpr(c.expr, this.vars);
        const to = c.op === "=" ? v : c.op === "+=" ? cur + v : c.op === "-=" ? cur - v : c.op === "*=" ? cur * v : (v ? cur / v : 0);
        this.vars[c.var] = to;
        if (isGlobalVar(c.var) && !inst) this.saveGlobals(); // 途中から再生するための状態の再現では保存しない
        this.emit("var", { line: c.line, name: c.var, from: had ? cur : undefined, to }, inst);
        break;
      }
      /*#end*/
      case "layer": await this.layerCmd(c, inst); break;
      case "unlayer": await this.unlayer(c, inst); break;
      case "jump": return { jump: a[0] };
      // @終了 タイトル [時間]：「おわり」を出さずにタイトル画面へ戻る（時間を書くと暗転してから）
      case "end": return /^(タイトル|title)$/i.test(a[0] || "") ? { end: true, title: true, fade: F(a[1] ?? o.time ?? o.fade, 0) } : { end: true };
      case "commentbox": this.commentBox(c, inst); break;
      case "comment": await this.addComment(c, tok, inst); break;
      case "timer": this.startTimer(c, inst); break;
      case "stoptimer": this.stopTimer(); break;
      case "recallend": if (this.recall && !inst) return { end: true }; break;
      // テキストウィンドウを消して、遊ぶ人がクリックするまで待つ（CG を見せる）。次の台詞で自動的に戻る
      // テキストウィンドウを消して、すぐ次へ進む。ウィンドウが戻る前（次の台詞・選択肢・@ウィンドウ表示）に1回クリックを待つ
      case "hidewindow": await this.hideWindow(inst ? 0 : this.T(parseMs(o.time ?? a[0], 300))); if (!inst) this.windowHeld = true; break;
      case "showwindow": if (!inst) await this.releaseWindow(); this.check(tok); this.msg.classList.remove("gone"); this.nameEl.hidden = true; this.textEl.textContent = ""; this.nextEl.hidden = true; break;
      case "waitclick": if (!inst) await this.waitWindowClick(); break;
      case "scene": {
        for (const it of (this.cfg.scenes[a[0]] || [])) {
          const cc = parseCommand(it.text, it.line);
          if (cc.name && !["jump", "end", "scene"].includes(cc.name)) {
            if (inst && ["se", "wait", "shake", "flash"].includes(cc.name)) continue;
            await this.exec(cc, tok, inst);
          }
        }
        break;
      }
    }
    this.check(tok);
  }

  // ----- visuals -----
  async setBg(name, fade) {
    const gen = this.tok; // 待っている間に再生し直されたら、古い再生は画面に触らない
    const none = isNoBg(this.cfg, name), file = none ? null : bgFileOf(this.cfg, name);
    const url = none ? null : (await this.url(file)) || phBg(name);
    if (!none) this.markSeen(name);
    if (gen !== this.tok) return;
    this.bgName = none ? null : name; // なしなら CG の間でもなくなる
    const layer = document.createElement("div");
    layer.className = "bgimg"; if (none) layer.style.backgroundColor = "#000"; else layer.style.backgroundImage = `url("${url}")`;
    layer.style.opacity = fade ? 0 : 1;
    this.bgLayer.append(layer);
    if (fade) { layer.getBoundingClientRect(); layer.style.transition = `opacity ${fade}ms ease`; layer.style.opacity = 1; await sleep(fade); }
    if (gen !== this.tok) return;
    [...this.bgLayer.children].forEach(ch => { if (ch !== layer) ch.remove(); });
  }
  freePos() {
    const used = new Set([...this.charas.values()].map(c => c.pos));
    return ["center", "left", "right"].find(p => !used.has(p)) || "center";
  }
  // 台詞で立ち絵を出す。CG（# CG の画像）を背景に出している間は、出ていない立ち絵は出さず、表情だけ覚えておく
  async speakerChara(name, face, fade) {
    if (this.onCg() && !this.charas.has(name)) { if (face) this.heldFace[name] = face; return; }
    await this.showChara(name, face, null, fade);
  }
  onCg() { return !!(this.bgName && this.cfg.cg && Object.prototype.hasOwnProperty.call(this.cfg.cg, this.bgName)); }
  // 書き出しで外した種類か（立ち絵なし版など。chara bg cg bgm se video voice）
  omitted(k) { return !!(this.cfg && this.cfg.omit && this.cfg.omit.indexOf(k) >= 0); }
  async showChara(name, face, pos, fade, costume) {
    if (!name || this.omitted("chara")) return; // 立ち絵なし版では出さない
    const def = this.cfg.chars[name];
    let c = this.charas.get(name);
    // CG の間に台詞で変えた表情は、次に立ち絵を出すときに使う
    const held = this.heldFace && this.heldFace[name]; if (held) delete this.heldFace[name];
    face = face || held || (c && c.face) || (def && (def.def || def.order[0])) || "";
    pos = pos || (c && c.pos) || (def && def.pos) || this.freePos();
    const gen = this.tok;
    /*#if parts*/
    if (hasBody(def)) return this.showLayered(name, def, face, pos, fade, costume, gen);
    /*#end*/
    const url = (c && c.face === face) ? null : ((await this.url(def && def.faces[face])) || phChara(name, face, def && def.color));
    if (gen !== this.tok) return;
    c = this.charaEl(name, fade);
    this.placeChara(c, pos);
    if (url) c.img.src = url;
    c.face = face;
    await this.charaIn(c, fade);
  }
  // 立ち絵の要素（なければ作る）
  charaEl(name, fade) {
    let c = this.charas.get(name);
    if (c) return c;
    const el = document.createElement("div"); el.className = "chara";
    const img = document.createElement("img"); img.alt = ""; img.className = "body"; el.append(img);
    c = { el, img, isNew: true }; this.charas.set(name, c); this.charaLayer.append(el);
    el.style.opacity = fade ? 0 : 1;
    return c;
  }
  placeChara(c, pos) { c.el.classList.remove("pos-left", "pos-center", "pos-right"); c.el.classList.add("pos-" + pos); c.pos = pos; }
  async charaIn(c, fade) {
    const isNew = c.isNew; c.isNew = false;
    if (isNew && fade) { c.el.getBoundingClientRect(); c.el.style.transition = `opacity ${fade}ms ease, left .35s ease, filter .2s`; c.el.style.opacity = 1; await sleep(fade); }
  }
  /*#if parts*/
  // 体の上に顔を重ねる。表情を変えるときは顔だけを重ねて切り替え、服装を変えるときは体ごと替える
  async showLayered(name, def, face, pos, fade, costume, gen) {
    let c = this.charas.get(name);
    costume = costumeOf(def, costume ?? this.costumes[name]);
    this.costumes[name] = costume;
    const newBody = !c || c.costume !== costume, newFace = newBody || c.face !== face;
    const [bodyUrl, faceUrl] = await Promise.all([newBody ? this.url(def.bodies[costume]) : null, newFace ? this.url(def.faces[face]) : null]);
    if (gen !== this.tok) return;
    const face2 = newFace && faceUrl ? Object.assign(new Image(), { alt: "", className: "face", src: faceUrl }) : null;
    c = this.charaEl(name, fade);
    if (newBody) {
      c.img.src = bodyUrl || phChara(name, face, def.color); c.ph = !bodyUrl;
      if (c.faceImg) { c.faceImg.remove(); c.faceImg = null; }
    }
    if (newFace && c.ph) c.img.src = phChara(name, face, def.color); // 体の画像がないときは、表情の名前を書いた仮の画像
    if (face2 && !c.ph) {
      await Promise.all([c.img.decode(), face2.decode()].map(p => p.catch(() => {})));
      if (gen !== this.tok) return;
      const W = c.img.naturalWidth || 1, H = c.img.naturalHeight || 1, xy = (def.faceXY && def.faceXY[face]) || def.bodyPos[costume] || def.facePos;
      const same = !xy || (face2.naturalWidth === W && face2.naturalHeight === H);
      Object.assign(face2.style, same ? { left: "0", top: "0", width: "100%" }
        : { left: (xy.x / W * 100) + "%", top: (xy.y / H * 100) + "%", width: (face2.naturalWidth / W * 100) + "%" });
      const old = c.faceImg, ms = old && fade !== 0 ? this.T(160) : 0;
      c.el.insertBefore(face2, (c.overs && c.overs[0]) || null); c.faceImg = face2; // 前髪・復元より下に入れる
      if (old && ms) {
        face2.style.opacity = 0; face2.getBoundingClientRect();
        face2.style.transition = `opacity ${ms}ms ease`; face2.style.opacity = 1;
        setTimeout(() => old.remove(), ms + 30);
      } else if (old) old.remove();
    } else if (newFace && !face2 && c.faceImg) { c.faceImg.remove(); c.faceImg = null; }
    // 前髪・復元：表情の上に重ねる（下地と同じ大きさの画像。キャラごとに1回だけ作る）
    if (!c.ph && !c.overs && (def.front || def.restore)) {
      const urls = await Promise.all([def.front, def.restore].filter(Boolean).map(o => this.url(o.path)));
      if (gen !== this.tok) return;
      c.overs = urls.filter(Boolean).map(u => { const im = Object.assign(new Image(), { alt: "", className: "over", src: u }); c.el.append(im); return im; });
    }
    c.face = face; c.costume = costume;
    this.placeChara(c, pos);
    await this.charaIn(c, fade);
  }
  /*#end*/
  async hideChara(name, fade) {
    const c = this.charas.get(name); if (!c) return;
    this.charas.delete(name);
    if (fade) { c.el.style.transition = `opacity ${fade}ms ease`; c.el.style.opacity = 0; await sleep(fade); }
    c.el.remove();
  }
  async hideAll(fade) { await Promise.all([...this.charas.keys()].map(n => this.hideChara(n, fade))); }
  setSpeaking(name) { for (const [n, c] of this.charas) c.el.classList.toggle("dim", !!name && n !== name); }
  /*#if effects*/
  async fade(to, ms, color) {
    // 暗転：メッセージ枠とボタンも、画面と同じ速さで消していく（すぐ消すと、枠のあった所だけ先に明るくなってしまう）
    const fadeUi = to === 1 && ms && !this.msg.classList.contains("gone");
    if (to === 1) {
      if (color) this.overlay.style.background = color;
      if (fadeUi) { this.el.style.setProperty("--ui-fade", ms + "ms"); this.el.classList.add("ui-fading"); } else this.msg.classList.add("gone");
    }
    this.overlay.style.transition = ms ? `opacity ${ms}ms ease` : "none";
    this.overlay.style.opacity = to;
    if (ms) await sleep(ms);
    if (fadeUi) { this.msg.classList.add("gone"); this.el.classList.remove("ui-fading"); }
    if (to === 0) this.overlay.style.background = "#000";
  }
  async shake(power, ms) {
    if (reduceMotion()) return; // 動きを減らす設定の端末では揺らさない
    const px = ({ "弱": .006, weak: .006, "中": .012, mid: .012, medium: .012, "強": .024, strong: .024 })[power] ?? (isNum(power) ? parseFloat(power) / 1000 : .012);
    const d = this.el.clientWidth * px, frames = [];
    for (let k = 0; k < 8; k++) frames.push({ transform: `translate(${(Math.random() * 2 - 1) * d}px, ${(Math.random() * 2 - 1) * d}px)` });
    frames.push({ transform: "none" });
    await this.shaker.animate(frames, { duration: ms, easing: "linear" }).finished.catch(() => {});
  }
  async flash(color, ms) {
    this.flashL.style.background = color;
    await this.flashL.animate([{ opacity: reduceMotion() ? .3 : .9 }, { opacity: 0 }], { duration: ms, easing: "ease-out" }).finished.catch(() => {}); // 動きを減らす設定では弱く
  }
  /*#else*/
  async fade() {} async shake() {} async flash() {}
  /*#end*/

  /*#if gallery*/
  // ---- CG ギャラリー：# CG の一覧。見た CG はサムネイル、まだの CG は ？？？。押すと全画面で、見た差分を順に送る ----
  async buildGallery(it, screenBox) {
    const grid = document.createElement("div"); grid.className = "scr-gallery";
    const cols = Math.max(1, Math.round(num(it.opts.cols, 4))), rows = Math.max(1, Math.round(num(it.opts.rows, 2)));
    const mode = /^(ページ|page|pages)$/i.test(it.opts.mode || "") ? "page" : /^(スライド|スライダー|slide|slider|carousel)$/i.test(it.opts.mode || "") ? "slide" : "scroll";
    grid.style.setProperty("--cols", cols); grid.style.setProperty("--rows", rows);
    const seen = n => this.vars["見た." + n] === true;
    for (const g of this.cfg.cgGroups || []) {
      const shown = g.variants.filter(seen);
      const cell = document.createElement("button"); cell.type = "button"; cell.className = "gal-cell";
      if (shown.length) {
        const u = (await this.url(this.cfg.cg[shown[0]])) || phBg(shown[0]);
        cell.style.backgroundImage = `url("${u}")`;
        cell.setAttribute("aria-label", g.name);
        if (g.variants.length > 1) { const c = document.createElement("span"); c.className = "gal-count"; c.textContent = `${shown.length}/${g.variants.length}`; cell.append(c); }
        cell.addEventListener("click", e => { e.stopPropagation(); this.viewCg(shown, screenBox); });
      } else {
        cell.classList.add("locked"); cell.disabled = true; cell.textContent = tr(this.cfg, "？？？");
      }
      grid.append(cell);
    }
    if (mode === "scroll") {
      if (!it.opts.w) grid.style.width = "90%";
      // 高さを書いていなければ中身に合わせる（多いときだけ上限まででスクロール）。上下の余白がそろう
      if (!it.opts.h) grid.style.maxHeight = "84%";
      return grid;
    }
    return this.galleryPager(grid, mode, cols * rows, it);
  }
  // シーン回想の一覧：# 回想 に登録した場面を並べる。始めるラベルを通ったか（もし を書いたときはその条件）で解放する
  async buildRecalls(it, pick) {
    const grid = document.createElement("div"); grid.className = "scr-gallery rec-list";
    const cols = Math.max(1, Math.round(num(it.opts.cols, 3))), rows = Math.max(1, Math.round(num(it.opts.rows, 2)));
    const mode = /^(ページ|page|pages)$/i.test(it.opts.mode || "") ? "page" : /^(スライド|スライダー|slide|slider|carousel)$/i.test(it.opts.mode || "") ? "slide" : "scroll";
    grid.style.setProperty("--cols", cols); grid.style.setProperty("--rows", rows);
    for (const r of this.cfg.recalls || []) {
      const open = r.cond ? !!evalExpr(r.cond, this.vars) : this.vars["通過." + r.label] === true;
      const cell = document.createElement("button"); cell.type = "button"; cell.className = "gal-cell rec-cell";
      const cap = document.createElement("span"); cap.className = "rec-title";
      if (open) {
        const f = r.image && screenImageFile(this.cfg, r.image);
        if (f) cell.style.backgroundImage = `url("${(await this.url(f)) || phBg(r.image)}")`;
        cap.textContent = r.name; cell.setAttribute("aria-label", r.name);
        cell.addEventListener("click", e => { e.stopPropagation(); pick({ bi: it.bi, text: r.name, recallName: r.name, action: { type: "recall", label: r.name } }); });
      } else {
        cell.classList.add("locked"); cell.disabled = true; cap.textContent = tr(this.cfg, "？？？");
      }
      cell.append(cap); grid.append(cell);
    }
    if (mode === "scroll") {
      if (!it.opts.w) grid.style.width = "90%";
      if (!it.opts.h) grid.style.maxHeight = "84%";
      return grid;
    }
    return this.galleryPager(grid, mode, cols * rows, it);
  }
  // ページ式：列×行 ずつ見せて ◀ ▶ でめくる。スライド式：横に並べてスワイプ（または ◀ ▶）で送る
  galleryPager(grid, mode, per, it) {
    const T = k => tr(this.cfg, k);
    const wrap = document.createElement("div"); wrap.className = `scr-galwrap gal-mode-${mode}`;
    if (!it.opts.w) wrap.style.width = "90%";
    grid.classList.add(`gal-mode-${mode}`);
    const nav = document.createElement("div"); nav.className = "gal-nav";
    const prev = document.createElement("button"), next = document.createElement("button"), info = document.createElement("span");
    prev.type = next.type = "button"; prev.className = next.className = "gal-turn"; info.className = "gal-page";
    prev.textContent = "◀"; next.textContent = "▶"; prev.setAttribute("aria-label", T("前へ")); next.setAttribute("aria-label", T("次へ"));
    nav.append(prev, info, next); wrap.append(grid, nav);
    const pages = Math.max(1, Math.ceil(grid.children.length / per));
    // 最後のページが欠けても枠の高さが変わらないよう、見えない空きで埋める
    if (mode === "page") for (let k = grid.children.length; k < pages * per; k++) { const b = document.createElement("button"); b.type = "button"; b.disabled = true; b.tabIndex = -1; b.className = "gal-cell gal-blank"; b.setAttribute("aria-hidden", "true"); grid.append(b); }
    const cells = [...grid.children];
    let page = 0;
    const update = () => {
      if (mode === "page") {
        cells.forEach((c, i) => { c.hidden = Math.floor(i / per) !== page; });
        info.textContent = `${page + 1} / ${pages}`;
        prev.disabled = page === 0; next.disabled = page >= pages - 1;
      } else {
        const max = grid.scrollWidth - grid.clientWidth;
        prev.disabled = grid.scrollLeft <= 1; next.disabled = grid.scrollLeft >= max - 1;
        info.textContent = "";
      }
      nav.hidden = mode === "page" ? pages <= 1 : grid.scrollWidth <= grid.clientWidth + 1;
    };
    const turn = d => {
      if (mode === "page") { const p = Math.max(0, Math.min(pages - 1, page + d)); if (p === page) return; page = p; update(); this.emit("gallery-page", { page: page + 1, pages }, true); }
      else grid.scrollBy({ left: d * grid.clientWidth, behavior: reduceMotion() ? "auto" : "smooth" });
    };
    prev.addEventListener("click", e => { e.stopPropagation(); turn(-1); });
    next.addEventListener("click", e => { e.stopPropagation(); turn(1); });
    wrap.addEventListener("keydown", e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); turn(e.key === "ArrowLeft" ? -1 : 1); } });
    if (mode === "page") {
      // ページ式もスワイプでめくれる（スライド式は横スクロールそのもの）
      let x0 = null;
      grid.addEventListener("pointerdown", e => { x0 = e.clientX; });
      grid.addEventListener("pointerup", e => { if (x0 != null && Math.abs(e.clientX - x0) > 40) turn(e.clientX < x0 ? 1 : -1); x0 = null; });
    } else grid.addEventListener("scroll", update, { passive: true });
    update();
    requestAnimationFrame(update); // 大きさが決まってから、矢印を出すかを決め直す
    return wrap;
  }
  async viewCg(names, screenBox) {
    const view = document.createElement("div"); view.className = "gal-view"; view.tabIndex = 0;
    const counter = document.createElement("span"); counter.className = "gal-counter"; view.append(counter);
    let k = 0;
    const show = async () => {
      const u = (await this.url(this.cfg.cg[names[k]])) || phBg(names[k]);
      view.style.backgroundImage = `url("${u}")`;
      counter.textContent = names.length > 1 ? `${k + 1} / ${names.length}` : "";
    };
    const close = () => { view.remove(); };
    view.addEventListener("click", e => { e.stopPropagation(); if (++k >= names.length) close(); else show(); });
    view.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.stopPropagation(); close(); }
      else if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); view.click(); }
    });
    await show();
    screenBox.append(view); view.focus({ preventScroll: true });
    this.emit("gallery", { name: names[0], count: names.length }, true);
  }
  /*#else*/
  async buildGallery() { return document.createElement("div"); }
  async buildRecalls() { return document.createElement("div"); }
  /*#end*/

  /*#if voice*/
  // ---- ボイス ----
  voiceVolume(speaker) { return this.volume("voice") * (speaker ? this.volume("v:" + speaker) : 1); }
  async playVoice(path, speaker) {
    this.stopVoice();
    if (!path) return;
    const gen = this.tok;
    const peek = this.res.peek(path);
    const url = peek === undefined ? this.res.streamUrl(path) : peek;
    this.emit("voice", { path, line: this.pos && this.pos.line, ok: !!url });
    if (!url || gen !== this.tok) { this.toast(`ボイス: ${path}（音声ファイル未読み込み）`); return; }
    const au = new Audio(url); au.volume = this.voiceVolume(speaker);
    this.voiceEl = au; this.voiceSpeaker = speaker;
    let done; this.voiceEnd = new Promise(r => { done = r; });
    const finish = () => { if (this.voiceEl === au) { this.voiceEl = null; this.voiceEnd = null; this.unduck(); } done(); };
    au.addEventListener("ended", finish); au.addEventListener("error", finish);
    this.duck();
    au.play().catch(finish);
  }
  stopVoice() {
    const au = this.voiceEl; if (!au) return;
    this.voiceEl = null; au.pause(); au.dispatchEvent(new Event("ended"));
    this.voiceEnd = null; this.unduck();
  }
  replayVoice() { if (this.lastVoice) this.playVoice(this.lastVoice.path, this.lastVoice.speaker); }
  showVoiceButton(path, speaker) {
    this.lastVoice = path ? { path, speaker } : null;
    const b = this.qmEl && this.qmEl.querySelector('[data-qm="voice"]'); if (b) b.hidden = !path;
  }
  // ボイスの間だけ BGM を下げる（# ボイス の「BGMを下げる」）
  duck() {
    const k = this.cfg.voice && this.cfg.voice.duck; if (!k || !this.bgm || this.ducked) return;
    this.ducked = true; this.ramp(this.bgm, (this.bgmBase ?? 1) * this.volume("bgm") * k, 200);
  }
  unduck() {
    if (!this.ducked) return; this.ducked = false;
    if (this.bgm) this.ramp(this.bgm, (this.bgmBase ?? 1) * this.volume("bgm"), 400);
  }
  /*#else*/
  playVoice() {} stopVoice() {} showVoiceButton() {}
  /*#end*/

  /*#if settings*/
  // ---- 設定：BGM・効果音の音量、文字の速さ、オートの速さ。ブラウザに残す ----
  settingsKey() { return "hagoromo.settings." + (this.cfg.settings.title || "") + "|"; }
  loadSettings() {
    let v = {};
    try { v = JSON.parse(lsGet(this.settingsKey()) || "{}") || {}; } catch (e) {}
    this.prefs = { bgm: 1, se: 1, voice: 1, text: 0.5, auto: 0.5, ...v };
  }
  setSetting(k, v) {
    this.prefs[k] = Math.max(0, Math.min(1, v));
    lsSet(this.settingsKey(), JSON.stringify(this.prefs));
    if (k === "se") for (const l of this.seLoops.values()) l.au.volume = l.base * this.prefs.se;
    if (k === "bgm" && this.bgm) this.bgm.volume = (this.bgmBase ?? 1) * this.prefs.bgm * (this.ducked ? this.cfg.voice.duck : 1);
    if ((k === "voice" || k.startsWith("v:")) && this.voiceEl) this.voiceEl.volume = this.voiceVolume(this.voiceSpeaker);
    this.emit("setting", { key: k, value: this.prefs[k] }, true);
  }
  volume(k) { return this.prefs && this.prefs[k] != null ? this.prefs[k] : 1; }
  // 文字の速さ：0.5 で config.md の文字速度どおり、右端（1）で一瞬、左端（0）で約3倍の遅さ
  textFactor() { const v = this.prefs ? this.prefs.text : 0.5; return v >= 0.99 ? 0 : Math.pow(2, (0.5 - v) * 3); }
  autoFactor() { const v = this.prefs ? this.prefs.auto : 0.5; return Math.pow(2, (0.5 - v) * 3); }
  // 設定の1項目のスライダー（設定画面と、画面定義の「スライダー」で使う）
  settingSlider(k) {
    const labels = { bgm: "BGM", se: "効果音", voice: "ボイス", text: "文字の速さ", auto: "オートの速さ" };
    const row = document.createElement("label"); row.className = "set-row";
    const name = document.createElement("span"); name.className = "set-name";
    name.textContent = labels[k] ? tr(this.cfg, labels[k]) : k.startsWith("v:") ? k.slice(2) : k; // v:名前 はキャラごとのボイス音量
    const input = document.createElement("input"); input.type = "range"; input.min = 0; input.max = 100; input.step = 1;
    input.value = Math.round(this.volume(k) * 100); input.setAttribute("aria-label", name.textContent);
    input.addEventListener("input", () => { this.setSetting(k, input.value / 100); if (k === "text" && this.onTextSetting) this.onTextSetting(); });
    ["click", "pointerdown", "keydown"].forEach(t => input.addEventListener(t, e => e.stopPropagation()));
    row.append(name, input);
    if (k === "text" || k === "auto") {
      const ends = document.createElement("span"); ends.className = "set-ends";
      ends.innerHTML = `<span>${esc(tr(this.cfg, "遅い"))}</span><span>${esc(tr(this.cfg, "速い"))}</span>`;
      row.append(ends);
    }
    return row;
  }
  // 設定画面。閉じたら解決する
  openSettings() {
    if (this.settingsOpen) return this.settingsOpen;
    if (!this.prefs) this.loadSettings();
    const box = document.createElement("div"); box.className = "settings";
    box.setAttribute("role", "dialog"); box.setAttribute("aria-label", tr(this.cfg, "設定"));
    const panel = document.createElement("div"); panel.className = "set-panel";
    const h = document.createElement("h2"); h.textContent = tr(this.cfg, "設定");
    panel.append(h);
    for (const k of ["bgm", "se"]) panel.append(this.settingSlider(k));
    /*#if voice*/
    // ボイスのある作品だけ、ボイス音量とキャラごとの音量を出す
    const voiced = [...new Set((this.prog ? this.prog.nodes : []).filter(n => n.voice).map(n => n.speaker).filter(Boolean))];
    if (this.prog && this.prog.nodes.some(n => n.voice)) {
      panel.append(this.settingSlider("voice"));
      for (const c of voiced) { const r = this.settingSlider("v:" + c); r.classList.add("set-sub"); panel.append(r); }
    }
    /*#end*/
    for (const k of ["text", "auto"]) panel.append(this.settingSlider(k));
    // 文字の速さの見本
    const sample = document.createElement("p"); sample.className = "set-sample";
    const full = tr(this.cfg, "文字はこの速さで表示されます。");
    let timer = 0;
    const play = () => {
      clearTimeout(timer); sample.textContent = "";
      const chars = Array.from(full), d = this.cfg.settings.speed * this.textFactor();
      if (!d) { sample.textContent = full; return; }
      let k = 0; const step = () => { sample.textContent += chars[k++]; if (k < chars.length) timer = setTimeout(step, d); else timer = setTimeout(play, 900); };
      step();
    };
    this.onTextSetting = play; play();
    panel.append(sample);
    const close = document.createElement("button"); close.type = "button"; close.className = "set-close"; close.textContent = tr(this.cfg, "閉じる");
    panel.append(close);
    box.append(panel);
    box.addEventListener("click", e => e.stopPropagation());
    this.el.append(box);
    close.focus({ preventScroll: true });
    this.emit("settings", { phase: "open" }, true);
    this.settingsOpen = new Promise(res => {
      const done = () => { const had = box.contains(this.el.ownerDocument.activeElement); clearTimeout(timer); this.onTextSetting = null; box.remove(); if (had) this.el.focus({ preventScroll: true }); this.settingsOpen = null; this.emit("settings", { phase: "close" }, true); res(); };
      close.addEventListener("click", e => { e.stopPropagation(); done(); });
      box.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); done(); } });
    });
    return this.settingsOpen;
  }
  /*#else*/
  loadSettings() { this.prefs = null; }
  volume() { return 1; } textFactor() { return 1; } autoFactor() { return 1; }
  openSettings() { return Promise.resolve(); }
  /*#end*/

  /*#if comments*/
  // ---- コメント欄：@コメント欄（配信のチャット欄／画面を横切って流れる）と @コメント 名前「本文」 ----
  commentBox(c, inst) {
    const o = c.opts, a0 = c.args[0] || "";
    this.closeComments();
    if (/^(非表示|消去|hide|off|none|なし)$/i.test(a0)) return;
    const flow = /^(流れる|flow|scroll|ニコニコ)$/i.test(o["形式"] || o.style || a0);
    const el = document.createElement("div"), side = POS[o.pos] || (this.el.classList.contains("vertical") ? "left" : "right");
    el.className = `cmt ${flow ? "cmt-flow" : "cmt-chat"} cmt-${side}`;
    const pct = (v, d) => Math.max(5, Math.min(100, num(v, d)));
    if (flow) el.style.height = pct(o["高さ"] ?? o.height, 70) + "%";
    else { el.style.width = pct(o["幅"] ?? o.width, this.el.classList.contains("portrait") ? 46 : 26) + "%"; el.style.height = pct(o["高さ"] ?? o.height, 62) + "%"; }
    el.style.setProperty("--cmt-size", Math.max(0.3, num(o["大きさ"] ?? o.size, 1)));
    el.setAttribute("aria-hidden", "true");
    this.el.append(el);
    this.cmt = { el, flow, ms: parseMs(o.time, 7000), lanes: [] };
  }
  closeComments() { if (this.cmt) { this.cmt.el.remove(); this.cmt = null; } }
  async addComment(c, tok, inst) {
    const p = parseComment(c), o = p.opts, wt = o.wait ?? o["待ち"];
    if (wt != null && !inst) { await sleep(this.T(parseMs(wt, 0))); this.check(tok); }
    if (!this.cmt) this.commentBox({ args: [], opts: {} }, inst);
    const C = this.cmt, name = interp(p.name, this.vars), text = interp(p.text, this.vars);
    const color = o.color ? (/^[#\w(),.%\s-]+$/.test(o.color) ? o.color : null) : null;
    if (!C.flow) {
      const it = document.createElement("div"); it.className = "cmt-item" + (inst || !this.ts ? "" : " new");
      if (name) { const n = document.createElement("span"); n.className = "cmt-name"; n.textContent = name; if (color) n.style.color = color; it.append(n); }
      const t = document.createElement("span"); t.className = "cmt-text"; t.textContent = text; it.append(t);
      C.el.append(it);
      while (C.el.children.length > 40) C.el.firstChild.remove();
      return;
    }
    // 流れる：空いている段に入れ、右から左へ。早送り・状態の再現中は出さない
    if (inst || !this.ts || this.skipMode || this.forceSkip) return;
    const it = document.createElement("div"); it.className = "cmt-fly"; it.textContent = text;
    if (color) it.style.color = color;
    C.el.append(it);
    const W = C.el.clientWidth, H = C.el.clientHeight, w = it.offsetWidth, h = it.offsetHeight || 1;
    const n = Math.max(1, Math.floor(H / h)), now = performance.now(), dur = C.ms;
    const speed = (W + w) / dur; // px/ms
    // 前のコメントの後ろが出きっていて、追いつかない段を探す。なければ空くのが一番早い段
    let best = 0, bt = Infinity;
    for (let i = 0; i < n; i++) { const t = C.lanes[i] || 0; if (t <= now) { best = i; bt = -1; break; } if (t < bt) { bt = t; best = i; } }
    C.lanes[best] = now + (w + h) / speed;
    it.style.top = (best * h) + "px";
    const an = it.animate([{ transform: `translateX(${W}px)` }, { transform: `translateX(${-w}px)` }], { duration: dur, easing: "linear" });
    an.onfinish = () => it.remove();
  }
  /*#else*/
  commentBox() {} closeComments() {} async addComment() {}
  /*#end*/
  /*#if timer*/
  // ---- タイマー：@タイマー 10秒 → ラベル。切れたら、待っているもの（文章・選択肢・画面）を打ち切ってラベルへ ----
  startTimer(c, inst) {
    this.stopTimer();
    if (inst) return;
    const m = (c.raw || "").match(/^(.*?)\s*(?:→|->|=>|⇒)\s*(\S+)/);
    if (!m) { this.emit("error", { line: c.line, msg: "「@タイマー 10秒 → ラベル」の形で書いてください" }); return; }
    const ms = parseMs(m[1].trim().split(/\s+/)[0], 0), show = !/^(なし|no|off|false)$/i.test(c.opts.show || "");
    this.timer = { target: m[2], line: c.line, ms };
    this.emit("timer", { line: c.line, phase: "start", ms, to: m[2] });
    if (show) {
      const bar = document.createElement("div"); bar.className = "timerbar";
      bar.style.animationDuration = ms + "ms"; this.el.append(bar); this.timer.bar = bar;
    }
    if (this.rp) return; // 再現中は時間では切れない（記録した位置で切れる）
    this.timer.handle = setTimeout(() => this.fireTimer(), ms);
  }
  fireTimer() {
    const t = this.timer; if (!t) return;
    this.stopTimer();
    this.timerHit = t.target;
    if (this.trace && !this.rp) this.trace.choices.push({ timer: true, index: this.pos ? this.pos.index : null, line: t.line, text: "時間切れ" });
    if (this.cancelWait) this.cancelWait(); else if (this.typing) this.skip = true;
  }
  stopTimer() {
    if (!this.timer) return;
    clearTimeout(this.timer.handle);
    if (this.timer.bar) this.timer.bar.remove();
    this.timer = null;
  }
  /*#else*/
  startTimer() {} stopTimer() {} fireTimer() {}
  /*#end*/

  /*#if screens*/
  // ---- 画面定義：タイトル・マップなど、config.md の # 画面 で組んだ画面を出し、押された部品の動作を返す ----
  async showScreen(name, line) {
    const def = this.cfg.screens && this.cfg.screens[name];
    if (!def) { this.emit("error", { line, msg: `画面「${name}」が config.md の # 画面 にありません` }); return { type: "back" }; }
    // その場の動作（アニメ・表示・隠す）の結果は、同じ @画面 の間（設定や別の画面から戻ってきても）残す
    this.scrState = this.scrState || new Map();
    if (!this.scrState.has(name)) this.scrState.set(name, { props: {}, hidden: {}, fired: {} });
    const state = this.scrState.get(name);
    const ctx = { name, state, parts: {}, closed: false, refresh: () => {} };
    for (const [k, p] of Object.entries(state.props)) ctx.parts[k] = { el: null, props: p, base: "", special: false };
    // 不具合報告の再現：記録した操作をそのまま使う（その場の操作は画面を出さずに結果だけ当てる）
    while (this.rp && this.rp.choices.length && this.rp.choices[0].screen === name && this.rp.choices[0].stay) {
      const want = this.rp.choices.shift(), it = def.items.find(x => x.bi === want.bi);
      if (!it) { this.emit("replay", { phase: "mismatch", line, want: want.text || "" }); this.endReplay("mismatch"); break; }
      this.trace.choices.push(want); this.emit("screen-pick", { line, name, text: want.text, stay: true });
      await this.runInline(it, ctx, true);
      const w = await this.checkWhens(def, ctx, true); if (w) return w;
    }
    const shown = def.items.filter(it => !it.cond || !!evalExpr(it.cond, this.vars));
    const pickable = shown.filter(it => it.action);
    if (this.rp && this.rp.choices.length) {
      const want = this.rp.choices.shift();
      if (want.screen === name && want.label) { this.trace.choices.push(want); this.emit("screen-pick", { line, name, text: want.label }); return { type: "jumpstart", label: want.label }; }
      if (want.screen === name && want.recall) { this.trace.choices.push(want); this.emit("screen-pick", { line, name, text: want.recall }); return { type: "recall", label: want.recall }; }
      const it = want.screen === name ? pickable.find(x => x.bi === want.bi) : null;
      if (it) { this.trace.choices.push({ line, screen: name, bi: it.bi, text: it.text }); this.emit("screen-pick", { line, name, text: it.text }); await this.runInline(it, ctx, true); return it.action; }
      this.emit("replay", { phase: "mismatch", line, want: want.text || want.screen || "" });
      this.endReplay("mismatch");
    } else if (this.rp) this.endReplay("reached");
    const gen = this.tok, box = document.createElement("div");
    box.className = "screen";
    const place = (el, it) => {
      el.classList.add("scr-el");
      el.style.left = num(it.opts.x, 50) + "%"; el.style.top = num(it.opts.y, 50) + "%";
      if (it.opts.w) el.style.width = num(it.opts.w, 10) + "%";
      if (it.opts.h) el.style.height = num(it.opts.h, 10) + "%";
    };
    const img = async (nm, cls) => {
      const u = (await this.url(screenImageFile(this.cfg, nm))) || phLayer(nm);
      const im = document.createElement("img"); im.alt = ""; im.src = u; if (cls) im.className = cls;
      try { await im.decode(); } catch (e) {}
      im.style.width = `calc(${im.naturalWidth || 320} * 100cqmin / 720)`;
      return im;
    };
    let picked;
    const done = new Promise(res => { picked = res; });
    this.cancelWait = () => picked({ timeout: true }); // タイマーが切れたら画面を閉じる
    const els = [];
    // 押したとき：その場の動作を順に実行し（途中でもう一度押しても反応しない）、画面を抜ける動作があれば抜ける
    const fire = async (it, el) => {
      if (el.dataset.busy) return;
      if (it.inline.length) {
        el.dataset.busy = "1"; el.classList.add("busy");
        if (!it.action) { this.trace.choices.push({ line, screen: name, bi: it.bi, text: it.text, stay: true }); this.emit("screen-pick", { line, name, text: it.text || it.part || "", stay: true }); }
        try { await this.runInline(it, ctx, false); } catch (e) { if (e !== CANCEL) throw e; return; }
        delete el.dataset.busy; el.classList.remove("busy");
        if (ctx.closed) return;
        const w = await this.checkWhens(def, ctx, false);
        if (w) return picked({ when: w });
      }
      if (it.action && !ctx.closed) picked(it);
    };
    for (const it of def.items) {
      const on = !it.cond || !!evalExpr(it.cond, this.vars);
      if (it.kind === "bgm") { if (on) this.playBgm(it.text, num(it.opts.vol, 0.8), 0); continue; }
      if (it.kind === "when") continue;
      let el;
      const acts = !!it.action || it.inline.length > 0;
      if (it.kind === "bg") {
        el = document.createElement("div"); el.className = "scr-bg";
        el.style.backgroundImage = `url("${(await this.url(screenImageFile(this.cfg, it.text))) || phBg(it.text)}")`;
      } else if (it.kind === "image" && !acts) { el = await img(it.text); place(el, it); }
      else if (it.kind === "slider") { el = this.settingSlider(it.setting); el.classList.add("scr-slider"); if (!it.opts.w) el.style.width = "40%"; place(el, it); }
      else if (it.kind === "flow") { el = this.buildFlow(it, picked); place(el, it); }
      else if (it.kind === "gallery") { el = await this.buildGallery(it, box); place(el, it); }
      else if (it.kind === "recalls") { el = await this.buildRecalls(it, x => picked(x)); place(el, it); }
      else if (it.kind === "text") {
        el = document.createElement("div"); el.className = "scr-text"; el.textContent = interp(it.text, this.vars);
        el.dataset.fs = it.opts.size ? `calc(var(--fs) * ${num(it.opts.size, 1)})` : "var(--fs)"; el.style.fontSize = el.dataset.fs;
        if (it.opts.color) el.style.color = it.opts.color;
        place(el, it);
      } else {
        // ボタン・領域と、押せる画像
        el = document.createElement("button"); el.type = "button";
        el.className = it.kind === "area" || it.kind === "image" ? "scr-area" : "scr-btn";
        const label = interp(it.text, this.vars), pic = it.kind === "image" ? it.text : it.opts.image;
        if (pic) { el.classList.add("img"); el.append(await img(pic)); el.setAttribute("aria-label", it.kind === "image" ? it.part : (label || pic)); }
        else if (it.kind === "button") el.textContent = label;
        else el.setAttribute("aria-label", label || "領域");
        if (it.opts.hover) el.append(await img(it.opts.hover, "on"));
        if (it.opts.size) el.style.fontSize = `calc(var(--fs) * .95 * ${num(it.opts.size, 1)})`;
        place(el, it);
        el.addEventListener("click", e => { e.stopPropagation(); fire(it, el).catch(err => { if (err !== CANCEL) console.error(err); }); });
      }
      // 名前の付いた部品（画像と、名前= を付けた部品）は、アニメ・表示・隠す から動かせる
      const pn = it.part || it.opts.name;
      if (pn && el.classList.contains("scr-el")) {
        const props = state.props[pn] || (state.props[pn] = { x: num(it.opts.x, 50), y: num(it.opts.y, 50), scale: 1, rotate: 0, opacity: 1, blend: "normal" });
        ctx.parts[pn] = { el, props, base: "", special: false };
        if (it.pivot) el.style.transformOrigin = it.pivot;
        if (this.applyLayer) this.applyLayer(el, props, "", 0); // アニメで動かすときの基準（回転の向きをそろえる）
      }
      els.push({ it, el, pn });
      box.append(el);
    }
    // 変数や 表示・隠す が変わったら、「もし」と表示を当て直す
    // 1行の文字は、画面（縦長の画面や小さい枠）の幅に収まるように小さくする。文字の幅を 1文字の大きさとの比で測り、
    // 大きさを「置いた位置から画面の端まで（幅= があればその幅）」に入る値までに抑える。画面の大きさが変わっても CSS だけで追いつく
    const fitTexts = () => {
      if (!box.isConnected) return;
      for (const { it, el } of els) {
        if (!el.classList.contains("scr-text") || el.hidden) continue;
        el.style.fontSize = el.dataset.fs;
        const px = parseFloat(getComputedStyle(el).fontSize), wd = el.scrollWidth;
        if (!px || !wd) continue;
        const x = parseFloat(el.style.left) || 50, room = it.opts.w ? num(it.opts.w, 100) : 2 * Math.min(x, 100 - x) - 6;
        el.style.fontSize = `min(${el.dataset.fs}, ${Math.max(room, 1).toFixed(2)}cqw / ${(wd / px).toFixed(4)})`;
      }
    };
    ctx.refresh = () => {
      for (const { it, el, pn } of els) el.hidden = (it.cond && !evalExpr(it.cond, this.vars)) || !!(pn && state.hidden[pn]);
      this.layoutGroups(def, els, ctx);
      fitTexts();
    };
    ctx.refresh();
    if (gen !== this.tok) return { type: "back" };
    this.el.append(box); this.el.classList.add("screen-open"); this.setState("screen");
    fitTexts(); if (document.fonts) document.fonts.ready.then(() => { if (!ctx.closed) fitTexts(); });
    this.emit("screen", { line, name });
    // フォーカスがゲームの中にあるときだけ、最初のボタンに移す（エディタで入力中にプレビューが出し直しても、入力を邪魔しない）
    const first = [...box.querySelectorAll("button")].find(b => !b.hidden); if (first && this.ownsFocus()) first.focus({ preventScroll: true });
    this.screenCtx = ctx; // デバッグパネルで変数を変えたら、画面を描き直す
    ctx.redraw = () => picked({ redraw: true });
    // 開いた時点で満たしている「いつ」と、くりかえしのアニメ
    const w0 = await this.checkWhens(def, ctx, false);
    const it = this.timerHit ? { timeout: true } : w0 ? { when: w0 } : await done;
    ctx.closed = true; if (this.screenCtx === ctx) this.screenCtx = null;
    this.cancelWait = null;
    box.remove(); this.el.classList.remove("screen-open"); this.setState("running");
    if (it.timeout) return { type: "timeout" };
    if (it.redraw) return { type: "redraw" };
    if (it.when) return it.when;
    this.trace.choices.push(it.recallName ? { line, screen: name, bi: it.bi, text: it.text, recall: it.recallName } : it.label ? { line, screen: name, bi: it.bi, text: it.text, label: it.label } : { line, screen: name, bi: it.bi, text: it.text });
    this.emit("screen-pick", { line, name, text: it.text || (it.opts && it.opts.image) || "領域" });
    return it.action;
  }
  // ### 並べる：出ている部品だけを、先頭の位置から 間隔 ずつずらして並べる（揃え=中央 なら並び全体の中心を合わせる）
  layoutGroups(def, els, ctx) {
    (def.groups || []).forEach((g, gi) => {
      const list = els.filter(x => x.it.group === gi && !x.el.hidden);
      const horiz = /^(横|h|horizontal|row)$/i.test(g.opts.dir || ""), al = g.opts.align || "";
      // 揃え：先頭（上・左）に合わせる／中央に合わせる／末尾（下・右）に合わせる（下から積む）
      const center = /^(中央|中|center|middle)$/i.test(al), end = /^(下|右|末尾|後ろ|end|bottom|right)$/i.test(al);
      const x0 = num(g.opts.x, 50), y0 = num(g.opts.y, 50), gap = num(g.opts.gap, 12), off = center ? (list.length - 1) / 2 : end ? list.length - 1 : 0;
      list.forEach(({ el, pn }, k) => {
        const x = horiz ? x0 + (k - off) * gap : x0, y = horiz ? y0 : y0 + (k - off) * gap;
        el.style.left = x + "%"; el.style.top = y + "%";
        if (pn && ctx.parts[pn]) { ctx.parts[pn].props.x = x; ctx.parts[pn].props.y = y; } // アニメで動かすときの基準も合わせる
      });
    });
  }
  // その場の動作を順に実行する。inst（記録の再現）のときは、時間をかけずに結果だけ当てる
  async runInline(it, ctx, inst) {
    for (const a of it.inline) {
      if (ctx.closed && !inst) return;
      if (a.type === "anime") await this.playAnime(a.name, ctx, inst);
      else if (a.type === "set") await this.exec(a.cmd, this.tok, false);
      else if (a.type === "se") { if (!inst) await this.playSe(a.name, 1); }
      else if (a.type === "show" || a.type === "hide") ctx.state.hidden[a.part] = a.type === "hide";
      ctx.refresh();
    }
  }
  // 「- いつ: 条件 → 動作」：条件を満たしたとき1回だけ動作する。画面を抜ける動作ならそれを返す
  async checkWhens(def, ctx, inst) {
    for (const it of def.items) {
      if (it.kind !== "when" || ctx.state.fired[it.bi] || !it.cond || !evalExpr(it.cond, this.vars)) continue;
      ctx.state.fired[it.bi] = true;
      this.emit("screen-when", { name: ctx.name, cond: it.condSrc }, true);
      await this.runInline(it, ctx, inst);
      if (it.action) return it.action;
    }
    return null;
  }
  // 「画面 名前」で別の画面に切り替えながら、ラベル移動・戻る・開始・タイトルのどれかが選ばれるまで出し続ける
  // 「戻る」は、ひとつ前の画面に戻る（最初の画面なら呼び出し元へ戻る）
  async runScreen(name, line) {
    const stack = [];
    this.scrState = new Map(); // その場の動作の結果は、この @画面 の間だけ残す
    for (let k = 0; k < 200; k++) {
      const act = await this.showScreen(name, line);
      if (act.type === "screen") {
        // すでに通ってきた画面へ移るときは、そこまで履歴を巻き戻す（行き来しても「戻る」で閉じられるように）
        const at = stack.indexOf(act.name);
        if (at >= 0) stack.length = at; else stack.push(name);
        name = act.name; continue;
      }
      if (act.type === "back" && stack.length) { name = stack.pop(); continue; }
      if (act.type === "settings") { await this.openSettings(); continue; } // 閉じたら同じ画面に戻る
      if (act.type === "redraw") continue; // 同じ画面を描き直す（行き来の記録は変えない）
      return act.type === "recall" ? { ...act, screen: name } : act;
    }
    return { type: "back" };
  }
  // ---- 回想：指定したラベルから何もない状態で再生し、@回想終わり か @終了 で元の画面に戻る ----
  playRecall(prog, cfg, label, screen) {
    // # 回想 に登録した名前なら、そのラベルと変数で始める
    const r = (cfg.recallMap || {})[label], vars = r ? r.vars : null;
    if (r) label = r.label;
    if (!(label in prog.labels)) { this.emit("error", { msg: `回想のラベル「${label}」が見つかりません` }); return this.showTitle(prog, cfg, screen); }
    this.emit("recall", { phase: "start", label, name: r ? r.name : null });
    return this.start(prog, cfg, prog.labels[label], { recall: { screen, start: prog.labels[label], vars } });
  }
  // 回想中に入ってよい位置か：ラベルがない位置か、そこのラベルのどれかを通ったことがある
  recallOpen(i) {
    const ls = this.prog.labelsAt[i] || [];
    return !ls.length || ls.some(l => this.vars["通過." + l] === true);
  }
  endRecall() {
    const r = this.recall; this.recall = null;
    this.emit("recall", { phase: "end", line: this.pos && this.pos.line });
    return this.showTitle(this.prog, this.cfg, r.screen);
  }
  // ---- フローチャート：ラベルのつながりを図にする。通過したラベルを押すとそこから再開 ----
  buildFlow(it, picked) {
    const g = this.prog.flow || (this.prog.flow = labelGraph(this.prog));
    const seen = l => this.vars["通過." + l] === true, hide = /^(隠す|hide)$/i.test(it.opts.unvisited || "");
    const NW = 170, NH = 46, GX = 36, GY = 64, PAD = 24;
    const rows = new Map();
    for (const n of g.nodes) { if (hide && !seen(n)) continue; const d = g.depth[n]; if (!rows.has(d)) rows.set(d, []); rows.get(d).push(n); }
    const depths = [...rows.keys()].sort((a, b) => a - b), pos = {};
    let W = 0;
    depths.forEach((d, r) => rows.get(d).forEach((n, c) => { pos[n] = { x: PAD + c * (NW + GX), y: PAD + r * (NH + GY) }; W = Math.max(W, PAD * 2 + (c + 1) * (NW + GX) - GX); }));
    // 行ごとに中央寄せ
    for (const d of depths) { const row = rows.get(d), w = row.length * (NW + GX) - GX, off = (W - PAD * 2 - w) / 2; row.forEach(n => { pos[n].x += off; }); }
    const H = PAD * 2 + depths.length * (NH + GY) - GY;
    const ns = "http://www.w3.org/2000/svg", mk = (t, a) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
    const svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, class: "flow-svg" });
    svg.style.width = `calc(${W} * 100cqmin / 480)`; // 枠に収まらない大きな図は枠の中でスクロール
    for (const [a, outs] of g.edges) for (const b of outs) {
      if (!pos[a] || !pos[b]) continue;
      const x1 = pos[a].x + NW / 2, y1 = pos[a].y + NH, x2 = pos[b].x + NW / 2, y2 = pos[b].y;
      const back = y2 <= y1;
      const d = back ? `M${x1} ${y1} C${x1 + 90} ${y1 + 40}, ${x2 + 90} ${y2 - 40}, ${x2} ${y2}` : `M${x1} ${y1} C${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`;
      svg.append(mk("path", { d, class: "flow-edge" + (seen(a) && seen(b) ? " on" : "") }));
    }
    for (const n of Object.keys(pos)) {
      const v = seen(n), grp = mk("g", { class: "flow-node" + (v ? " on" : ""), transform: `translate(${pos[n].x} ${pos[n].y})` });
      grp.append(mk("rect", { width: NW, height: NH, rx: 10 }));
      const tx = mk("text", { x: NW / 2, y: NH / 2 + 6, "text-anchor": "middle" }); tx.textContent = v ? n : tr(this.cfg, "？？？");
      grp.append(tx);
      if (v) {
        grp.setAttribute("tabindex", "0"); grp.setAttribute("role", "button"); grp.setAttribute("aria-label", n);
        const go = e => { e.stopPropagation(); picked({ bi: it.bi, text: n, label: n, action: { type: "jumpstart", label: n } }); };
        grp.addEventListener("click", go);
        grp.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") go(e); });
      }
      svg.append(grp);
    }
    const box = document.createElement("div"); box.className = "scr-flow";
    if (!it.opts.w) box.style.width = "90%";
    if (!it.opts.h) box.style.height = "75%";
    box.append(svg);
    return box;
  }
  // ## タイトル（または回想から戻るときはその画面）を出す。なければすぐ始める
  async showTitle(prog, cfg, first = "タイトル") {
    if (!(cfg.screens && cfg.screens[first])) return this.start(prog, cfg, 0);
    const tok = ++this.tok;
    this.prog = prog; this.cfg = cfg; this.reset();
    if (!prog.assets) annotate(prog, cfg);
    this.vars = Object.create(null);
    /*#if flags*/
    this.loadGlobals();
    /*#end*/
    this.loadPersist(); this.loadSettings(); this.trace = { start: 0, choices: [] }; this.pos = null;
    this.emit("start", { line: null, label: "（タイトル画面）" });
    this.prefetchFrom(0);
    try {
      await this.applyUi(); this.check(tok);
      const act = await this.runScreen(first, null); this.check(tok);
      if (act.type === "recall") return this.playRecall(prog, cfg, act.label, act.screen);
      if ((act.type === "jump" || act.type === "jumpstart") && act.label in prog.labels) return this.start(prog, cfg, prog.labels[act.label]);
      if (act.type === "title" || (act.type === "back" && first !== "タイトル")) return this.showTitle(prog, cfg);
      return this.start(prog, cfg, 0);
    } catch (e) { if (e !== CANCEL) { console.error(e); this.finish(`エラー: ${e.message}`); } }
  }
  /*#else*/
  async runScreen() { return { type: "back" }; }
  endRecall() {}
  showTitle(prog, cfg) { return this.start(prog, cfg, 0); }
  /*#end*/

  /*#if layers*/
  // ---- レイヤー：画像を自由に置いて、位置・拡大・回転・透明度・合成方法をアニメーションで変える ----
  // 名前が「背景」「画面」や登場中のキャラ名なら、その要素自体を動かす
  layerTarget(name) {
    if (name === "背景" || name === "bg") return { kind: "special", el: this.bgLayer, key: "bgProps", base: "" };
    if (name === "画面" || name === "screen") return { kind: "special", el: this.shaker, key: "screenProps", base: "" };
    const c = this.charas.get(name);
    if (c && !this.layers.has(name)) return { kind: "chara", el: c.el, c, base: "translateX(-50%)" };
    return null;
  }
  async layerCmd(c, inst) {
    const name = c.args[0]; if (!name) return;
    const opt = {}, rel = {};
    for (let [k, v] of Object.entries(c.opts)) {
      let sign = null; const m = k.match(/^(.*?)([+\-])$/);
      if (m) { k = m[1]; sign = m[2]; }
      k = KEY[k.toLowerCase()] || KEY[k] || k;
      if (sign) rel[k] = sign === "-" ? -num(v, 0) : num(v, 0); else opt[k] = v;
    }
    const time = inst ? 0 : this.T(parseMs(opt.time, 0));
    const ease = ({ "直線": "linear", linear: "linear", "加速": "ease-in", "ease-in": "ease-in", "減速": "ease-out", "ease-out": "ease-out" })[opt.ease] || "ease-in-out";
    const special = this.layerTarget(name);
    let L, props, el, base = "";
    if (special) {
      el = special.el; base = special.base;
      props = special.kind === "chara" ? (special.c.lp = special.c.lp || { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blend: "normal" })
        : (this[special.key] = this[special.key] || { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blend: "normal" });
    } else {
      const gen = this.tok;
      L = this.layers.get(name);
      const isNew = !L;
      if (isNew) {
        el = document.createElement("div"); el.className = "lyr";
        L = { el, img: null, props: { x: 50, y: 50, scale: 1, rotate: 0, opacity: 1, blend: "normal", z: "front" } };
        this.layers.set(name, L);
      }
      el = L.el; props = L.props;
      if (c.args[1]) {
        const file = this.cfg.images[c.args[1]] ?? (this.cfg.cg && this.cfg.cg[c.args[1]]) ?? (looksFile(c.args[1]) ? c.args[1] : null);
        this.markSeen(c.args[1]);
        const url = (await this.url(file)) || phLayer(c.args[1]);
        if (!L.img) { L.img = document.createElement("img"); L.img.alt = ""; el.append(L.img); }
        if (gen !== this.tok) return;
        L.img.src = url;
        try { await L.img.decode(); } catch (e) {}
        if (gen !== this.tok) return;
        // 画像は「画面の高さ 720」を基準にした大きさで表示する
        L.img.style.width = `calc(${L.img.naturalWidth || 320} * 100cqmin / 720)`;
      }
      el.classList.toggle("group", !L.img);
      if (opt.z) props.z = /^(奥|back)$/i.test(opt.z) ? "back" : "front";
      if (opt.parent !== undefined) props.parent = opt.parent; // 親は指定し直すまで変わらない
      const parent = props.parent && props.parent !== name && this.layers.get(props.parent);
      const box = parent ? parent.el : props.z === "back" ? this.layersBack : this.layersFront;
      if (el.parentNode !== box) box.append(el);
      if (isNew && time && opt.opacity === undefined) { props.opacity = 0; this.applyLayer(el, props, "", 0); props.opacity = 1; }
    }
    for (const k of ["x", "y", "scale", "rotate", "opacity"]) {
      if (opt[k] !== undefined) props[k] = num(opt[k], props[k]);
      if (rel[k] !== undefined) props[k] += rel[k];
    }
    if (opt.blend) props.blend = ({ "通常": "normal", "乗算": "multiply", "スクリーン": "screen", "加算": "plus-lighter", "オーバーレイ": "overlay" })[opt.blend] || opt.blend;
    this.applyLayer(el, props, base, time, ease, !!special);
    if (time && !/^(なし|no|false|off)$/i.test(opt.wait || "")) await sleep(time);
  }
  applyLayer(el, p, base, time, ease = "ease-in-out", special = false) {
    const tr = `${time}ms ${ease}`;
    el.style.transition = time ? `left ${tr}, top ${tr}, transform ${tr}, opacity ${tr}, filter .2s` : "none";
    if (special) el.style.transform = `${base} translate(${p.x}cqw, ${p.y}cqh) rotate(${p.rotate}deg) scale(${p.scale})`;
    else { el.style.left = p.x + "%"; el.style.top = p.y + "%"; el.style.transform = `translate(-50%, -50%) rotate(${p.rotate}deg) scale(${p.scale})`; }
    el.style.opacity = p.opacity; el.style.mixBlendMode = p.blend;
    if (!time) el.getBoundingClientRect();
  }
  async unlayer(c, inst) {
    const name = c.args[0], time = inst ? 0 : this.T(parseMs(c.opts.time ?? (isNum(c.args[1]) ? c.args[1] : undefined), 0));
    const names = !name || ALL.has(name) ? [...this.layers.keys()] : [name];
    const jobs = names.map(async n => {
      const sp = this.layerTarget(n);
      if (sp) { // 背景・画面・キャラは元の状態に戻す
        const p = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blend: "normal" };
        if (sp.kind === "chara") sp.c.lp = null; else this[sp.key] = null;
        this.applyLayer(sp.el, p, sp.base, time, "ease-in-out", true);
        if (time) await sleep(time);
        return;
      }
      const L = this.layers.get(n); if (!L) return;
      this.layers.delete(n);
      if (time) { L.el.style.transition = `opacity ${time}ms ease`; L.el.style.opacity = 0; await sleep(time); }
      L.el.remove();
    });
    await Promise.all(jobs);
  }
  /*#else*/
  async layerCmd() {} async unlayer() {}
  /*#end*/

  // ----- text & choices -----
  async say(n, tok, instant) {
    await this.releaseWindow(); this.check(tok);
    // 前の文章と名前は、立ち絵を出すのを待つ前に消す（暗転のあとなどに、前の文章が一瞬見えないように）
    this.endEl.hidden = true; this.textEl.textContent = ""; this.nextEl.hidden = true;
    const ch = n.speaker ? this.cfg.chars[n.speaker] : null;
    if (n.speaker) {
      this.nameEl.textContent = interp((ch && ch.display) || n.speaker, this.vars); this.nameEl.hidden = false; // 表示名（{主人公} など）があればそちら
      this.nameEl.style.setProperty("--nc", (ch && ch.color) || "#c9d1e0");
    } else this.nameEl.hidden = true;
    // 隠れていたメッセージ枠（最初・暗転のあと）は、立ち絵が出てから出す
    if (ch) await this.speakerChara(n.speaker, n.face, instant ? 0 : this.T(200));
    this.check(tok);
    this.msg.classList.remove("gone");
    this.setSpeaking(ch ? n.speaker : null);
    this.announce((n.speaker ? this.nameEl.textContent + "　" : "") + n.segs.map(x => x.t === "s" ? interp(x.s, this.vars) : x.t === "r" ? x.base : "").join(""));
    this.textEl.textContent = ""; this.nextEl.hidden = true;
    /*#if comfort*/
    // 既読スキップ：未読の文章に来たら止まる（Ctrl を押している間は未読も飛ばす）
    const rk = this.readKeyOf(n);
    if (this.skipMode && !this.readSet.has(rk) && !this.forceSkip) this.setSkip(false);
    const skipping = this.skipMode || this.forceSkip;
    /*#else*/
    const skipping = false;
    /*#end*/
    this.typing = true; this.skip = !!instant || skipping; this.setState("typing");
    // ボイス：次の行に進んだら止め（設定による）、スキップ中は鳴らさない
    if (this.cfg.voice && this.cfg.voice.stop !== false) this.stopVoice();
    if (n.voice && !skipping && !this.rp) this.playVoice(voicePath(this.cfg, n), n.speaker);
    this.showVoiceButton(n.voice && !skipping ? voicePath(this.cfg, n) : null, n.speaker);
    const speed = this.T(this.cfg.settings.speed) * this.textFactor();
    // 文章は最初に全部並べておき（まだの文字は見えなくしておく）、1文字ずつ見せていく。
    // 打ちながら要素を足すと、ルビの行が途中で高くなって文章全体が下にずれたり、行の折り返しが途中で変わったりするため
    const units = n.segs.map(s => {
      if (s.t !== "s" && s.t !== "r") {
        if (s.c.name === "br") this.textEl.append(document.createElement("br"));
        return null;
      }
      const shown = document.createTextNode(""), rest = document.createElement("span");
      rest.className = "unrev"; rest.textContent = s.t === "r" ? s.base : interp(s.s, this.vars);
      if (s.t === "r") {
        const rb = document.createElement("ruby"), rt = document.createElement("rt");
        rt.textContent = s.ruby; rt.className = "unrev"; rb.append(shown, rest, rt); this.textEl.append(rb);
        return { shown, rest, rt };
      }
      this.textEl.append(shown, rest);
      return { shown, rest };
    });
    for (let si = 0; si < n.segs.length; si++) {
      const s = n.segs[si], u = units[si];
      if (u) {
        if (u.rt) u.rt.removeAttribute("class"); // ルビ：振り仮名は親文字を出し始めるときに出す
        else u.rest.textContent = interp(s.s, this.vars); // 途中の命令で変数が変わったときのために、読み直す
        const chars = Array.from(u.rest.textContent);
        for (let k = 0; k < chars.length; k++) {
          if (this.skip || !speed) { u.shown.data += chars.slice(k).join(""); break; }
          u.shown.data += chars[k]; u.rest.textContent = chars.slice(k + 1).join(""); await sleep(speed); this.check(tok);
        }
        u.rest.remove();
      } else {
        const c = s.c;
        if (c.name === "br") { /* 改行は最初に並べてある */ }
        else if (c.name === "wait") { if (!this.skip && this.ts) { await sleep(this.T(parseMs(c.args[0] ?? c.opts.time, 500))); this.check(tok); } }
        else if (c.name === "shake" || c.name === "flash" || c.name === "se") { this.exec(c, tok, false).catch(() => {}); }
        else if (!["jump", "end", "scene"].includes(c.name)) await this.exec(c, tok, false);
      }
    }
    this.typing = false; this.nextEl.hidden = false;
    this.lastLen = this.textEl.textContent.length;
    /*#if comfort*/
    this.markRead(rk); this.pushHistory(n);
    if (skipping && !this.rp) { await sleep(30); this.check(tok); return; }
    /*#end*/
    // クリック待ちのアイコン：右下（既定）か、文章の直後
    const inline = this.cfg.ui && this.cfg.ui.waitPos === "inline";
    this.nextEl.classList.toggle("inline", inline);
    if (inline) this.textEl.append(this.nextEl); else if (this.nextEl.parentNode !== this.msg) this.msg.append(this.nextEl);
    await this.waitClick(); this.check(tok);
  }
  async choose(n, tok) {
    await this.releaseWindow(); this.check(tok);
    let shown = n.options.filter(o => !o.cond || !!evalExpr(o.cond, this.vars));
    /*#if screens*/
    // 回想中：まだ通っていないラベルへ行く選択肢は「？？？」で押せなくする（設定で隠すこともできる）
    let locked = new Set();
    if (this.recall) {
      locked = new Set(shown.filter(o => o.target && o.target in this.prog.labels && !this.recallOpen(this.prog.labels[o.target])));
      if (this.cfg.settings.recallLocked === "hide") { shown = shown.filter(o => !locked.has(o)); locked = new Set(); }
      if (shown.length ? shown.every(o => locked.has(o)) : n.options.some(o => !o.cond || !!evalExpr(o.cond, this.vars))) {
        this.emit("recall", { phase: "locked", line: n.line }); return { ended: this.endRecall() };
      }
    }
    /*#else*/
    const locked = new Set();
    /*#end*/
    this.emit("choice", { line: n.line, options: shown.map(o => interp(o.text, this.vars)), hidden: n.options.length - shown.length });
    if (!shown.length) { this.emit("error", { line: n.line, msg: "表示できる選択肢がないので、次の行へ進みます" }); return null; }
    if (this.rp && this.rp.choices.length) {
      const want = this.rp.choices.shift(), o = want.screen || want.timer ? null : shown.find(x => x.oi === want.oi);
      // 選択肢は番号で照合する。同じ言語の記録なら文言も一致するか確かめる
      if (o && (!this.rp.sameLang || o.text === want.text)) return o;
      this.emit("replay", { phase: "mismatch", line: n.line, want: want.text });
      this.endReplay("mismatch");
    } else if (this.rp) this.endReplay("reached");
    this.setSkip(false);
    this.choosing = true; this.nextEl.hidden = true; this.setState("choice");
    this.choicesEl.innerHTML = ""; this.choicesEl.hidden = false;
    const picked = this.timerHit ? null : await new Promise(res => {
      this.cancelWait = () => res(null); // タイマーが切れたら選ばずに抜ける
      shown.forEach(o => {
        const b = document.createElement("button"); b.type = "button";
        if (locked.has(o)) { b.textContent = tr(this.cfg, "？？？"); b.disabled = true; b.classList.add("locked"); }
        else { b.textContent = interp(o.text, this.vars); b.addEventListener("click", e => { e.stopPropagation(); res(o); }); }
        this.choicesEl.append(b);
      });
      // キーボード：↑↓で選択肢を移り、数字キーでその番号を選ぶ。フォーカスがゲームにあれば最初の選択肢に置く
      const all = [...this.choicesEl.children], bs = all.filter(b => !b.disabled);
      this.choiceKeys = e => {
        const k = bs.indexOf(this.el.ownerDocument.activeElement);
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); bs[(k + (e.key === "ArrowDown" ? 1 : bs.length - 1 + (k < 0 ? 1 : 0))) % bs.length].focus(); }
        else if (/^[1-9]$/.test(e.key) && all[+e.key - 1] && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); all[+e.key - 1].click(); }
        else if (e.key === "Enter" || e.key === " ") e.stopPropagation(); // 選択肢のボタンが自分で押される
      };
      this.el.addEventListener("keydown", this.choiceKeys, true);
      if (this.ownsFocus()) bs[0].focus({ preventScroll: true });
    });
    this.el.removeEventListener("keydown", this.choiceKeys, true);
    const hadFocus = this.choicesEl.contains(this.el.ownerDocument.activeElement);
    this.cancelWait = null;
    this.choicesEl.hidden = true; this.choicesEl.innerHTML = ""; this.choosing = false;
    if (hadFocus) this.el.focus({ preventScroll: true });
    this.setState("running");
    this.check(tok);
    return picked;
  }

  // ----- audio -----
  toast(t) {
    if (!this.debug) return;
    const d = document.createElement("div"); d.className = "toast"; d.textContent = t;
    this.toastsEl.append(d); setTimeout(() => d.remove(), 2500);
  }
  /*#if audio*/
  ramp(au, to, ms) {
    return new Promise(res => {
      const from = au.volume, t0 = performance.now();
      const step = t => { const k = Math.min(1, (t - t0) / ms); au.volume = from + (to - from) * k; k < 1 ? requestAnimationFrame(step) : res(); };
      requestAnimationFrame(step);
    });
  }
  playBgm(name, vol, fade) {
    if (this.bgmName === name && this.bgm) return;
    this.stopBgm(300);
    this.bgmName = name;
    if (this.omitted("bgm")) return;
    const file = normPath(this.cfg.bgm[name] ?? (looksFile(name) ? name : null));
    // 読み込み済みならそれを使い、まだなら通信しながら再生（全部読み終わるのを待たない）
    const peek = file ? this.res.peek(file) : null;
    const url = peek === undefined ? this.res.streamUrl(file) : peek;
    this.toast(`♪ BGM: ${name}${url ? "" : "（音声ファイル未読み込み）"}`);
    if (!url) return;
    const base = Math.min(1, vol) * this.volume("bgm");
    let loop = this.cfg.bgmLoop && this.cfg.bgmLoop[name];
    // 書き出しで MP3 にした BGM：頭の無音を飛ばし、元の長さで継ぎ目なく繰り返す（ループ位置もその分ずらす）
    const tm = this.cfg.trim && this.cfg.trim[file];
    if (tm) loop = { start: (loop ? loop.start : 0) + tm[0], end: (loop && loop.end != null ? loop.end : tm[1]) + tm[0], offset: tm[0] };
    // ループ位置があれば Web Audio で継ぎ目なく繰り返す（全体を読んでから鳴らす）。なければ <audio> で通信しながら流す
    const au = !loop ? new Audio(url) : webAudioOk()
      ? new LoopBgm(url, loop, e => this.toast(`BGM: ${name}（読み込めませんでした: ${e && e.message || e}）`)) : new LoopAudio(url, loop);
    if (!loop) au.loop = true;
    au.volume = fade ? 0 : base; this.bgm = au; this.bgmBase = Math.min(1, vol);
    this.emit("bgm", { name, loop: loop && !tm ? [loop.start, loop.end] : this.cfg.bgmLoop && this.cfg.bgmLoop[name] ? [this.cfg.bgmLoop[name].start, this.cfg.bgmLoop[name].end] : null }, true);
    au.play().catch(() => { this.pendingBgm = au; });
    if (fade) this.ramp(au, base, fade);
  }
  stopBgm(fade) {
    const au = this.bgm; this.bgm = null; this.bgmName = null;
    if (!au) return;
    if (!fade) { au.pause(); return; }
    this.ramp(au, 0, fade).then(() => au.pause());
  }
  // ループする効果音：継ぎ目が出ないように Web Audio で鳴らす（BGM のループと同じ仕組み）。同じ名前は重ねない
  async playSeLoop(name, vol) {
    if (this.omitted("se")) return;
    const base = Math.min(1, vol), cur = this.seLoops.get(name);
    if (cur) { cur.base = base; cur.au.volume = base * this.volume("se"); return; }
    const sf = normPath(this.cfg.se[name] ?? (looksFile(name) ? name : null)), tm = this.cfg.trim && this.cfg.trim[sf];
    const gen = this.tok, url = await this.url(sf);
    if (gen !== this.tok || this.seLoops.has(name)) return;
    if (!url) { this.toast(`効果音: ${name}（音声ファイル未読み込み）`); return; }
    const lp = tm ? { start: tm[0], end: tm[0] + tm[1], offset: tm[0] } : { start: 0, end: null };
    const au = !webAudioOk() ? new LoopAudio(url, lp) : new LoopBgm(url, lp, e => this.toast(`効果音: ${name}（読み込めませんでした: ${e && e.message || e}）`));
    au.volume = base * this.volume("se");
    this.seLoops.set(name, { au, base });
    this.emit("se", { name, loop: true }, true);
    au.play().catch(() => { (this.pendingSe = this.pendingSe || []).push(au); }); // 自動再生が止められたら、次のクリックで鳴らす
  }
  stopSe(name, fade) {
    for (const nm of name ? [name] : [...this.seLoops.keys()]) {
      const l = this.seLoops.get(nm); if (!l) continue;
      this.seLoops.delete(nm);
      if (!fade) l.au.pause(); else this.ramp(l.au, 0, fade).then(() => l.au.pause());
    }
  }
  async playSe(name, vol) {
    if (this.omitted("se")) return;
    const url = await this.url(this.cfg.se[name] ?? (looksFile(name) ? name : null));
    if (!url) { this.toast(`効果音: ${name}（音声ファイル未読み込み）`); return; }
    const au = new Audio(url); au.volume = Math.min(1, vol) * this.volume("se"); au.play().catch(() => {});
  }
  /*#else*/
  playBgm() {} stopBgm() {} async playSe() {} async playSeLoop() {} stopSe() {}
  /*#end*/
  /*#if video*/
  // ---- 動画：先読みせず、再生しながら読む。数ノード先に来たら冒頭だけ読ませておく ----
  videoFile(name) { return normPath((this.cfg.videos || {})[name] ?? (looksFile(name) ? name : null)); }
  videoUrl(p) { const peek = this.res.peek(p); return peek === undefined ? this.res.streamUrl(p) : peek; }
  prepareVideos(i) {
    if (this.omitted("video")) return;
    this.videoPrep = this.videoPrep || new Map();
    const near = new Set();
    for (let k = i; k < Math.min(i + 8, this.prog.nodes.length); k++) for (const a of this.prog.assets[k] || []) if (a.kind === "video") near.add(a.path);
    for (const [p, v] of this.videoPrep) if (!near.has(p)) { v.removeAttribute("src"); v.load(); this.videoPrep.delete(p); }
    for (const p of near) {
      if (this.videoPrep.has(p)) continue;
      const url = this.videoUrl(p); if (!url) continue;
      const v = document.createElement("video"); v.preload = "auto"; v.muted = true; v.playsInline = true; v.src = url;
      this.videoPrep.set(p, v);
    }
  }
  async playVideo(name, o) {
    if (this.omitted("video")) return; // 動画なし版では飛ばす
    const path = this.videoFile(name), url = path && this.videoUrl(path);
    this.emit("video", { name, path, line: this.pos && this.pos.line, ok: !!url });
    if (!url) { this.toast(`動画: ${name}（動画ファイル未読み込み）`); return; }
    /*#if comfort*/if (this.skipMode || this.forceSkip) return;/*#end*/
    const prep = this.videoPrep && this.videoPrep.get(path); if (prep) this.videoPrep.delete(path);
    const v = prep || document.createElement("video");
    if (!prep) { v.preload = "auto"; v.src = url; }
    v.playsInline = true; v.muted = false; v.volume = Math.min(1, num(o.vol, 1)) * this.volume("bgm");
    const skippable = parseBool(o.skip, true) !== false, gen = this.tok;
    const box = document.createElement("div"); box.className = "movie"; box.append(v); this.el.append(box);
    this.setState("video");
    await new Promise(done => {
      let watch = 0;
      const end = () => {
        if (!box.isConnected) return;
        clearInterval(watch); v.pause(); box.remove(); this.el.removeEventListener("keydown", key, true); this.stopVideo = () => {};
        this.emit("video-end", { name }, true); done();
      };
      const skip = e => { e.stopPropagation(); e.preventDefault(); if (skippable) end(); };
      const key = e => { if (e.key === "Enter" || e.key === " " || e.key === "Escape") skip(e); };
      box.addEventListener("pointerdown", skip); box.addEventListener("click", e => e.stopPropagation());
      this.el.addEventListener("keydown", key, true);
      v.addEventListener("ended", end);
      v.addEventListener("error", () => { this.toast(`動画: ${name}（再生できませんでした）`); end(); });
      this.stopVideo = end;
      // 音つきで再生できないとき（自動再生の制限）は、音を消して再生する
      v.play().catch(() => { v.muted = true; v.play().catch(end); });
      watch = setInterval(() => { if (gen !== this.tok /*#if comfort*/|| this.skipMode || this.forceSkip/*#end*/) end(); }, 150);
    });
    if (gen === this.tok) this.setState("running");
  }
  stopVideo() {}
  /*#else*/
  prepareVideos() {} async playVideo() {} stopVideo() {}
  /*#end*/
  /*#if anime*/
  // ---- アニメ：# アニメ に並べた動きを、画面の部品（名前の付いた画像）やレイヤー・背景・立ち絵に順に当てる ----
  animeTarget(name, ctx) {
    if (ctx && ctx.parts[name]) return ctx.parts[name];
    const sp = this.layerTarget(name);
    if (sp) {
      const def = () => ({ x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blend: "normal" });
      const props = sp.kind === "chara" ? (sp.c.lp = sp.c.lp || def()) : (this[sp.key] = this[sp.key] || def());
      return { el: sp.el, props, base: sp.base, special: true };
    }
    const L = this.layers.get(name);
    return L ? { el: L.el, props: L.props, base: "", special: false } : null;
  }
  // 1行分の動きを当てて、かかる時間を返す（同時の行は呼んだ側でまとめて待つ）
  animeStep(t, opts, inst) {
    const o = {}, rel = {};
    for (let [k, v] of Object.entries(opts)) {
      let sign = null; const m = k.match(/^(.*?)([+\-])$/);
      if (m) { k = m[1]; sign = m[2]; }
      k = KEY[k.toLowerCase()] || KEY[k] || k;
      if (sign) rel[k] = sign === "-" ? -num(v, 0) : num(v, 0); else o[k] = v;
    }
    const time = inst ? 0 : this.T(parseMs(o.time, 0));
    const ease = ({ "直線": "linear", linear: "linear", "加速": "ease-in", "ease-in": "ease-in", "減速": "ease-out", "ease-out": "ease-out" })[o.ease] || "ease-in-out";
    for (const k of ["x", "y", "scale", "rotate", "opacity"]) {
      if (o[k] !== undefined) t.props[k] = num(o[k], t.props[k]);
      if (rel[k] !== undefined) t.props[k] += rel[k];
    }
    if (o.blend) t.props.blend = ({ "通常": "normal", "乗算": "multiply", "スクリーン": "screen", "加算": "plus-lighter", "オーバーレイ": "overlay" })[o.blend] || o.blend;
    if (t.el) this.applyLayer(t.el, t.props, t.base, time, ease, t.special);
    return time;
  }
  async playAnime(name, ctx, inst) {
    const a = this.cfg.animes && this.cfg.animes[name];
    if (!a) { this.emit("error", { line: this.pos && this.pos.line, msg: `アニメ「${name}」が config.md の # アニメ にありません` }); return; }
    const gen = this.tok, alive = () => gen === this.tok && !(ctx && ctx.closed);
    // 「同時」の行は前の行とまとめて動かし、まとめた中でいちばん長い時間だけ待つ
    const groups = [];
    for (const st of a.steps) { if (st.together && groups.length) groups[groups.length - 1].push(st); else groups.push([st]); }
    const once = async () => {
      let total = 0;
      for (const g of groups) {
        if (!alive()) return total;
        let wait = 0;
        for (const st of g) {
          if (st.wait != null) { wait = Math.max(wait, inst ? 0 : this.T(st.wait)); continue; }
          const t = this.animeTarget(st.target, ctx);
          if (!t) { this.emit("error", { line: this.pos && this.pos.line, msg: `アニメ「${name}」: 「${st.target}」という部品・レイヤーがありません` }); continue; }
          wait = Math.max(wait, this.animeStep(t, st.opts, inst));
        }
        total += wait;
        if (wait) await sleep(wait);
      }
      return total;
    };
    this.emit("anime", { line: this.pos && this.pos.line, name, loop: a.loop });
    if (a.loop) {
      // くりかえし：待たずに次へ進み、画面を閉じるか再生し直すまで続ける（動きを減らす設定と、状態の再現では動かさない）
      if (inst || reduceMotion()) return;
      (async () => { while (alive()) { if (!(await once())) break; } })();
      return;
    }
    await once();
  }
  /*#else*/
  async playAnime() {}
  /*#end*/
  /*#if nameinput*/
  // ---- 名前入力：端末のキーボードで入力し、確認してから変数に入れる ----
  async nameInput(c, inst) {
    const key = toHalf(c.args[0] || ""), o = c.opts;
    if (!key || (inst && isGlobalVar(key))) return;
    const def = String(o.def ?? ""), max = Math.max(1, Math.round(num(o.max, 8)));
    (this.nameVars = this.nameVars || {})[key] = def;
    const store = "hagoromo.name." + (this.cfg.settings.title || "") + "|" + key;
    let v = def;
    // 途中からの再生・記録の再現・自動送りでは尋ねずに既定の名前で進む
    if (!inst && !this.rp && !this.auto) {
      /*#if comfort*/this.setSkip(false); this.setAutoPlay(false);/*#end*/
      v = await this.askName(lsGet(store) ?? def, def, max, parseBool(o.confirm, true) !== false);
      if (v !== def) lsSet(store, v);
    }
    const from = hasVar(this.vars, key) ? this.vars[key] : undefined;
    this.vars[key] = v;
    /*#if flags*/
    if (isGlobalVar(key) && !inst) this.saveGlobals();
    /*#end*/
    this.emit("var", { line: c.line, name: key, from, to: v }, inst);
  }
  askName(initial, def, max, confirm) {
    const T = (k, a) => tr(this.cfg, k, a), gen = this.tok, prev = this.state;
    const chars = t => typeof Intl !== "undefined" && Intl.Segmenter ? [...new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(t)].map(x => x.segment) : Array.from(t);
    // シナリオの記号として扱われる文字と改行・制御文字は入れない。前後の空白は取る
    const clean = t => chars(String(t).replace(/[「」『』\[\]{}［］｛｝<>\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim()).slice(0, max).join("");
    const box = document.createElement("div"); box.className = "namein"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", T("名前を入力してください"));
    box.innerHTML = `<div class="ni-panel"><p class="ni-title"></p><input class="ni-input" type="text" autocomplete="off" enterkeyhint="done" spellcheck="false"><p class="ni-note"></p><div class="ni-btns"><button type="button" class="ni-ok"></button><button type="button" class="ni-reset"></button></div></div>`;
    const q = x => box.querySelector(x), input = q(".ni-input"), title = q(".ni-title"), note = q(".ni-note"), ok = q(".ni-ok"), sub = q(".ni-reset");
    input.setAttribute("aria-label", T("名前を入力してください"));
    for (const ev of ["click", "pointerdown", "keydown", "keyup", "wheel", "touchstart", "touchend"]) box.addEventListener(ev, e => e.stopPropagation(), { passive: ev !== "wheel" && ev !== "keydown" });
    this.el.append(box); this.setState("input");
    this.emit("nameinput", { line: this.pos && this.pos.line, max });
    return new Promise(done => {
      let asking = null;
      const count = () => { note.textContent = `${chars(input.value).length} / ${max}`; };
      const own = this.ownsFocus(); // エディタで入力中なら、名前の欄にフォーカスを移さない
      const edit = () => {
        asking = null; title.textContent = T("名前を入力してください"); input.hidden = false; ok.textContent = T("決定"); sub.textContent = T("元に戻す");
        count(); if (own || box.contains(this.el.ownerDocument.activeElement)) { input.focus(); input.select(); }
      };
      const finish = v => { box.remove(); if (gen === this.tok) this.setState(prev === "input" ? "running" : prev); done(v); };
      // 上限を超えたら、使えない文字を除いたうえで上限までにする（変換中は待つ）
      const fit = () => { if (chars(input.value).length > max) input.value = clean(input.value); count(); };
      input.addEventListener("input", e => { if (!e.isComposing) fit(); else count(); });
      input.addEventListener("compositionend", fit);
      input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); ok.click(); } });
      ok.addEventListener("click", () => {
        if (asking != null) return finish(asking);
        const v = clean(input.value) || def;
        if (!confirm) return finish(v);
        asking = v; input.hidden = true; note.textContent = "";
        title.textContent = T("「{name}」でよろしいですか？", { name: v }); ok.textContent = T("はい"); sub.textContent = T("いいえ"); ok.focus();
      });
      sub.addEventListener("click", () => { if (asking != null) edit(); else { input.value = def; count(); input.focus(); } });
      input.value = initial; edit();
    });
  }
  /*#else*/
  async nameInput() {}
  /*#end*/
}
