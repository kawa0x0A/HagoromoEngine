// ---------- name tables (日本語・英語 両対応) ----------
const CMD = {};
function defCmd(name, aliases) { [name, ...aliases].forEach(a => { CMD[a.toLowerCase()] = name; }); }
defCmd("bg", ["背景", "cg"]);
defCmd("chara", ["キャラ", "立ち絵", "登場"]);
defCmd("hide", ["退場", "消去"]);
defCmd("clear", ["全退場"]);
defCmd("bgm", ["音楽"]);
defCmd("stopbgm", ["bgm停止", "音楽停止"]);
defCmd("se", ["効果音"]);
defCmd("stopse", ["効果音停止"]);
defCmd("wait", ["待機", "待つ"]);
defCmd("shake", ["揺れ", "揺らす"]);
defCmd("flash", ["フラッシュ"]);
defCmd("fadeout", ["暗転"]);
defCmd("fadein", ["明転"]);
defCmd("jump", ["ジャンプ"]);
defCmd("scene", ["場面"]);
defCmd("end", ["終了"]);
defCmd("br", ["改行"]);
defCmd("set", ["変数", "代入"]);
defCmd("layer", ["レイヤー"]);
defCmd("voice", ["v", "ボイス"]);
defCmd("video", ["動画", "ムービー", "movie"]);
defCmd("anime", ["アニメ", "animation"]);
defCmd("nameinput", ["名前入力", "name-input", "input-name"]);
defCmd("screen", ["画面"]);
defCmd("timer", ["タイマー"]);
defCmd("stoptimer", ["タイマー停止"]);
defCmd("recallend", ["回想終わり"]);
defCmd("hidewindow", ["ウィンドウ非表示"]);
defCmd("showwindow", ["ウィンドウ表示"]);
defCmd("waitclick", ["クリック待ち"]);
defCmd("unlayer", ["レイヤー消去"]);
defCmd("commentbox", ["コメント欄"]);
defCmd("comment", ["コメント"]);
defCmd("if", ["もし"]);
defCmd("elseif", ["elif", "でなければもし"]);
defCmd("else", ["でなければ"]);
defCmd("endif", ["ここまで"]);

const KEY = { skip: "skip", "スキップ": "skip", "既定": "def", default: "def", "最大": "max", max: "max", "確認": "confirm", confirm: "confirm", fade: "fade", "フェード": "fade", pos: "pos", "位置": "pos", vol: "vol", "音量": "vol",
  time: "time", "時間": "time", color: "color", "色": "color", power: "power", "強さ": "power",
  x: "x", "横": "x", y: "y", "縦": "y", scale: "scale", "拡大": "scale", rotate: "rotate", "回転": "rotate",
  opacity: "opacity", "透明度": "opacity", blend: "blend", "合成": "blend", z: "z", "重なり": "z",
  ease: "ease", "動き": "ease", wait: "wait", "待つ": "wait", parent: "parent", "親": "parent", show: "show", "表示": "show" };
const POS = { left: "left", "左": "left", center: "center", "中央": "center", "中": "center", right: "right", "右": "right" };
const ALL = new Set(["all", "全員", "すべて"]);
const STOP = new Set(["stop", "停止", "off"]);
const SECTION = { "キャラクター": "chars", "キャラ": "chars", characters: "chars", chars: "chars",
  "背景": "bg", backgrounds: "bg", bg: "bg", bgm: "bgm", "音楽": "bgm", "効果音": "se", se: "se", sounds: "se",
  "場面": "scenes", scenes: "scenes", "設定": "settings", settings: "settings",
  ui: "ui", "文言": "texts", texts: "texts", "画像": "images", images: "images", "画面": "screens", screens: "screens", cg: "cg", "ＣＧ": "cg", "スチル": "cg", "ボイス": "voice", voice: "voice", "動画": "videos", "ムービー": "videos", videos: "videos", movies: "videos", "シナリオ": "scenarios", scenarios: "scenarios", scenario: "scenarios", "表記": "proof", proofreading: "proof", "アニメ": "animes", "アニメーション": "animes", animations: "animes", anime: "animes",
  "回想": "recalls", "シーン回想": "recalls", recalls: "recalls", recall: "recalls" };
// # 表記 の項目（エディタの「表記のゆれ」で調べるかどうか）。左が config.md に書く名前
const PROOF_NAMES = { dots: "三点リーダ", dash: "ダッシュ", space: "「！」「？」のあとの空き", wave: "波ダッシュの混在", bang: "感嘆符・疑問符の全角と半角", num: "数字の全角と半角" };
const PROOFKEY = { "三点リーダ": "dots", "ダッシュ": "dash", "「！」「？」のあとの空き": "space", "！？のあとの空き": "space", "空き": "space", "波ダッシュの混在": "wave", "波ダッシュ": "wave",
  "感嘆符・疑問符の全角と半角": "bang", "感嘆符・疑問符": "bang", "数字の全角と半角": "num", "数字": "num" };
// # ボイス の項目
const VOICEKEY = { "フォルダ": "folder", folder: "folder", "形式": "ext", format: "ext", ext: "ext",
  "次の行で止める": "stop", stop: "stop", "bgmを下げる": "duck", duck: "duck", "オフラインに含める": "offline", offline: "offline" };
// # 画面 の部品
const SCREEN_KIND = { "背景": "bg", bg: "bg", background: "bg", "画像": "image", image: "image", "文字": "text", text: "text",
  "ボタン": "button", button: "button", "領域": "area", area: "area", bgm: "bgm", "音楽": "bgm", "フローチャート": "flow", flowchart: "flow", "スライダー": "slider", slider: "slider", "ギャラリー": "gallery", gallery: "gallery", "いつ": "when", when: "when", "回想": "recalls", "回想一覧": "recalls", recalls: "recalls" };
// 設定の項目（設定画面とスライダーで使う）
const SETTING_KEYS = { "bgm": "bgm", "BGM": "bgm", "BGM音量": "bgm", "音楽": "bgm", "効果音": "se", "効果音音量": "se", se: "se",
  "文字の速さ": "text", "文字速度": "text", text: "text", "オートの速さ": "auto", "オート速度": "auto", auto: "auto" };
const SCREEN_KEY = { "幅": "w", w: "w", width: "w", "高さ": "h", h: "h", height: "h", "大きさ": "size", size: "size",
  "画像": "image", image: "image", "選択中": "hover", hover: "hover", "色": "color", color: "color", "音量": "vol", vol: "vol", "未通過": "unvisited", unvisited: "unvisited", "列": "cols", cols: "cols",
  "名前": "name", name: "name", "中心": "pivot", pivot: "pivot", origin: "pivot",
  "形式": "mode", mode: "mode", style: "mode", "行": "rows", rows: "rows" };
// 画面の動作。「;」で区切って並べられる。画面を出ずにその場で実行するもの（アニメ・変数・効果音・表示・隠す）と、
// 画面を抜けるもの（ラベル・戻る・画面・開始・タイトル・回想・設定）がある。抜けるものは1つまで
function parseScreenAction(src) {
  const a = src.trim().split(/\s+/), rest = a.slice(1).join(" ");
  if (/^(アニメ|anime|animation)$/i.test(a[0])) return { type: "anime", name: rest, inline: true };
  if (/^(変数|代入|set)$/i.test(a[0])) { const c = parseCommand("変数 " + rest, 0); const err = prepareCmd(c); return err ? { error: `変数: ${err}` } : { type: "set", cmd: c, inline: true }; }
  if (/^(効果音|se)$/i.test(a[0])) return { type: "se", name: rest, inline: true };
  if (/^(表示|show)$/i.test(a[0])) return { type: "show", part: rest, inline: true };
  if (/^(隠す|hide)$/i.test(a[0])) return { type: "hide", part: rest, inline: true };
  if (/^(開始|start)$/i.test(a[0])) return { type: "start" };
  if (/^(戻る|back|close)$/i.test(a[0])) return { type: "back" };
  if (/^(タイトル|title)$/i.test(a[0])) return { type: "title" };
  if (/^(画面|screen)$/i.test(a[0])) return { type: "screen", name: rest };
  if (/^(回想|recall)$/i.test(a[0])) return { type: "recall", label: rest };
  if (/^(設定|settings|config)$/i.test(a[0])) return { type: "settings" };
  return { type: "jump", label: src.trim() };
}
// 「- ボタン: はじめる 横=50 縦=60 → 開始 もし 条件」を読む
function parseScreenItem(kindRaw, rest, line) {
  const kind = SCREEN_KIND[kindRaw] || SCREEN_KIND[kindRaw.toLowerCase()];
  if (!kind) return { error: `画面の部品「${kindRaw}」はありません（背景・画像・文字・ボタン・領域・BGM・フローチャート・スライダー・ギャラリー・いつ）`, line };
  const it = { kind, line, opts: {}, text: "", action: null, inline: [], cond: null, condSrc: null };
  let body = rest, act = null;
  const am = rest.match(/^(.*?)\s*(?:→|->|=>|⇒)\s*(.*)$/);
  if (am) { body = am[1]; act = am[2].trim(); }
  if (kind === "when") { it.condSrc = body.trim(); body = ""; } // いつ：→ の前が条件
  if (act) {
    const cm = kind === "when" ? null : act.match(/^(?:(.*?)\s+)?(?:もし|if)\s+(.+)$/i);
    if (cm) { act = (cm[1] || "").trim(); it.condSrc = cm[2]; }
    for (const part of act.split(/[;；]/).map(x => x.trim()).filter(Boolean)) {
      const a = parseScreenAction(part);
      if (a.error) { it.error = a.error; continue; }
      if (a.inline) it.inline.push(a);
      else if (it.action) it.error = "画面を抜ける動作（ラベル・戻る・画面・開始・タイトル・回想・設定）は1つだけにしてください";
      else it.action = a;
    }
  } else if (kind !== "when") {
    // 動作のない部品にも「もし」を付けられる
    const cm = body.match(/^(.*?)\s+(?:もし|if)\s+(.+)$/i);
    if (cm) { body = cm[1]; it.condSrc = cm[2]; }
  }
  const words = [];
  for (const t of body.trim().split(/[\s\u3000]+/).filter(Boolean)) {
    const m = t.match(/^([^=＝]+)[=＝](.*)$/);
    if (m) { const k = SCREEN_KEY[m[1]] || KEY[m[1].toLowerCase()] || KEY[m[1]] || m[1]; it.opts[k] = m[2]; }
    else words.push(t);
  }
  it.text = words.join(" ");
  if (it.condSrc) { try { it.cond = parseExpr(it.condSrc); } catch (e) { it.error = `条件: ${e.message}`; } }
  const acts = !!it.action || it.inline.length > 0;
  if ((kind === "button" || kind === "area") && !acts && !it.error) it.error = "→ の後に動作（ラベル名・戻る・画面 名前・開始・タイトル・回想・設定、またはアニメ・変数・効果音・表示・隠す）を書いてください";
  if (kind === "when" && (!acts || !it.condSrc) && !it.error) it.error = "「- いつ: 条件 → 動作」の形で書いてください";
  // 画像は「名前=」か画像の名前で、アニメ・表示・隠す から呼べる。中心=x,y（部品の中の %）か 左上・中央・右下 など
  if (kind === "image") it.part = it.opts.name || it.text;
  if (it.opts.pivot) {
    const P = { "左上": "0% 0%", "上": "50% 0%", "右上": "100% 0%", "左": "0% 50%", "中央": "50% 50%", "中": "50% 50%", "右": "100% 50%", "左下": "0% 100%", "下": "50% 100%", "右下": "100% 100%" };
    const m = String(it.opts.pivot).match(/^(-?[\d.]+)\s*[,，、]\s*(-?[\d.]+)$/);
    it.pivot = P[it.opts.pivot] || (m ? `${m[1]}% ${m[2]}%` : null);
    if (!it.pivot) it.error = "中心は「中心=50,90」（部品の中の %）か、左上・下・中央 などで書いてください";
  }
  if (kind === "slider") {
    it.setting = SETTING_KEYS[it.text] || SETTING_KEYS[it.text.toLowerCase()];
    if (!it.setting) it.error = "スライダーには BGM・効果音・文字の速さ・オートの速さ のどれかを書いてください";
  }
  return it;
}
// # UI の項目
const UIKEY = { "メッセージ枠": "msg", message: "msg", "名前欄": "name", name: "name", "選択肢": "choice", choice: "choice",
  "選択肢（選択中）": "choiceOn", "選択肢(選択中)": "choiceOn", "choice-hover": "choiceOn", "クリック待ち": "wait", wait: "wait",
  "文字色": "color", color: "color", "書字方向": "dir", direction: "dir", "クリック待ち位置": "waitPos", "wait-position": "waitPos", "文字サイズ": "size", size: "size", "フォント": "font", font: "font",
  "ルビの間隔": "rubyGap", "ルビ間隔": "rubyGap", "ruby-gap": "rubyGap", "ルビの大きさ": "rubySize", "ルビサイズ": "rubySize", "ruby-size": "rubySize" };
const UI_IMAGE_KEYS = ["msg", "name", "choice", "choiceOn", "wait"];
// エンジン側の文言。キーは日本語の既定の文言そのもの。config.md の # 文言 で差し替えられる
const UI_TEXT_KEYS = ["名前を入力してください", "決定", "元に戻す", "「{name}」でよろしいですか？", "はい", "いいえ", "はじめる", "最初から", "おわり", "読み込み中…", "メニュー", "タイトルに戻る", "閉じる", "コピー",
  "オフライン用に全部ダウンロード（{size}）", "ダウンロード済み", "ダウンロード中… {done} / {total}", "通信が切れても最後まで遊べます。",
  "ダウンロードできませんでした。通信を確認して、もう一度押してください。",
  "不具合報告用の記録", "下の内容をコピーして作者に送ってください。選んだ選択肢と、直前の動作の記録、ブラウザの種類が入っています。",
  "コピーしました。作者に送ってください。", "選択した内容を手でコピーしてください。", "まだ記録がありません。ゲームを始めてから開いてください。",
  "ゲーム画面。クリックかEnterで進みます", "履歴", "オート", "スキップ", "隠す", "履歴を閉じる", "？？？",
  "設定", "BGM", "効果音", "文字の速さ", "オートの速さ", "遅い", "速い", "文字はこの速さで表示されます。",
  "ボイス", "もう一度", "地の文", "前へ", "次へ", "回想を終える"];
function tr(cfg, key, args) {
  let s = (cfg && cfg.texts && cfg.texts[key]) || key;
  if (args) s = s.replace(/\{(\w+)\}/g, (m, k) => k in args ? args[k] : m);
  return s;
}
const CHARKEY = { "色": "color", color: "color", "位置": "pos", pos: "pos", "既定": "default", default: "default",
  "表示名": "display", display: "display", "体": "body", body: "body", "顔の位置": "facepos", "face-pos": "facepos", facepos: "facepos",
  // 表情差分ツール（Hagoromo Diff）の重ね方：下地（体）→ 表情 → 前髪 → 復元
  "下地": "body", under: "body", "前髪": "front", "front-hair": "front", front_hair: "front", fronthair: "front", "復元": "restore", restore: "restore" };
// BGM のループ位置と、時刻（秒・分:秒）
const RE_LOOP = /\s*(?:ループ|loop)\s*[=＝]\s*([\d.:：]+)(?:\s*[-~〜～]\s*([\d.:：]+))?/i;
function parseTime(t) {
  const p = String(t).replace(/：/g, ":").split(":");
  if (p.length > 2 || p.some(x => !/^\d+(\.\d+)?$/.test(x))) return null;
  return p.length === 2 ? +p[0] * 60 + +p[1] : +p[0];
}
// 「横=412 縦=180」「412, 180」を {x, y} に読む（読めなければ null）
function parseXY(v) {
  const kx = v.match(/(?:横|x)\s*[=＝]\s*(-?\d+(?:\.\d+)?)/i), ky = v.match(/(?:縦|y)\s*[=＝]\s*(-?\d+(?:\.\d+)?)/i);
  if (kx && ky) return { x: +kx[1], y: +ky[1] };
  const m = v.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,，、\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
  return m ? { x: +m[1], y: +m[2] } : null;
}
const SETKEY = { "文字速度": "speed", speed: "speed", "タイトル": "title", title: "title", "先読み": "depth", prefetch: "depth", depth: "depth",
  "オフライン保存": "offline", offline: "offline", "言語": "lang", lang: "lang", "不具合報告": "report", report: "report", "コード圧縮": "minify", minify: "minify", "遊びやすさ機能": "comfort", comfort: "comfort", "設定画面": "settingsScreen", "settings-screen": "settingsScreen",
  "動画をオフラインに含める": "videoOffline", "video-offline": "videoOffline", "公開先": "host", host: "host",
  "回想の未開放の選択肢": "recallLocked", "未開放の選択肢": "recallLocked", "recall-locked": "recallLocked" };
// あり/なし、on/off などを真偽値として読む。読めなければ def
function parseBool(v, def) {
  if (/^(あり|有り|する|on|true|yes|はい)$/i.test(v)) return true;
  if (/^(なし|無し|しない|off|false|no|いいえ)$/i.test(v)) return false;
  return def;
}

const looksFile = s => /\.[a-z0-9]{2,4}$/i.test(s || "");
const isNum = s => s != null && /^[\d.]+\s*(ms|s|秒)?$/.test(String(s));
function parseMs(v, def) {
  if (v == null || v === "") return def;
  const m = String(v).match(/^([\d.]+)\s*(ms|ミリ秒|s|秒)?$/);
  if (!m) return def;
  const n = parseFloat(m[1]);
  return (m[2] === "s" || m[2] === "秒") ? n * 1000 : n;
}
const num = (v, def) => { const n = parseFloat(v); return isNaN(n) ? def : n; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------- parsing ----------
/*#if comments*/
// @コメント 名前「本文」 色=… 待ち=… を分ける。「」がなければ全体が本文（名前なし）
function parseComment(c) {
  const raw = c.raw || "", m = raw.match(/^(.*?)[「『]([\s\S]*)[」』]([^」』]*)$/);
  const opt = s => { const o = {}; for (const t of s.trim().split(/[\s　]+/).filter(Boolean)) { const x = t.match(/^([^=＝]+)[=＝](.*)$/); if (x) o[(KEY[x[1].toLowerCase()] || x[1])] = x[2]; } return o; };
  if (m) return { name: m[1].trim(), text: m[2], opts: opt(m[3]) };
  const toks = raw.split(/[\s　]+/).filter(t => t && !/^(色|color|待ち|待つ|wait)[=＝]/i.test(t));
  return { name: "", text: toks.join(" "), opts: opt(raw.split(/[\s　]+/).filter(t => /^(色|color|待ち|待つ|wait)[=＝]/i.test(t)).join(" ")) };
}
/*#end*/
function parseCommand(str, line) {
  const toks = str.trim().split(/[\s　]+/).filter(Boolean);
  const head = toks.shift() || "";
  const name = CMD[head.toLowerCase()] || null;
  const args = [], opts = {};
  for (const t of toks) {
    const m = t.match(/^([^=＝]+)[=＝](.*)$/);
    if (m) opts[KEY[m[1].toLowerCase()] || m[1]] = m[2]; else args.push(t);
  }
  return { type: "cmd", name, head, args, opts, line, raw: str.trim().slice(head.length).trim() };
}

/*#if flags*/
// ---------- 式（フラグ・変数）。eval は使わず、小さなパーサーで解釈する ----------
const EXPR_KW = { true: true, false: false, "真": true, "偽": false };
const toHalf = s => s.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, " ");
const RE_VARNAME = /^[^\s\-+*\/%()<>!=&|"「」{}\[\]]+$/;
function tokenizeExpr(src) {
  const s = toHalf(src), out = [];
  let i = 0, m;
  while (i < s.length) {
    const c = s[i], rest = s.slice(i);
    if (/\s/.test(c)) { i++; continue; }
    if ((m = rest.match(/^\d+(\.\d+)?/))) { out.push({ t: "num", v: parseFloat(m[0]) }); i += m[0].length; continue; }
    if (c === '"' || c === "「") {
      const j = s.indexOf(c === '"' ? '"' : "」", i + 1);
      if (j < 0) throw new Error("文字列が閉じていません");
      out.push({ t: "str", v: s.slice(i + 1, j) }); i = j + 1; continue;
    }
    if ((m = rest.match(/^(>=|<=|==|!=|&&|\|\||[-+*\/%()<>!])/))) { out.push({ t: "op", v: m[0] }); i += m[0].length; continue; }
    if (c === "=") throw new Error("比べるときは == と書いてください");
    if ((m = rest.match(/^[^\s\-+*\/%()<>!=&|"「」]+/))) {
      const w = m[0], lw = w.toLowerCase(); i += w.length;
      if (lw === "and" || w === "かつ") out.push({ t: "op", v: "&&" });
      else if (lw === "or" || w === "または") out.push({ t: "op", v: "||" });
      else if (lw === "not") out.push({ t: "op", v: "!" });
      else if (lw in EXPR_KW) out.push({ t: "lit", v: EXPR_KW[lw] });
      else if (w in EXPR_KW) out.push({ t: "lit", v: EXPR_KW[w] });
      else out.push({ t: "var", v: w });
      continue;
    }
    throw new Error(`「${c}」は式に使えません`);
  }
  return out;
}
const BIN = { "||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, "<=": 4, ">": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };
function parseExpr(src) {
  if (!String(src).trim()) throw new Error("式がありません");
  const toks = tokenizeExpr(src);
  let p = 0;
  const primary = () => {
    const t = toks[p++];
    if (!t) throw new Error("式が途中で終わっています");
    if (t.t === "num" || t.t === "str" || t.t === "lit") return { k: "lit", v: t.v };
    if (t.t === "var") return { k: "var", n: t.v };
    if (t.v === "(") { const e = expr(0); if (!toks[p] || toks[p++].v !== ")") throw new Error("「)」が足りません"); return e; }
    if (t.v === "!" || t.v === "-") return { k: "un", op: t.v, a: primary() };
    throw new Error(`「${t.v}」の位置がおかしいです`);
  };
  const expr = minP => {
    let left = primary();
    for (;;) {
      const t = toks[p];
      if (!t || t.t !== "op" || !(t.v in BIN) || BIN[t.v] <= minP) break;
      p++;
      left = { k: "bin", op: t.v, a: left, b: expr(BIN[t.v]) };
    }
    return left;
  };
  const e = expr(0);
  if (p < toks.length) throw new Error(`「${toks[p].v}」の位置がおかしいです`);
  return e;
}
const hasVar = (vars, n) => Object.prototype.hasOwnProperty.call(vars, n);
function evalExpr(e, vars) {
  switch (e.k) {
    case "lit": return e.v;
    case "var": return hasVar(vars, e.n) ? vars[e.n] : 0;
    case "un": { const a = evalExpr(e.a, vars); return e.op === "!" ? !a : -a; }
    case "bin": {
      if (e.op === "&&") return evalExpr(e.a, vars) && evalExpr(e.b, vars);
      if (e.op === "||") return evalExpr(e.a, vars) || evalExpr(e.b, vars);
      const a = evalExpr(e.a, vars), b = evalExpr(e.b, vars);
      switch (e.op) {
        case "==": return a == b; case "!=": return a != b;
        case "<": return a < b; case "<=": return a <= b; case ">": return a > b; case ">=": return a >= b;
        case "+": return a + b; case "-": return a - b; case "*": return a * b;
        case "/": return b ? a / b : 0; case "%": return b ? a % b : 0;
      }
    }
  }
  return 0;
}
function exprVars(e, out = new Set()) {
  if (!e) return out;
  if (e.k === "var") out.add(e.n);
  if (e.a) exprVars(e.a, out);
  if (e.b) exprVars(e.b, out);
  return out;
}
const RE_INTERP = /\{([^{}\s]+)\}/g;
const fmtVal = v => typeof v === "number" ? String(Math.round(v * 1000) / 1000) : v === true ? "true" : v === false ? "false" : String(v);
const interp = (s, vars) => s.replace(RE_INTERP, (m, k) => { k = toHalf(k); return hasVar(vars, k) ? fmtVal(vars[k]) : m; });

// @set / @if などの中身を解釈しておく。エラーなら c.bad に理由を入れる
function prepareCmd(c) {
  try {
    if (c.name === "set") {
      const m = toHalf(c.raw).match(/^(.+?)\s*(\+=|-=|\*=|\/=|=)\s*(.+)$/);
      if (!m) throw new Error("「@変数 名前 = 値」の形で書いてください");
      c.var = m[1].trim(); c.op = m[2]; c.expr = parseExpr(m[3]);
      if (!RE_VARNAME.test(c.var) || /^\d/.test(c.var)) throw new Error(`「${c.var}」は変数名に使えません`);
    } else if (c.name === "if" || c.name === "elseif") {
      const m = c.raw.match(/^(.*?)\s*(?:→|->|=>|⇒)\s*(\S+)\s*$/);
      if (m && c.name === "if") { c.target = m[2]; c.expr = parseExpr(m[1]); }
      else { c.target = null; c.expr = parseExpr(c.raw); }
    }
  } catch (e) { c.bad = e.message; return e.message; }
  return null;
}

/*#else*/
// 変数・条件分岐を使わないゲームでは、式の仕組みを入れずに同名の何もしない関数を置く
const hasVar = (vars, n) => Object.prototype.hasOwnProperty.call(vars, n);
const evalExpr = () => 0, parseExpr = () => null, interp = s => s, fmtVal = v => String(v);
function prepareCmd() { return null; }
/*#end*/
// ルビ：「｜漢字《かんじ》」または「漢字《かんじ》」（漢字が続く部分に振る）
const RE_RUBY = /(?:[｜|]([^｜|《》]+)|([\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3005\u3006\u30f6]+))《([^《》]+)》/g;
function splitRuby(t, segs) {
  let last = 0, m;
  RE_RUBY.lastIndex = 0;
  while ((m = RE_RUBY.exec(t))) {
    if (m.index > last) segs.push({ t: "s", s: t.slice(last, m.index) });
    segs.push({ t: "r", base: m[1] || m[2], ruby: m[3] });
    last = RE_RUBY.lastIndex;
  }
  if (last < t.length) segs.push({ t: "s", s: t.slice(last) });
}
function parseInline(text, line) {
  const segs = []; let last = 0, m;
  const re = /\[([^\[\]]+)\]/g;
  while ((m = re.exec(text))) {
    const c = parseCommand(m[1], line);
    if (!c.name) continue;
    if (m.index > last) splitRuby(text.slice(last, m.index), segs);
    segs.push({ t: "c", c }); last = re.lastIndex;
  }
  if (last < text.length) splitRuby(text.slice(last), segs);
  return segs;
}

const RE_LABEL = /^#{1,6}\s+(.+)$/;
const RE_CHOICE = /^[-*+]\s+(.+)$/;
const RE_DIALOG = /^([^\s「『（(@＠#\-\[][^「『（(]{0,23}?)\s*(?:[（(]([^）)]{1,16})[）)])?\s*([「『].*)$/;

// 選択肢：「- 文言 → ラベル」「- [文言](#ラベル)」。末尾に「もし 条件」「if 条件」を付けると条件を満たすときだけ表示
function parseChoiceItem(s) {
  let m = s.match(/^\[(.+?)\]\(#?(.+?)\)(?:\s+(?:if|もし)\s+(.+))?$/i);
  if (m) return { text: m[1].trim(), target: m[2].trim(), condSrc: m[3] || null };
  m = s.match(/^(.+?)\s*(?:→|->|=>|⇒)\s*(.*)$/);
  if (m) {
    const c = m[2].match(/^(?:(.*?)\s+)?(?:if|もし)\s+(.+)$/i);
    return c ? { text: m[1].trim(), target: (c[1] || "").trim() || null, condSrc: c[2] } : { text: m[1].trim(), target: m[2].trim() || null, condSrc: null };
  }
  return { text: s.trim(), target: null, condSrc: null };
}

function parseScript(src) {
  const nodes = [], labels = {}, labelLines = {}, problems = [];
  let inComment = false, choiceOpen = false;
  src.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1, s = raw.trim();
    if (inComment) { if (s.includes("-->")) inComment = false; return; }
    if (s.startsWith("<!--")) { if (!s.includes("-->")) inComment = true; return; }
    if (!s || s.startsWith("//")) return;
    let m;
    if ((m = s.match(RE_LABEL))) {
      // 見出しはラベル
      const name = m[1].trim();
      if (name in labels) problems.push({ file: "scenario", line, level: "error", msg: `ラベル「${name}」が重複しています` });
      labels[name] = nodes.length; labelLines[name] = line; choiceOpen = false; return;
    }
    if ((m = s.match(RE_CHOICE))) {
      const it = parseChoiceItem(m[1]); it.line = line;
      if (it.condSrc) { try { it.cond = parseExpr(it.condSrc); } catch (e) { problems.push({ file: "scenario", line, level: "error", msg: `選択肢の条件: ${e.message}` }); } }
      const last = nodes[nodes.length - 1];
      if (choiceOpen && last && last.type === "choice") { it.oi = last.options.length; last.options.push(it); last.endLine = line; }
      else { it.oi = 0; nodes.push({ type: "choice", options: [it], line, endLine: line }); choiceOpen = true; }
      return;
    }
    choiceOpen = false;
    if (s[0] === "@" || s[0] === "＠") {
      const c = parseCommand(s.slice(1), line);
      if (!c.name) problems.push({ file: "scenario", line, level: "error", msg: `「@${c.head}」という命令はありません` });
      else {
        const err = prepareCmd(c);
        if (err) problems.push({ file: "scenario", line, level: "error", msg: `@${c.head}: ${err}` });
        nodes.push(c);
      }
      return;
    }
    // 台詞の中の [v ID] は、その行のボイス
    const withVoice = n => { const v = n.segs.find(x => x.t === "c" && x.c.name === "voice"); if (v && v.c.args[0]) n.voice = v.c.args[0]; return n; };
    if ((m = s.match(RE_DIALOG))) {
      nodes.push(withVoice({ type: "text", speaker: m[1].trim(), face: m[2] ? m[2].trim() : null, segs: parseInline(m[3], line), line }));
      return;
    }
    nodes.push(withVoice({ type: "text", speaker: null, face: null, segs: parseInline(s, line), line }));
  });
  /*#if flags*/
  // @もし〜@ここまで の対応を付ける。各分岐に「条件が外れたときの次の分岐(next)」と「ブロックの終わり(end)」を持たせる
  const stack = [];
  nodes.forEach((n, i) => {
    if (n.type !== "cmd") return;
    const bad = msg => { problems.push({ file: "scenario", line: n.line, level: "error", msg }); n.bad = msg; };
    if (n.name === "if" && !n.target) stack.push({ branches: [i], hasElse: false });
    else if (n.name === "elseif" || n.name === "else") {
      const top = stack[stack.length - 1];
      if (!top) return bad(`@${n.head} に対応する @もし（@if）がありません`);
      if (top.hasElse) bad(`@でなければ（@else）の後に @${n.head} は書けません`);
      if (n.name === "else") top.hasElse = true;
      top.branches.push(i);
    } else if (n.name === "endif") {
      const top = stack.pop();
      if (!top) return bad("@ここまで（@endif）に対応する @もし（@if）がありません");
      top.branches.forEach((b, k) => { nodes[b].next = k + 1 < top.branches.length ? top.branches[k + 1] : i; nodes[b].end = i + 1; });
    }
  });
  stack.forEach(t => {
    const n = nodes[t.branches[0]];
    problems.push({ file: "scenario", line: n.line, level: "error", msg: "@もし（@if）に対応する @ここまで（@endif）がありません" });
    t.branches.forEach(b => { nodes[b].next = nodes.length; nodes[b].end = nodes.length; });
  });
  /*#end*/
  return { nodes, labels, labelLines, problems };
}

function parseConfig(src) {
  const cfg = { chars: {}, bg: {}, bgm: {}, bgmLoop: {}, videos: {}, animes: {}, recalls: [], recallMap: {}, scenarioOrder: [], scenarioSection: null, proof: {}, proofLines: {}, proofSection: null, se: {}, scenes: {}, images: {}, screens: {}, cg: {}, cgGroups: [],
    voice: { folder: "voice/{キャラ}/", ext: "m4a", stop: true, duck: 0, offline: true }, settings: { speed: 35, title: "", host: "", depth: 1, offline: true, videoOffline: true, report: true, minify: false, comfort: true, settingsScreen: true, lang: "ja", recallLocked: "lock" }, ui: {}, texts: {}, problems: [] };
  let sec = null, cur = null, sub = null, grp = null, inComment = false;
  src.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1, s = raw.trim();
    if (inComment) { if (s.includes("-->")) inComment = false; return; }
    if (s.startsWith("<!--")) { if (!s.includes("-->")) inComment = true; return; }
    if (!s || s.startsWith("//")) return;
    let m;
    if ((m = s.match(/^#\s+(.+)$/))) {
      sec = SECTION[m[1].trim().toLowerCase()] || null; cur = null; sub = null; grp = null;
      if (sec === "scenarios" && cfg.scenarioSection == null) cfg.scenarioSection = line;
      if (sec === "proof" && cfg.proofSection == null) cfg.proofSection = line;
      if (!sec) cfg.problems.push({ file: "config", line, level: "warn", msg: `見出し「${m[1].trim()}」は使われません（キャラクター・背景・BGM・効果音・場面・設定のどれかにしてください）` });
      return;
    }
    if ((m = s.match(/^##\s+(.+)$/))) {
      cur = m[1].trim(); sub = null;
      if (sec === "chars") cfg.chars[cur] = { color: null, pos: null, def: null, faces: {}, order: [], line, bodies: {}, costumes: [], bodyPos: {}, facePos: null, bodyLines: {}, faceXY: {}, faceLines: {}, front: null, restore: null };
      if (sec === "scenes") cfg.scenes[cur] = [];
      if (sec === "animes") {
        // 見出しに（くりかえし）を付けると、ずっと繰り返す
        const lm = cur.match(/^(.*?)\s*[（(](くりかえし|繰り返し|ループ|loop)[）)]$/i);
        if (lm) cur = lm[1].trim();
        cfg.animes[cur] = { steps: [], loop: !!lm, line };
      }
      if (sec === "screens") cfg.screens[cur] = { items: [], groups: [], line };
      grp = null;
      if (sec === "cg") cfg.cgGroups.push({ name: cur, variants: [], line });
      return;
    }
    if ((m = s.match(/^###\s+(.+)$/))) {
      // 画面の中の「### 並べる 縦=50 間隔=12」：次の ### か ## までの部品を、出ているものだけ詰めて並べる
      if (sec === "screens" && cur) {
        grp = null;
        const gm = m[1].trim().match(/^(並べる|並び|stack)(?:\s+(.*))?$/i);
        if (gm) {
          const g = { line, opts: {} };
          for (const t of (gm[2] || "").split(/[\s\u3000]+/).filter(Boolean)) {
            const kv = t.match(/^([^=＝]+)[=＝](.*)$/), k = kv && ({ "横": "x", x: "x", "縦": "y", y: "y", "間隔": "gap", gap: "gap", "向き": "dir", dir: "dir", direction: "dir", "揃え": "align", align: "align" })[kv[1].toLowerCase()];
            if (k === "align" && !/^(上|左|先頭|start|top|left|中央|中|center|middle|下|右|末尾|後ろ|end|bottom|right)$/i.test(kv[2])) cfg.problems.push({ file: "config", line, level: "warn", msg: `### 並べる の 揃え は「上」「中央」「下」のどれかにしてください（横向きなら「左」「中央」「右」）` });
            else if (k) g.opts[k] = kv[2]; else cfg.problems.push({ file: "config", line, level: "warn", msg: `### 並べる の「${t}」は使えません（横= 縦= 間隔= 向き= 揃え=）` });
          }
          const sc = cfg.screens[cur]; (sc.groups = sc.groups || []).push(g); grp = sc.groups.length - 1;
        } else cfg.problems.push({ file: "config", line, level: "warn", msg: `画面の中の見出し「### ${m[1].trim()}」は使えません（### 並べる だけ）` });
        return;
      }
      sub = /表情|faces?/i.test(m[1]) ? "faces" : /服装|衣装|costumes?|体|body/i.test(m[1]) ? "costumes" : m[1].trim(); return;
    }
    if (!(m = s.match(/^[-*+]\s+(.+)$/))) return;
    const item = m[1].trim();
    // # シナリオ：つなげる順にファイル名を並べる（- 01_プロローグ.md）
    if (sec === "scenarios") { cfg.scenarioOrder.push({ name: item.replace(/\\/g, "/").split("/").pop().trim(), line }); return; }
    // # 回想：「- 告白: 告白のラベル 画像=告白_通常 変数=好感度:3 もし 条件」
    if (sec === "recalls") {
      // 「- 告白」「- 告白 画像=…」のように : を省くと、名前と同じラベルから始める
      // 名前の区切りの : は、= より前にあるものだけ（変数=好感度:3 の : と取り違えない）
      let km = item.match(/^([^=＝:：]+?)\s*[:：]\s*(.*)$/);
      if (!km) { const w = item.match(/^(\S+)\s*(.*)$/); km = [item, w[1], w[2]]; }
      let body = km[2].trim(), condSrc = null;
      const cm = body.match(/^(?:(.*?)\s+)?(?:もし|if)\s+(.+)$/i);
      if (cm) { body = cm[1] || ""; condSrc = cm[2]; }
      const r = { name: km[1].trim(), label: "", image: null, vars: {}, condSrc, cond: null, line }, words = [];
      for (const t of body.split(/[\s\u3000]+/).filter(Boolean)) {
        const m = t.match(/^([^=＝]+)[=＝](.*)$/);
        if (m && /^(画像|image)$/i.test(m[1])) r.image = m[2];
        else if (m && /^(変数|vars?)$/i.test(m[1])) {
          // 変数=好感度:3,共通.クリア:true（回想のときだけ、この値で始める）
          const half = x => x.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)); // 変数の仕組みを外したゲームでも読めるように、ここで全角を半角にする
          for (const kv of m[2].split(/[,，、]/).filter(Boolean)) {
            const p = kv.match(/^([^:：]+)[:：](.*)$/);
            if (!p) { cfg.problems.push({ file: "config", line, level: "warn", msg: `回想「${r.name}」: 変数は「変数=好感度:3,クリア:true」の形で書いてください` }); continue; }
            const v = half(p[2].trim());
            r.vars[half(p[1].trim())] = /^-?\d+(\.\d+)?$/.test(v) ? parseFloat(v) : /^(true|真)$/i.test(v) ? true : /^(false|偽)$/i.test(v) ? false : p[2].trim().replace(/^["「](.*)["」]$/, "$1");
          }
        } else words.push(t);
      }
      r.label = words.join(" ") || r.name; // ラベルを省いたら、名前と同じラベル
      if (condSrc) { try { r.cond = parseExpr(condSrc); } catch (e) { cfg.problems.push({ file: "config", line, level: "error", msg: `回想「${r.name}」の条件: ${e.message}` }); } }
      cfg.recalls.push(r); cfg.recallMap[r.name] = r;
      return;
    }
    // # アニメ：「- 部品: 回転=40 時間=300 同時」「- 待つ: 300」
    if (sec === "animes") {
      if (!cur) return;
      const km = item.match(/^(.+?)\s*[:：]\s*(.*)$/);
      if (!km) { cfg.problems.push({ file: "config", line, level: "warn", msg: "「- 部品: 変えるもの=値」の形で書いてください" }); return; }
      const target = km[1].trim(), st = { target, opts: {}, together: false, line };
      if (/^(待つ|wait)$/i.test(target)) { st.target = null; st.wait = parseMs(km[2].trim(), 0); }
      else for (const t of km[2].trim().split(/[\s\u3000]+/).filter(Boolean)) {
        const m = t.match(/^([^=＝]+)[=＝](.*)$/);
        if (m) st.opts[m[1]] = m[2];
        else if (/^(同時|together|with)$/i.test(t)) st.together = true;
        else cfg.problems.push({ file: "config", line, level: "warn", msg: `アニメ「${cur}」: 「${t}」は使えません（横= 縦= 拡大= 回転= 透明度= 時間= 動き= 同時）` });
      }
      cfg.animes[cur].steps.push(st);
      return;
    }
    if (sec === "scenes") {
      if (cur) cfg.scenes[cur].push({ text: item.replace(/^[@＠]/, ""), line });
      return;
    }
    if (sec === "screens") {
      if (!cur) return;
      const km = item.match(/^(.+?)\s*[:：]\s*(.*)$/);
      const it = km ? parseScreenItem(km[1].trim(), km[2], line) : { error: "「- 部品: 内容」の形で書いてください", line };
      if (it.error) cfg.problems.push({ file: "config", line, level: "error", msg: `画面「${cur}」: ${it.error}` });
      if (it.kind) {
        it.bi = cfg.screens[cur].items.length;
        if (grp != null && !["bg", "bgm", "when"].includes(it.kind)) it.group = grp; // ### 並べる の中の部品
        cfg.screens[cur].items.push(it);
      }
      return;
    }
    const kv = item.match(/^(.+?)\s*[:：]\s*(.*)$/);
    if (!kv) { cfg.problems.push({ file: "config", line, level: "warn", msg: "「- 名前: 値」の形で書いてください" }); return; }
    const k = kv[1].trim(), v = kv[2].trim();
    if (sec === "chars" && cur) {
      const c = cfg.chars[cur], pk = CHARKEY[k.toLowerCase()];
      if (sub === "costumes") {
        // - 制服: chara/akane_uniform.webp（横=… 縦=… で、この服装だけ顔の位置を変えられる）
        const path = v.split(/\s+/)[0], xy = parseXY(v.slice(path.length));
        if (!(k in c.bodies)) c.costumes.push(k);
        c.bodies[k] = path; c.bodyLines[k] = line; if (xy) c.bodyPos[k] = xy;
      }
      else if (sub !== "faces" && pk === "body") { if (!("" in c.bodies)) c.costumes.unshift(""); c.bodies[""] = v; c.bodyLines[""] = line; }
      else if (sub !== "faces" && pk === "facepos") {
        const xy = parseXY(v);
        if (xy) c.facePos = { ...xy, line }; else cfg.problems.push({ file: "config", line, level: "warn", msg: "顔の位置は「横=412 縦=180」の形で書いてください" });
      }
      else if (sub !== "faces" && (pk === "front" || pk === "restore")) c[pk] = { path: v, line }; // 表情の上に重ねる（前髪 → 復元の順）
      else if (sub !== "faces" && pk === "display") c.display = v;
      else if (sub !== "faces" && pk === "color") c.color = v;
      else if (sub !== "faces" && pk === "pos") c.pos = POS[v] || null;
      else if (sub !== "faces" && pk === "default") c.def = v;
      else {
        // 表情：後ろに 横=… 縦=… を書くと、この表情だけ置く位置を変えられる。「なし」は顔を重ねない（下地の顔のまま）
        const path = v.split(/\s+/)[0], xy = parseXY(v.slice(path.length));
        c.faces[k] = /^(なし|none)$/i.test(v) ? "" : xy ? path : v; c.faceLines[k] = line; if (xy) c.faceXY[k] = xy;
        if (!c.order.includes(k)) c.order.push(k);
      }
    } else if (sec === "bgm") {
      // - 日常: bgm/daily.m4a ループ=12.5-95.3（イントロのあと、この区間を繰り返す。秒か 分:秒）
      const lm = v.match(RE_LOOP);
      cfg.bgm[k] = lm ? v.replace(RE_LOOP, "").trim() : v;
      if (lm) {
        const a = parseTime(lm[1]), b = lm[2] != null ? parseTime(lm[2]) : null;
        if (a == null || (lm[2] != null && b == null) || (b != null && b <= a)) cfg.problems.push({ file: "config", line, level: "warn", msg: "ループは「ループ=12.5-95.3」（始まり-終わりの秒）の形で、終わりを始まりより後にしてください" });
        else cfg.bgmLoop[k] = { start: a, end: b, line };
      }
    } else if (sec === "videos") cfg.videos[k] = v;
    else if (sec === "proof") {
      const pk = PROOFKEY[k], b = parseBool(v, null);
      if (!pk) cfg.problems.push({ file: "config", line, level: "warn", msg: `# 表記 の「${k}」はありません（${Object.values(PROOF_NAMES).join("・")}）` });
      else if (b === null) cfg.problems.push({ file: "config", line, level: "warn", msg: `「${k}」は「あり」か「なし」で書いてください` });
      else { cfg.proof[pk] = b; cfg.proofLines[pk] = line; }
    }
    else if (sec === "bg" || sec === "se" || sec === "images") cfg[sec][k] = v;
    else if (sec === "voice") {
      const vk = VOICEKEY[k.toLowerCase()] || VOICEKEY[k];
      if (!vk) { cfg.problems.push({ file: "config", line, level: "warn", msg: `# ボイス の「${k}」は使えません（フォルダ・形式・次の行で止める・BGMを下げる・オフラインに含める）` }); return; }
      if (vk === "folder") cfg.voice.folder = v.replace(/\\/g, "/").replace(/([^/])$/, "$1/");
      else if (vk === "ext") cfg.voice.ext = v.replace(/^\./, "");
      else if (vk === "duck") { const b = parseBool(v, null); cfg.voice.duck = b === false ? 0 : b === true ? 0.5 : Math.max(0, Math.min(1, num(v, 0))); }
      else { const b = parseBool(v, null); if (b === null) cfg.problems.push({ file: "config", line, level: "warn", msg: `「${k}」は「あり」か「なし」で書いてください` }); else cfg.voice[vk] = b; }
    }
    else if (sec === "cg") {
      // ## の下は1枚の CG の差分としてまとめる。## の外の項目は1枚ずつの CG
      if (k in cfg.cg) cfg.problems.push({ file: "config", line, level: "warn", msg: `CG「${k}」が重複しています` });
      cfg.cg[k] = v;
      if (cur) cfg.cgGroups.find(g => g.name === cur).variants.push(k);
      else cfg.cgGroups.push({ name: k, variants: [k], line });
    }
    else if (sec === "texts") cfg.texts[k] = v;
    else if (sec === "ui") {
      const uk = UIKEY[k] || UIKEY[k.toLowerCase()];
      if (!uk) { cfg.problems.push({ file: "config", line, level: "warn", msg: `# UI の「${k}」は使えません（${Object.keys(UIKEY).filter(x => /[^\x00-\x7f]/.test(x)).join("・")}）` }); return; }
      if (UI_IMAGE_KEYS.includes(uk)) {
        // 「ファイル 伸ばさない幅」。幅は1つ（上下左右同じ）か4つ（上 右 下 左）
        const parts = v.split(/\s+/), path = parts.shift(), nums = parts.map(Number).filter(n => !isNaN(n));
        cfg.ui[uk] = { path, slice: nums.length === 4 ? nums : [nums[0] || 0, nums[0] || 0, nums[0] || 0, nums[0] || 0], line };
      } else if (uk === "font") cfg.ui.font = { path: v, line };
      else if (uk === "size") cfg.ui.size = Math.max(0.3, Math.min(3, num(v, 1)));
      else if (uk === "rubyGap" || uk === "rubySize") {
        // ルビの間隔は本文の文字の大きさに対する割合（-0.5〜1。マイナスで近づける）。ルビの大きさも本文に対する割合（0.2〜1）
        const n = Number(v);
        if (v === "" || isNaN(n)) cfg.problems.push({ file: "config", line, level: "warn", msg: `「${k}」は数で書いてください（${uk === "rubyGap" ? "例：0.1 で文字の大きさの1割だけ離す。マイナスで近づける" : "例：0.5 で本文の半分の大きさ"}）` });
        else cfg.ui[uk] = uk === "rubyGap" ? Math.max(-0.5, Math.min(1, n)) : Math.max(0.2, Math.min(1, n));
      }
      else if (uk === "dir") cfg.ui.dir = /^(縦|縦書き|vertical|v)$/i.test(v) ? "v" : "h";
      else if (uk === "waitPos") cfg.ui.waitPos = /^(文末|inline|end)$/i.test(v) ? "inline" : "corner";
      else cfg.ui[uk] = v;
    }
    else if (sec === "settings") {
      const sk = SETKEY[k.toLowerCase()];
      if (sk === "speed") cfg.settings.speed = Math.max(0, num(v, 35));
      else if (sk === "title") cfg.settings.title = v;
      else if (sk === "lang") cfg.settings.lang = v || "ja";
      else if (sk === "host") {
        // 公開先：書き出しで、その場所のファイル数・大きさの上限を確かめる
        const h = /^(itch|itch\.io|イッチ)$/i.test(v) ? "itch" : /^(cloudflare|cloudflare\s*pages|クラウドフレア)$/i.test(v) ? "cloudflare" : /^(なし|指定なし|none|その他|github|github\s*pages)$/i.test(v) ? "" : null;
        if (h === null) cfg.problems.push({ file: "config", line, level: "warn", msg: `公開先「${v}」はわかりません（itch・cloudflare のどちらか）` });
        else cfg.settings.host = h;
      }
      else if (sk === "recallLocked") {
        // 回想中、まだ通っていないラベルへ行く選択肢を「？？？」で押せなくする（初期値）か、隠すか
        const h = /^(隠す|hide|非表示)$/i.test(v) ? "hide" : /^(？？？|\?\?\?|押せない|lock|locked)$/i.test(v) ? "lock" : null;
        if (h === null) cfg.problems.push({ file: "config", line, level: "warn", msg: `「${k}」は「？？？」か「隠す」で書いてください` });
        else cfg.settings.recallLocked = h;
      }
      else if (sk === "depth") cfg.settings.depth = Math.max(0, Math.min(5, Math.round(num(v, 1))));
      else if (sk === "offline" || sk === "videoOffline" || sk === "report" || sk === "minify" || sk === "comfort" || sk === "settingsScreen") {
        const b = parseBool(v, null);
        if (b === null) cfg.problems.push({ file: "config", line, level: "warn", msg: `「${k}」は「あり」か「なし」で書いてください` });
        else cfg.settings[sk] = b;
      }
    }
  });
  return cfg;
}


