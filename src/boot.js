
(function () {
  "use strict";
  var D = window.HAGOROMO_DATA;
  var prog = parseScript(D.scenario), cfg = parseConfig(D.config);
  // ボイスなし版：台詞のボイス（[v 001]）を無視する（ファイルを探しに行かない）
  if (D.noVoice) prog.nodes.forEach(function (n) { delete n.voice; });
  // 書き出しで外した種類（立ち絵・背景・CG・BGM・効果音・動画）。外した画像は黒い画像にし、音と動画は鳴らさない
  cfg.omit = D.omit || [];
  cfg.trim = D.trim || {};
  annotate(prog, cfg);
  // HAGOROMO_HOST：エディタで検証するときだけ、エディタが外から差し込む接続口。普段は存在しない
  var H = window.HAGOROMO_HOST || null;
  var loader = new AssetLoader({ base: "assets/", manifest: D.manifest, direct: !H && location.protocol === "file:",
    fetcher: H && H.fetcher, stream: H && H.stream });
  var stage = document.getElementById("stage");
  (D.omitPaths || []).forEach(function (p) { loader.preset(p, OMIT_IMG); });
  var player = new Player(stage, { res: loader });
  var title = document.getElementById("title");
  var startBtn = document.getElementById("startBtn");
  var offBtn = document.getElementById("offlineBtn");
  var note = document.getElementById("offlineNote");
  document.title = cfg.settings.title || D.title || document.title;
  document.getElementById("gameTitle").textContent = cfg.settings.title || D.title || "";

  // 素材を気軽に保存されないように、右クリックとドラッグを無効にする
  ["contextmenu", "dragstart"].forEach(function (t) { document.addEventListener(t, function (e) { e.preventDefault(); }); });

  function fit() { stage.classList.toggle("portrait", innerHeight > innerWidth); }
  fit(); addEventListener("resize", fit);

  // タイトル画面を見ている間に、冒頭の素材を先読みしておく
  loader.prefetch(prefetchList(prog, cfg, 0));
  /*#if font*/
  // タイトル画面にも同じフォントを使う
  if (cfg.ui.font) loader.get(cfg.ui.font.path).then(function (u) {
    if (!u) return;
    var ff = new FontFace("HagoromoGameFont", 'url("' + u + '")');
    ff.load().then(function () { document.fonts.add(ff); document.documentElement.style.setProperty("--font-game", '"HagoromoGameFont"'); }, function () {});
  });
  /*#end*/

  var menuBtn = document.getElementById("gmenuBtn"), menu = document.getElementById("gmenu");
  var toTitle = function () { player.stop(); menu.hidden = true; menuBtn.hidden = true; title.hidden = false; startBtn.focus(); };
  startBtn.addEventListener("click", function () {
    title.hidden = true; menuBtn.hidden = false;
    player.start(prog, cfg, 0);
    stage.focus();
  });
  player.onRestart = toTitle;
  /*#if screens*/
  // config.md に ## タイトル の画面があれば、標準のタイトル画面の代わりに使う
  if (cfg.screens && cfg.screens["タイトル"]) {
    toTitle = function () { menu.hidden = true; menuBtn.hidden = false; title.hidden = true; player.showTitle(prog, cfg); stage.focus(); };
    player.onRestart = toTitle; player.onTitle = toTitle;
    title.hidden = true; menuBtn.hidden = false;
    player.showTitle(prog, cfg);
  }
  /*#end*/

  document.getElementById("gmTitle").addEventListener("click", function (e) { e.stopPropagation(); toTitle(); });
  document.getElementById("gmClose").addEventListener("click", function (e) { e.stopPropagation(); menu.hidden = true; stage.focus(); });
  menuBtn.addEventListener("click", function (e) { e.stopPropagation(); menu.hidden = !menu.hidden; });

  /*#if settings*/
  // 設定画面：メニューと標準のタイトル画面から開く
  player.cfg = player.cfg || cfg; player.prog = player.prog || prog;
  document.getElementById("gmSettings").addEventListener("click", function (e) { e.stopPropagation(); menu.hidden = true; player.openSettings(); });
  var setBtn = document.getElementById("settingsBtn");
  if (setBtn) setBtn.addEventListener("click", function () {
    title.hidden = true;
    player.openSettings().then(function () { title.hidden = false; startBtn.focus(); });
  });
  /*#end*/

  /*#if report*/
  // ---- 不具合報告用の記録：選んだ選択肢と直前の動作。ページが落ちても残るようにブラウザにも保存する ----
  var meta = { title: D.title, exportedAt: D.exportedAt, lang: cfg.settings.lang || "ja" };
  var TKEY = "hagoromo.report." + (D.title || "") + "." + (D.exportedAt || "");
  function liveReport() {
    var r = player.report(meta);
    r.env = { ua: navigator.userAgent, w: innerWidth, h: innerHeight };
    return r;
  }
  player.on(function (ev) {
    if (ev.type === "start" || ev.type === "chosen" || ev.type === "say" || ev.type === "error" || ev.type === "end") {
      try { localStorage.setItem(TKEY, JSON.stringify(liveReport())); } catch (e) {}
    }
  });
  var sheet = document.getElementById("sheet"), sheetText = document.getElementById("sheetText"), sheetNote = document.getElementById("sheetNote");
  function openReport() {
    var r = null;
    if (player.trace) r = liveReport();
    else { try { r = JSON.parse(localStorage.getItem(TKEY) || "null"); } catch (e) {} }
    menu.hidden = true;
    sheetNote.textContent = "";
    sheetText.value = r ? "Hagoromo report\n" + JSON.stringify(r) : tr(cfg, "まだ記録がありません。ゲームを始めてから開いてください。");
    sheet.hidden = false;
    document.getElementById("sheetCopy").disabled = !r;
  }
  document.getElementById("reportBtn").addEventListener("click", openReport);
  document.getElementById("gmReport").addEventListener("click", function (e) { e.stopPropagation(); openReport(); });
  document.getElementById("sheetClose").addEventListener("click", function () { sheet.hidden = true; });
  document.getElementById("sheetCopy").addEventListener("click", function () {
    var done = function () { sheetNote.textContent = tr(cfg, "コピーしました。作者に送ってください。"); };
    var manual = function () { sheetText.focus(); sheetText.select(); sheetNote.textContent = tr(cfg, "選択した内容を手でコピーしてください。"); };
    try { navigator.clipboard.writeText(sheetText.value).then(done, manual); } catch (e) { manual(); }
  });
  /*#end*/

  if (H && H.attach) H.attach({ player: player, loader: loader, prog: prog, cfg: cfg, data: D, title: title });

  /*#if offline*/
  var mb = function (n) { return (n / 1048576).toFixed(1) + "MB"; };
  // 「# ボイス」の「オフラインに含める: なし」なら、ボイスはダウンロードしない
  // 「# 設定」の「動画をオフラインに含める: なし」なら、動画もダウンロードしない
  var noVoice = cfg.voice && cfg.voice.offline === false, noVideo = cfg.settings && cfg.settings.videoOffline === false;
  var skipVoice = noVoice || noVideo ? function (p) { var k = loader.kindOf(p); return (noVoice && k === "voice") || (noVideo && k === "video"); } : null;
  var total = loader.totalBytes(skipVoice);
  if (loader.canCache && total > 0) {
    offBtn.hidden = false;
    offBtn.textContent = tr(cfg, "オフライン用に全部ダウンロード（{size}）", { size: mb(total) });
    loader.cachedBytes(skipVoice).then(function (n) {
      if (n >= total) { offBtn.disabled = true; offBtn.textContent = tr(cfg, "ダウンロード済み"); note.textContent = tr(cfg, "通信が切れても最後まで遊べます。"); }
    });
    offBtn.addEventListener("click", function () {
      offBtn.disabled = true;
      loader.downloadAll(function (done, all) { note.textContent = tr(cfg, "ダウンロード中… {done} / {total}", { done: mb(done), total: mb(all) }); }, skipVoice)
        .then(function () { offBtn.textContent = tr(cfg, "ダウンロード済み"); note.textContent = tr(cfg, "通信が切れても最後まで遊べます。"); })
        .catch(function () { offBtn.disabled = false; note.textContent = tr(cfg, "ダウンロードできませんでした。通信を確認して、もう一度押してください。"); });
    });
  }
  /*#end*/
})();
