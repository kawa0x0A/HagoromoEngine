
// ---------- 書く人の補助：入力補完・検索と置換・コメントの切り替え ----------
// 命令の一覧（補完の候補と、その説明）。名前は CMD に登録した日本語名
const CMD_HELP = [
  ["背景", "背景 名前（時間=ミリ秒。なし で黒い画面）"], ["キャラ", "キャラ 名前 服装 表情 位置"], ["退場", "退場 名前"], ["全退場", "立ち絵をすべて消す"],
  ["BGM", "BGM 名前／停止"], ["BGM停止", "BGM を止める"], ["効果音", "効果音 名前（ループ で止めるまで繰り返す）"], ["効果音停止", "効果音停止 名前 時間（ループ中の効果音を止める）"], ["待つ", "待つ ミリ秒"],
  ["揺れ", "画面を揺らす"], ["フラッシュ", "画面を光らせる"], ["暗転", "暗くする"], ["明転", "明るくする"],
  ["ジャンプ", "ジャンプ ラベル"], ["場面", "場面 名前（config.md の # 場面）"], ["終了", "ゲームを終える（終了 タイトル でタイトル画面へ）"],
  ["変数", "変数 名前 = 値"], ["もし", "もし 条件（@ここまで で閉じる）"], ["でなければもし", "でなければもし 条件"], ["でなければ", "条件に合わないとき"], ["ここまで", "もし の終わり"],
  ["レイヤー", "レイヤー 名前 画像 横= 縦= 拡大= 時間="], ["レイヤー消去", "レイヤー消去 名前"], ["画面", "画面 名前（# 画面）"],
  ["タイマー", "タイマー 10秒 → ラベル"], ["タイマー停止", "タイマーを止める"], ["回想終わり", "回想をここで終える"], ["ウィンドウ非表示", "テキストウィンドウを消す（戻す前にクリックを待つ）"], ["ウィンドウ表示", "テキストウィンドウを出し直す"], ["クリック待ち", "クリックされるまで待つ"], ["ボイス", "ボイス ID"], ["動画", "動画 名前（スキップ=なし で飛ばせなくする）"], ["コメント欄", "コメント欄 形式=チャット／流れる 位置=右 幅= 高さ= 大きさ=（非表示 で消す）"], ["コメント", "コメント 名前「本文」 色= 待ち=ミリ秒"], ["名前入力", "名前入力 変数 既定=名前 最大=8（確認=なし で確認を省く）"], ["アニメ", "アニメ 名前（# アニメ）"],
];
const NO_ARG = new Set(["全退場", "BGM停止", "揺れ", "フラッシュ", "暗転", "明転", "でなければ", "ここまで", "タイマー停止", "回想終わり", "ウィンドウ表示", "クリック待ち"]);
const INLINE_HELP = [["待つ", "[待つ 500] 途中で止める"], ["v", "[v 001] この台詞のボイス"], ["効果音", "[効果音 名前]"], ["揺れ", "[揺れ]"], ["フラッシュ", "[フラッシュ]"], ["改行", "[改行]"]];
// 名前の表（parse.js）から、日本語の名前を1つずつ取り出す（同じ意味の別名は最初の1つだけ）。ASCII だけの名前は、表示用の書き方にする
const SHOW_NAME = { bgm: "BGM", ui: "UI", cg: "CG", "bgmを下げる": "BGMを下げる" };
function jpNames(table, extraAscii = []) {
  const seen = new Set(), out = [];
  for (const [k, v] of Object.entries(table)) {
    const jp = /[^\x00-\x7f]/.test(k) || extraAscii.includes(k);
    if (!jp || seen.has(v)) continue;
    seen.add(v); out.push(SHOW_NAME[k] || k);
  }
  return out;
}
const CONFIG_SECTIONS = jpNames(SECTION, ["bgm", "ui", "cg"]).filter(x => x !== "ＣＧ");
const BOOL = ["あり", "なし"], POSV = ["左", "中央", "右"];
// 命令ごとの「項目=」。[名前, 説明, 値の候補]
const CMD_OPTS = {
  bg: [["時間", "切り替えの時間（ミリ秒）"]], hidewindow: [["時間", "消すときのフェード（ミリ秒）"]],
  chara: [["位置", "左・中央・右", POSV], ["時間", "初めて出すときのフェード"]],
  hide: [["時間", "消すときのフェード"]], clear: [["時間", "消すときのフェード"]],
  bgm: [["音量", "0〜1"], ["フェード", "ミリ秒"]], stopbgm: [["フェード", "ミリ秒"]], se: [["音量", "0〜1"]], stopse: [["時間", "フェードアウト（ミリ秒）"]],
  wait: [["時間", "ミリ秒"]], shake: [["強さ", "弱・中・強 か数値", ["弱", "中", "強"]], ["時間", "揺れている時間"]],
  flash: [["色", "#fff など"], ["時間", "ミリ秒"]], fadeout: [["時間", "ミリ秒"], ["色", "#000 など"]], fadein: [["時間", "ミリ秒"]],
  layer: [["横", "中心の位置（%）"], ["縦", "中心の位置（%）"], ["拡大", "倍率"], ["回転", "角度（度）"], ["透明度", "0〜1"],
    ["合成", "重ね方", ["通常", "乗算", "スクリーン", "加算", "オーバーレイ"]], ["重なり", "奥・手前", ["奥", "手前"]], ["親", "一緒に動くレイヤー", "layers"],
    ["時間", "変化にかける時間"], ["動き", "直線・加速・減速", ["直線", "加速", "減速"]], ["待つ", "なし で待たずに進む", ["なし"]]],
  video: [["スキップ", "なし で飛ばせない", ["なし", "あり"]], ["音量", "0〜1"]],
  nameinput: [["既定", "空欄のときの名前"], ["最大", "文字数の上限"], ["確認", "なし で確認を出さない", ["なし", "あり"]]],
};
// config.md の項目の値の候補（項目の正式名 → 候補）
const SET_VALUES = { offline: BOOL, videoOffline: BOOL, report: BOOL, minify: BOOL, comfort: BOOL, settingsScreen: BOOL,
  host: ["itch", "cloudflare", "なし"], recallLocked: ["？？？", "隠す"], lang: ["ja", "en"] };
const VOICE_VALUES = { stop: BOOL, offline: BOOL, duck: ["あり", "なし", "0.5"], ext: ["m4a", "ogg", "mp3"] };
const UI_VALUES = { dir: ["横", "縦"], waitPos: ["右下", "文末"], rubyGap: ["0.1", "0.05", "0", "-0.05"], rubySize: ["0.5", "0.4", "0.6"] };
// 画面の部品ごとの項目。[名前, 説明, 値の候補]（値の候補の "images" などは、登録した名前から作る）
const PART_OPTS = (() => {
  const xy = [["横", "位置（%）"], ["縦", "位置（%）"]], wh = [["幅", "%"], ["高さ", "%"]], img = [["画像", "画像の名前", "images"], ["選択中", "選んでいるときの画像", "images"]];
  const grid = [...xy, ["列", "1行に並べる数"], ["行", "ページ式・スライド式の行の数"], ["形式", "ページ・スライド（省くとスクロール）", ["ページ", "スライド"]], ...wh];
  return { bg: [], image: [...xy, wh[0], ["名前", "アニメ・表示・隠す で呼ぶ名前"], ["中心", "回転・拡大の中心", ["左上", "上", "右上", "左", "中央", "右", "左下", "下", "右下"]]],
    text: [...xy, wh[0], ["大きさ", "倍率"], ["色", "#fff など"]], button: [...xy, wh[0], ["大きさ", "倍率"], ...img], area: [...xy, ...wh, ...img],
    bgm: [["音量", "0〜1"]], flow: [["未通過", "隠す で通っていないラベルを出さない", ["隠す"]]], slider: [...xy, wh[0]], gallery: grid, recalls: grid, when: [] };
})();
const GROUP_OPTS = [["横", "先頭の部品の位置（%）"], ["縦", "先頭の部品の位置（%）"], ["間隔", "部品どうしの間（%）"], ["向き", "縦・横", ["縦", "横"]], ["揃え", "上・中央・下（横向きは 左・中央・右）", ["上", "中央", "下", "左", "右"]]];
const ANIME_OPTS = [["横", "ずらす量（%）"], ["縦", "ずらす量（%）"], ["拡大", "倍率"], ["回転", "角度（度）"], ["透明度", "0〜1"], ["時間", "ミリ秒"], ["動き", "直線・加速・減速", ["直線", "加速", "減速"]]];
const SCREEN_ACTIONS = [["開始", "最初から始める"], ["戻る", "前の画面に戻る"], ["タイトル", "タイトル画面に戻る"], ["設定", "設定画面を開く"], ["画面", "画面 名前"], ["回想", "回想 名前"],
  ["アニメ", "アニメ 名前（その場で）"], ["変数", "変数 式（その場で）"], ["効果音", "効果音 名前（その場で）"], ["表示", "表示 部品（その場で）"], ["隠す", "隠す 部品（その場で）"]];

const uniq = a => [...new Set(a.filter(Boolean))];
function scenarioNames() {
  const p = prog || { nodes: [], labels: {} }, c = cfg || { chars: {} };
  const speakers = uniq([...Object.keys(c.chars), ...p.nodes.filter(n => n.type === "text" && n.speaker).map(n => n.speaker)]);
  const vars = uniq(p.nodes.filter(n => n.type === "cmd" && ((n.name === "set" && n.var) || (n.name === "nameinput" && n.args[0]))).map(n => n.var || n.args[0]));
  const layers = uniq(p.nodes.filter(n => n.type === "cmd" && n.name === "layer").map(n => n.args[0]));
  return { speakers, vars, layers, labels: Object.keys(p.labels) };
}
// 読み込んだ素材のパス（config.md に書くときの候補）
function assetPaths() {
  return uniq([...new Set([...assets.values()].map(a => a.file))].map(f => {
    const r = (f.webkitRelativePath || f.name).replace(/\\/g, "/");
    return r.includes("/") ? r.split("/").slice(1).join("/") : r;
  })).sort();
}

// カーソルの前の文字から、補完の候補を作る。{ start, items: [{ label, insert, hint, back, again }] }
function completionsFor(which, before, above) {
  const N = scenarioNames(), c = cfg;
  const words = (list, typed, f = x => ({ label: x, insert: x })) => {
    const t = typed.toLowerCase();
    const a = list.filter(x => x.toLowerCase().startsWith(t)), b = list.filter(x => !x.toLowerCase().startsWith(t) && x.toLowerCase().includes(t));
    return [...a, ...b].map(f);
  };
  const at = (typed, items) => items.length ? { start: before.length - typed.length, items } : null;
  if (/^\s*(\/\/|<!--)/.test(before)) return null;
  let m;
  if (which === "config") return configCompletions(before, above || "", N, words, at);
  // 命令の名前
  if ((m = before.match(/^\s*[@＠]([^\s　]*)$/)))
    return at(m[1], words(CMD_HELP.map(x => x[0]), m[1], x => ({ label: x, insert: NO_ARG.has(x) ? x : x + " ", hint: CMD_HELP.find(h => h[0] === x)[1], again: !NO_ARG.has(x) })));
  // 矢印の先（選択肢・タイマー）はラベル
  if ((m = before.match(/(?:→|->|=>|⇒)\s*([^\s　]*)$/))) return at(m[1], words(N.labels, m[1]));
  // 命令の引数
  if ((m = before.match(/^\s*[@＠]([^\s　]+)[\s　]+(.*)$/))) {
    const name = CMD[m[1].toLowerCase()], toks = m[2].split(/[\s　]+/), typed = toks[toks.length - 1];
    const k = toks.slice(0, -1).filter(t => !/[=＝]/.test(t)).length; // 何番目の引数か（項目= は数えない）
    const opts = (CMD_OPTS[name] || []).map(o => o[2] === "layers" ? [o[0], o[1], N.layers] : o);
    if (typed.includes("=") || typed.includes("＝")) return kvValue(typed, opts, at);
    const cs = Object.keys(c.chars);
    const list = {
      bg: k === 0 && [...Object.keys(c.bg), ...Object.keys(c.cg)],
      chara: k === 0 ? cs : c.chars[toks[0]] ? [...c.chars[toks[0]].order, ...c.chars[toks[0]].costumes.filter(Boolean), "左", "中央", "右"] : ["左", "中央", "右"],
      hide: k === 0 && cs, bgm: k === 0 && [...Object.keys(c.bgm), "停止"], se: k === 0 ? Object.keys(c.se) : ["ループ"], stopse: k === 0 && Object.keys(c.se),
      jump: k === 0 && N.labels, video: k === 0 && Object.keys(c.videos), anime: k === 0 && Object.keys(c.animes), scene: k === 0 && Object.keys(c.scenes), screen: k === 0 && Object.keys(c.screens),
      layer: k === 0 ? N.layers : k === 1 && [...Object.keys(c.images), ...Object.keys(c.cg)], unlayer: k === 0 && N.layers,
      set: k === 0 && N.vars, nameinput: k === 0 && N.vars, if: N.vars, elseif: N.vars,
    }[name];
    const argItems = list ? words(uniq(list), typed, x => ({ label: x, insert: name === "chara" && k === 0 ? x + " " : x, again: name === "chara" && k === 0 })) : [];
    return at(typed, [...argItems, ...kvKeys(typed, opts, toks.slice(0, -1))]);
  }
  // 台詞の途中の命令・変数の埋め込み
  if ((m = before.match(/\[(?:効果音|se)[\s　]+([^\]\s　]*)$/i))) return at(m[1], words(Object.keys(c.se), m[1], x => ({ label: x, insert: x + "]" })));
  if ((m = before.match(/\[([^\]\s　]*)$/)))
    return at(m[1], words(INLINE_HELP.map(x => x[0]), m[1], x => ({ label: x, insert: ["揺れ", "フラッシュ", "改行"].includes(x) ? x + "]" : x + " ", hint: INLINE_HELP.find(h => h[0] === x)[1] })));
  if ((m = before.match(/\{([^{}\s]*)$/))) return at(m[1], words(N.vars, m[1], x => ({ label: x, insert: x + "}" })));
  // 行の先頭：話す人の名前。選ぶと「」まで入れる
  if ((m = before.match(/^\s*([^\s「『（(@＠#\-\[{][^「『（(\s]{0,23})[（(]([^）)]*)$/)) && c.chars[m[1]]) {
    const close = before.includes("（") ? "）" : ")";
    return at(m[2], words(c.chars[m[1]].order, m[2], x => ({ label: x, insert: x + close + "「」", back: 1 })));
  }
  if ((m = before.match(/^\s*([^\s「『（(@＠#\-\[{*+][^「『（(\s]{0,23})$/))) {
    const t = m[1];
    // 名前だけの候補のあとに、登録してある表情の候補も並べる（かっこを打たずに表情まで選べる）
    const items = [];
    for (const s of N.speakers.filter(s => s.startsWith(t))) {
      items.push({ label: s, insert: s + "「」", back: 1, hint: c.chars[s] ? "台詞" : "台詞（立ち絵なし）" });
      if (c.chars[s]) for (const f of c.chars[s].order) items.push({ label: `${s}(${f})`, insert: `${s}(${f})「」`, back: 1, hint: "台詞・表情" });
    }
    return at(t, items);
  }
  return null;
}

// 「項目=」の名前の候補。もう書いた項目は出さない。値の候補がある項目は、選ぶと続けて値を出す
function kvKeys(typed, opts, done = []) {
  const used = new Set(done.map(t => (t.match(/^([^=＝]+)[=＝]/) || [])[1]).filter(Boolean));
  const t = typed.toLowerCase();
  return opts.filter(o => !used.has(o[0]) && o[0].toLowerCase().startsWith(t)).map(o => ({ label: o[0] + "=", insert: o[0] + "=", hint: o[1], again: !!(o[2] && o[2].length) }));
}
// 「項目=」のあとの値の候補
function kvValue(typed, opts, at) {
  const [key, val] = typed.split(/[=＝]/), o = opts.find(x => x[0] === key || (KEY[key.toLowerCase()] && KEY[key.toLowerCase()] === KEY[x[0]]));
  if (!o || !o[2] || !o[2].length) return null;
  const t = (val || "").toLowerCase();
  return at(val || "", o[2].filter(x => String(x).toLowerCase().includes(t)).map(x => ({ label: String(x), insert: String(x) + " " })));
}
// config.md の、カーソルより上を読んで、今いる見出し（# と ## と ###）を知る
function configContext(above) {
  let sec = null, cur = null, sub = null, inC = false;
  for (const raw of above.split("\n")) {
    const s = raw.trim(); let m;
    if (inC) { if (s.includes("-->")) inC = false; continue; }
    if (s.startsWith("<!--")) { if (!s.includes("-->")) inC = true; continue; }
    if ((m = s.match(/^#\s+(.+)$/))) { sec = SECTION[m[1].trim().toLowerCase()] || null; cur = null; sub = null; }
    else if ((m = s.match(/^##\s+(.+)$/))) { cur = m[1].trim(); sub = null; }
    else if ((m = s.match(/^###\s+(.+)$/))) sub = m[1].trim();
  }
  return { sec, cur, sub };
}
// config.md の補完：見出しごとに、項目の名前・値・画面の部品と動作を出す
function configCompletions(before, above, N, words, at) {
  const c = cfg, X = configContext(above), names = o => Object.keys(o || {});
  const plain = (list, typed, hint, suffix = "") => words(uniq(list), typed, x => ({ label: x, insert: x + suffix, hint }));
  let m;
  if ((m = before.match(/^#\s*([^\s#]*)$/))) return at(m[1], plain(CONFIG_SECTIONS, m[1]));
  if ((m = before.match(/^###\s*(\S*)$/))) {
    if (X.sec === "chars" && X.cur) return at(m[1], plain(["表情", "服装"], m[1]));
    if (X.sec === "screens" && X.cur) return at(m[1], [{ label: "並べる", insert: "並べる ", hint: "下の部品を自動で並べる", again: true }].filter(x => x.label.startsWith(m[1])));
    return null;
  }
  if ((m = before.match(/^###\s*(?:並べる|並び|stack)\s+(.*)$/i)) && X.sec === "screens") {
    const toks = m[1].split(/[\s　]+/), typed = toks[toks.length - 1];
    return /[=＝]/.test(typed) ? kvValue(typed, GROUP_OPTS, at) : at(typed, kvKeys(typed, GROUP_OPTS, toks.slice(0, -1)));
  }
  if ((m = before.match(/^(\s*[-*+]\s+)([@＠].*)$/))) { const r = completionsFor("scenario", m[2]); return r && { start: r.start + m[1].length, items: r.items }; }
  // 部品の名前（# アニメ）に使う、画面の画像の部品の名前
  const partNames = () => uniq(Object.values(c.screens || {}).flatMap(sc => sc.items.filter(it => it.part).map(it => it.part)));
  const allVars = () => uniq([...N.vars, ...N.labels.map(l => "通過." + l), ...names(c.cg).map(n => "見た." + n)]);
  // 「- 名前」（: の前）
  if ((m = before.match(/^\s*[-*+]\s+([^:：\s　]*)$/))) {
    const t = m[1], item = (list, hint) => at(t, words(uniq(list), t, x => ({ label: x, insert: x + ": ", hint, again: true }))); // 値の候補があれば続けて出す
    switch (X.sec) {
      case "settings": return item(jpNames(SETKEY), "設定");
      case "voice": return item(jpNames(VOICEKEY), "ボイス");
      case "ui": return item(jpNames(UIKEY), "UI");
      case "proof": return item(Object.values(PROOF_NAMES), "あり・なし");
      case "texts": return item(UI_TEXT_KEYS, "差し替える文言");
      case "chars": return X.cur && !X.sub ? item(jpNames(CHARKEY), "キャラの項目") : null;
      case "screens": return X.cur ? at(t, words(jpNames(SCREEN_KIND, ["bgm"]), t, x => ({ label: x, insert: x + ": ", hint: "部品", again: true }))) : null;
      case "recalls": return at(t, words(N.labels, t, x => ({ label: x, insert: x, hint: "ラベル（名前と同じなら : を省ける）" })));
      case "animes": return X.cur ? item([...partNames(), "待つ"], "動かす部品") : null;
    }
    return null;
  }
  const km = before.match(/^\s*[-*+]\s+([^:：]+?)\s*[:：]\s*(.*)$/);
  // # 回想：「- 名前: ラベル 画像= 変数= もし 条件」（: を省いた書き方も）
  if (X.sec === "recalls" && (km || (m = before.match(/^\s*[-*+]\s+(\S+)[\s　]+(.*)$/)))) {
    const rest = km ? km[2] : m[2], toks = rest.split(/[\s　]+/), typed = toks[toks.length - 1];
    if ((m = rest.match(/(?:もし|if)\s+(?:.*[\s!(&|])?([^\s!(&|]*)$/i))) return at(m[1], plain(allVars(), m[1]));
    const RO = [["画像", "一覧に出す CG", names(c.cg)], ["変数", "回想のときだけの値（好感度:3）"]];
    if (/[=＝]/.test(typed)) return kvValue(typed, RO, at);
    const first = km && toks.length === 1 ? words(N.labels, typed, x => ({ label: x, insert: x + " ", hint: "始めるラベル", again: true })) : [];
    return at(typed, [...first, ...kvKeys(typed, RO, toks.slice(0, -1)), ...(typed && !"もし".startsWith(typed) ? [] : [{ label: "もし", insert: "もし ", hint: "解放の条件", again: true }])]);
  }
  if (!km) return null;
  const key = km[1].trim(), v = km[2];
  // # 画面：「- 部品: 文字 項目=値 → 動作 もし 条件」
  if (X.sec === "screens" && X.cur) {
    const kind = SCREEN_KIND[key] || SCREEN_KIND[key.toLowerCase()];
    if (!kind) return null;
    const scrParts = uniq(((c.screens || {})[X.cur] || { items: [] }).items.map(it => it.part).filter(Boolean));
    if ((m = v.match(/(?:もし|if)\s+(?:.*[\s!(&|])?([^\s!(&|]*)$/i))) return at(m[1], plain(allVars(), m[1]));
    const am = v.match(/(?:→|->|=>|⇒)(.*)$/);
    if (am) {
      const seg = am[1].split(/[;；]/).pop().replace(/^[\s　]+/, ""), w = seg.split(/[\s　]+/), typed = w[w.length - 1];
      if (w.length === 1) return at(typed, [...words(SCREEN_ACTIONS.map(a => a[0]), typed, x => { const a = SCREEN_ACTIONS.find(y => y[0] === x); return { label: x, insert: /^(開始|戻る|タイトル|設定)$/.test(x) ? x : x + " ", hint: a[1], again: !/^(開始|戻る|タイトル|設定)$/.test(x) }; }),
        ...words(N.labels, typed, x => ({ label: x, insert: x, hint: "ラベルへ" }))]);
      if (w.length === 2) {
        const list = { "画面": names(c.screens), "回想": [...(c.recalls || []).map(r => r.name), ...N.labels], "アニメ": names(c.animes), "効果音": names(c.se), "表示": scrParts, "隠す": scrParts, "変数": N.vars }[w[0]];
        if (list) return at(typed, plain(list, typed));
      }
      return w.length >= 2 && "もし".startsWith(typed) ? at(typed, [{ label: "もし", insert: "もし ", hint: "条件", again: true }]) : null;
    }
    const toks = v.split(/[\s　]+/), typed = toks[toks.length - 1];
    const fill = o => o[2] === "images" ? [o[0], o[1], uniq([...names(c.images), ...names(c.cg)])] : o;
    const opts = (PART_OPTS[kind] || []).map(fill);
    if (/[=＝]/.test(typed)) return kvValue(typed, opts, at);
    const pos = toks.slice(0, -1).filter(t => !/[=＝]/.test(t)).length;
    const first = pos > 0 ? [] : kind === "slider" ? jpNames(SETTING_KEYS, ["BGM"]) : kind === "bgm" ? names(c.bgm) : kind === "image" || kind === "bg" ? uniq([...names(c.images), ...names(c.bg), ...names(c.cg)]) : [];
    return at(typed, [...plain(first, typed), ...kvKeys(typed, opts, toks.slice(0, -1))]);
  }
  // # アニメ：「- 部品: 横= 縦= … 同時」
  if (X.sec === "animes") {
    if (/^(待つ|wait)$/i.test(key)) return null;
    const toks = v.split(/[\s　]+/), typed = toks[toks.length - 1];
    if (/[=＝]/.test(typed)) return kvValue(typed, ANIME_OPTS, at);
    return at(typed, [...kvKeys(typed, ANIME_OPTS, toks.slice(0, -1)), ...("同時".startsWith(typed) && !toks.includes("同時") ? [{ label: "同時", insert: "同時", hint: "前の動きと同時に" }] : [])]);
  }
  // 項目の値
  const tv = v.trim(), vals = list => at(tv, plain(list, tv));
  if (X.sec === "settings") { const sk = SETKEY[key.toLowerCase()]; return SET_VALUES[sk] ? vals(SET_VALUES[sk]) : null; }
  if (X.sec === "voice") { const vk = VOICEKEY[key.toLowerCase()] || VOICEKEY[key]; return VOICE_VALUES[vk] ? vals(VOICE_VALUES[vk]) : null; }
  if (X.sec === "proof") return vals(BOOL);
  if (X.sec === "ui") { const uk = UIKEY[key] || UIKEY[key.toLowerCase()]; if (UI_VALUES[uk]) return vals(UI_VALUES[uk]); if (!UI_IMAGE_KEYS.includes(uk) && uk !== "font") return null; }
  if (X.sec === "chars" && X.cur && !X.sub) {
    const ck = CHARKEY[key.toLowerCase()];
    if (ck === "pos") return vals(POSV);
    if (ck === "default") return vals(((c.chars || {})[X.cur] || { order: [] }).order);
    if (ck !== "body" && ck !== "front" && ck !== "restore") return null;
  }
  if (["settings", "voice", "proof", "texts", "scenarios", "scenes", "recalls", "animes", "screens"].includes(X.sec)) return null;
  // 素材のファイル（背景・BGM・CG・表情など）
  if (/\s/.test(tv) || !(tv || assets.size)) return null;
  return at(tv, words(assetPaths(), tv));
}

// 補完の一覧（カーソルの下に出す）
const AC = { el: null, ed: null, which: null, start: 0, items: [], sel: 0 };
function caretRect(ed) {
  const ta = ed.ta, pos = ta.selectionStart, before = ta.value.slice(0, pos);
  const line = before.split("\n").length, col = pos - before.lastIndexOf("\n") - 1;
  const el = ed.pre.children[line - 1]; if (!el) return ta.getBoundingClientRect();
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let left = col, node;
  while ((node = w.nextNode())) {
    if (left <= node.length) { const r = document.createRange(); r.setStart(node, left); r.collapse(true); const rc = r.getClientRects()[0]; if (rc) return rc; break; }
    left -= node.length;
  }
  return el.getBoundingClientRect();
}
function acClose() { if (AC.el) AC.el.hidden = true; AC.items = []; }
function acRender() {
  if (!AC.el) {
    AC.el = document.createElement("div"); AC.el.className = "ac"; AC.el.setAttribute("role", "listbox"); AC.el.hidden = true;
    AC.el.addEventListener("mousedown", e => { e.preventDefault(); const li = e.target.closest("[data-i]"); if (li) acAccept(+li.dataset.i); });
  }
  // 候補は入力欄（エディタの欄）の中に置き、欄を基準に位置を決める。画面全体を基準にすると、
  // スマホでキーボードが出て見える範囲がずれたときに、入力位置から離れてしまう
  const root = AC.ed.root;
  if (AC.el.parentNode !== root) root.append(AC.el);
  AC.el.innerHTML = AC.items.slice(0, 40).map((it, i) => `<div class="ac-item${i === AC.sel ? " on" : ""}" role="option" data-i="${i}" aria-selected="${i === AC.sel}"><b>${esc(it.label)}</b>${it.hint ? `<span>${esc(it.hint)}</span>` : ""}</div>`).join("");
  AC.el.hidden = false;
  const box = root.getBoundingClientRect(), r = caretRect(AC.ed);
  const cy = r.top - box.top, cb = r.bottom - box.top, cx = r.left - box.left;
  // 下に入ればカーソルの下、入らなければ広いほう（上か下）に、入る高さまで縮めて出す
  const below = box.height - cb - 8, above = cy - 8;
  AC.el.style.maxHeight = "";
  const want = AC.el.offsetHeight, down = want <= below || below >= above;
  AC.el.style.maxHeight = Math.max(60, Math.min(want, down ? below : above)) + "px";
  const h = AC.el.offsetHeight, w = AC.el.offsetWidth;
  AC.el.style.top = (down ? cb + 4 : Math.max(4, cy - h - 4)) + "px";
  AC.el.style.left = Math.max(4, Math.min(box.width - w - 4, cx)) + "px";
  // 選んでいる候補が見えるように、一覧の中だけをスクロールする（ページは動かさない）
  const on = AC.el.querySelector(".on");
  if (on) { if (on.offsetTop < AC.el.scrollTop) AC.el.scrollTop = on.offsetTop; else if (on.offsetTop + on.offsetHeight > AC.el.scrollTop + AC.el.clientHeight) AC.el.scrollTop = on.offsetTop + on.offsetHeight - AC.el.clientHeight; }
}
function acUpdate(ed, which, force) {
  const ta = ed.ta;
  if (ta.selectionStart !== ta.selectionEnd) return acClose();
  const pos = ta.selectionStart, before = ta.value.slice(ta.value.lastIndexOf("\n", pos - 1) + 1, pos);
  const r = completionsFor(which, before, which === "config" ? ta.value.slice(0, pos - before.length) : "");
  // 打った文字がそのまま候補1つと同じなら、わざわざ出さない（明示的に呼んだときは出す）
  if (!r || !r.items.length || (!force && r.items.length === 1 && r.items[0].insert.replace(/[\s」]+$/, "") === before.slice(r.start) && !r.items[0].back)) return acClose();
  if (!force && r.start === before.length && !/[@＠\[{→>（(=＝;；]\s*$/.test(before.slice(0, r.start)) && !/[\s　]$/.test(before)) return acClose();
  Object.assign(AC, { ed, which, start: pos - (before.length - r.start), items: r.items, sel: 0 });
  acRender();
}
// 文字を入れる（元に戻すで戻せるように、できるだけブラウザの入力として入れる）
function insertText(ta, from, to, text) {
  ta.focus(); ta.setSelectionRange(from, to);
  if (!document.execCommand("insertText", false, text)) { ta.setRangeText(text, from, to, "end"); ta.dispatchEvent(new Event("input")); }
}
function acAccept(i) {
  const it = AC.items[i]; if (!it) return;
  const { ed, which } = AC, ta = ed.ta;
  insertText(ta, AC.start, ta.selectionStart, it.insert);
  if (it.back) { const p = ta.selectionStart - it.back; ta.setSelectionRange(p, p); }
  acClose();
  if (it.again) acUpdate(ed, which, true);
}
function setupAssist(ed, which) {
  const ta = ed.ta;
  ta.addEventListener("input", e => { if (!e.isComposing) acUpdate(ed, which); });
  ta.addEventListener("compositionend", () => setTimeout(() => acUpdate(ed, which), 0));
  // 離れた欄の候補だけを閉じる（もう一方の欄で開いた候補は閉じない）
  ta.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== ta && AC.ed === ed) acClose(); }, 0));
  ta.addEventListener("mousedown", acClose);
  ta.addEventListener("scroll", () => { if (AC.items.length) acRender(); });
  ta.addEventListener("keydown", e => {
    if (e.isComposing || e.keyCode === 229) return;
    if (AC.items.length && AC.ed === ed) {
      const n = Math.min(40, AC.items.length);
      if (e.key === "ArrowDown") { e.preventDefault(); AC.sel = (AC.sel + 1) % n; return acRender(); }
      if (e.key === "ArrowUp") { e.preventDefault(); AC.sel = (AC.sel + n - 1) % n; return acRender(); }
      if ((e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.shiftKey) || e.key === "Tab") { e.preventDefault(); return acAccept(AC.sel); }
      if (e.key === "Escape") { e.preventDefault(); return acClose(); }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") acClose();
    }
    if (e.key === " " && e.ctrlKey) { e.preventDefault(); return acUpdate(ed, which, true); }
    if (e.key === "/" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); toggleComment(ed); }
    if ((e.key === "f" || e.key === "h") && (e.ctrlKey || e.metaKey) && !e.altKey) { e.preventDefault(); openFind(ed, e.key === "h"); }
    if (e.key === "F3" || (e.key === "g" && (e.ctrlKey || e.metaKey))) { if (FIND.q) { e.preventDefault(); findStep(e.shiftKey ? -1 : 1); } }
  });
}

// 選んでいる行（なければカーソルの行）の先頭に // を付ける・外す
function toggleComment(ed) {
  const ta = ed.ta, v = ta.value;
  const a = v.lastIndexOf("\n", ta.selectionStart - 1) + 1;
  let b = v.indexOf("\n", ta.selectionEnd - (ta.selectionEnd > ta.selectionStart && v[ta.selectionEnd - 1] === "\n" ? 1 : 0)); if (b < 0) b = v.length;
  const lines = v.slice(a, b).split("\n");
  const on = lines.filter(l => l.trim()).every(l => /^\s*\/\//.test(l));
  const out = lines.map(l => !l.trim() ? l : on ? l.replace(/^(\s*)\/\/ ?/, "$1") : l.replace(/^(\s*)/, "$1// ")).join("\n");
  insertText(ta, a, b, out);
  ta.setSelectionRange(a, a + out.length);
}

// ---------- 検索と置換 ----------
const FIND = { ed: null, q: "", hits: [], cur: -1 };
function findRegex() {
  const q = $("#findQ").value; if (!q) return null;
  try { return new RegExp($("#findRe").checked ? q : q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"); }
  catch { return null; }
}
// 全ファイルから探すのは、シナリオで「全ファイル」をオンにしたとき。見つけた箇所は { fi（ファイル。config.md は -1）, a, b }
const findAllFiles = () => FIND.ed === edS && scnMulti() && $("#findAll").checked;
function findRefresh(keepPos) {
  const ed = FIND.ed; if (!ed) return;
  const re = findRegex(); FIND.q = $("#findQ").value; FIND.hits = [];
  $("#findQ").classList.toggle("bad", !!FIND.q && !re);
  $("#findAllWrap").hidden = !(FIND.ed === edS && scnMulti());
  if (ed === edS) scnSave();
  const files = ed !== edS ? [[-1, ed.value]] : findAllFiles() ? scnOrdered().map(fi => [fi, SCN.files[fi].text]) : [[SCN.cur, ed.value]];
  if (re) for (const [fi, text] of files) for (const m of text.matchAll(re)) { if (!m[0].length) break; FIND.hits.push({ fi, a: m.index, b: m.index + m[0].length }); }
  if (!keepPos || FIND.cur >= FIND.hits.length) {
    const here = ed === edS ? SCN.cur : -1, p = ed.ta.selectionStart, ord = files.map(f => f[0]);
    FIND.cur = FIND.hits.findIndex(h => ord.indexOf(h.fi) > ord.indexOf(here) || (h.fi === here && h.a >= p));
    if (FIND.cur < 0) FIND.cur = FIND.hits.length ? 0 : -1;
  }
  $("#findCount").textContent = FIND.q ? (FIND.hits.length ? `${FIND.cur + 1} / ${FIND.hits.length}` : "見つかりません") : "";
  renderMarks();
}
// 見つけた箇所を、文字の下の層に色で示す（入力欄の選択はフォーカスがないと見えないため）
function renderMarks() {
  for (const ed of [edS, edC]) {
    let lay = ed.root.querySelector(".marks");
    const here = ed === edS ? SCN.cur : -1;
    const hits = FIND.ed === ed && !$("#findBar").hidden ? FIND.hits.map((h, i) => ({ ...h, i })).filter(h => h.fi === here) : [];
    if (!hits.length) { if (lay) lay.remove(); continue; }
    if (!lay) { lay = document.createElement("pre"); lay.className = "marks"; lay.setAttribute("aria-hidden", "true"); ed.root.prepend(lay); }
    const v = ed.value; let html = "", last = 0;
    hits.forEach(({ a, b, i }) => { html += esc(v.slice(last, a)) + `<mark${i === FIND.cur ? ' class="cur"' : ""}>${esc(v.slice(a, b))}</mark>`; last = b; });
    html += esc(v.slice(last));
    lay.innerHTML = html.split("\n").map(l => `<span class="ln">${l || " "}</span>`).join("");
    lay.scrollTop = ed.ta.scrollTop;
  }
}
function findShow() {
  const h = FIND.hits[FIND.cur], ed = FIND.ed; if (!h || !ed) return;
  if (ed === edS && h.fi !== SCN.cur) scnSelect(h.fi, true); // 別のファイルの箇所なら、そのファイルに切り替える
  ed.ta.setSelectionRange(h.a, h.b);
  const line = ed.value.slice(0, h.a).split("\n").length, el = ed.pre.children[line - 1];
  if (el && (el.offsetTop < ed.ta.scrollTop || el.offsetTop > ed.ta.scrollTop + ed.ta.clientHeight - 60)) ed.ta.scrollTop = Math.max(0, el.offsetTop - ed.ta.clientHeight / 3);
  ed.pre.scrollTop = ed.ta.scrollTop;
  $("#findCount").textContent = `${FIND.cur + 1} / ${FIND.hits.length}${findAllFiles() ? `（${SCN.files[h.fi].name}）` : ""}`;
  renderMarks();
}
function findStep(d) { if (!FIND.hits.length) return; FIND.cur = (FIND.cur + d + FIND.hits.length) % FIND.hits.length; findShow(); }
function openFind(ed, replace) {
  FIND.ed = ed; $("#findBar").hidden = false;
  const ta = ed.ta, sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
  if (sel && !sel.includes("\n")) $("#findQ").value = sel;
  (replace && $("#findQ").value ? $("#findR") : $("#findQ")).focus(); $("#findQ").select();
  findRefresh(false);
}
function closeFind() { $("#findBar").hidden = true; renderMarks(); if (FIND.ed) FIND.ed.ta.focus(); }
// 置換：$1 などのグループは正規表現のときだけ使える
const findTo = src => $("#findRe").checked ? src.replace(new RegExp(findRegex().source), $("#findR").value) : $("#findR").value;
function replaceOne() {
  const h = FIND.hits[FIND.cur], ed = FIND.ed; if (!h) return;
  if (ed === edS && h.fi !== SCN.cur) { findShow(); return; } // まず箇所を見せてから
  insertText(ed.ta, h.a, h.b, findTo(ed.value.slice(h.a, h.b))); $("#findR").focus();
  findRefresh(true); findShow();
}
function replaceAll() {
  const ed = FIND.ed, re = findRegex(); if (!ed || !re || !FIND.hits.length) return;
  const n = FIND.hits.length, rep = v => $("#findRe").checked ? v.replace(re, $("#findR").value) : v.split($("#findQ").value).join($("#findR").value);
  const others = ed === edS ? [...new Set(FIND.hits.map(h => h.fi))].filter(fi => fi !== SCN.cur) : [];
  for (const fi of others) scnWrite(fi, rep(SCN.files[fi].text)); // ほかのファイルは直接書き換える（元に戻すはこのファイルだけ）
  const v = ed.value, out = rep(v);
  if (out !== v) { insertText(ed.ta, 0, v.length, out); ed.ta.setSelectionRange(0, 0); }
  $("#findR").focus();
  findRefresh(false); notify(`${n}か所を置き換えました${others.length ? `（${others.length + (out !== v ? 1 : 0)}ファイル）` : ""}。`);
}
$("#findAll").addEventListener("change", () => findRefresh(false));
$("#findQ").addEventListener("input", () => findRefresh(false));
$("#findRe").addEventListener("change", () => findRefresh(false));
$("#findBar").addEventListener("keydown", e => {
  if (e.key === "Escape") { e.preventDefault(); closeFind(); }
  else if (e.key === "Enter" && e.target.id === "findQ") { e.preventDefault(); findStep(e.shiftKey ? -1 : 1); }
  else if (e.key === "Enter" && e.target.id === "findR") { e.preventDefault(); (e.ctrlKey || e.metaKey) ? replaceAll() : replaceOne(); }
});
$("#findPrev").addEventListener("click", () => findStep(-1));
$("#findNext").addEventListener("click", () => findStep(1));
$("#findRep").addEventListener("click", replaceOne);
$("#findRepAll").addEventListener("click", replaceAll);
$("#findClose").addEventListener("click", closeFind);
for (const ed of [edS, edC]) {
  ed.ta.addEventListener("input", () => { if (!$("#findBar").hidden && FIND.ed === ed) findRefresh(true); });
  ed.ta.addEventListener("scroll", () => { const l = ed.root.querySelector(".marks"); if (l) l.scrollTop = ed.ta.scrollTop; });
}
setupAssist(edS, "scenario");
setupAssist(edC, "config");
