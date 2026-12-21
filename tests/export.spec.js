// 書き出したゲームの動作（先読み・オフライン・再試行・不具合報告と再現・最小構成・UI とフォント・画面とタイマー）
const { test, expect } = require("@playwright/test");
const fs = require("fs"), path = require("path");
const { openEditor, setSources, wav, png, media, dummyPng, framePng, addAssets, exportGame, gameData, stageText, advanceUntil,
  pressScreen, screenButtons, debugState } = require("./helpers");
const { SCREEN_SC, SCREEN_CFG, TIMER_SC, TIMER_CFG, GALLERY_SC, GALLERY_CFG } = require("./fixtures");

const SAMPLE_ASSETS = () => [["road_morning.webp", dummyPng(30000)], ["akane_normal.webp", dummyPng(12000)], ["akane_smile.webp", dummyPng(11000)],
  ["mio_normal.webp", dummyPng(9000)], ["classroom_evening.webp", dummyPng(40000)], ["unused_bg.png", dummyPng(20000)]];

async function exportSample(page, name) {
  await openEditor(page);
  await addAssets(page, SAMPLE_ASSETS());
  return exportGame(page, name);
}

test("サンプルの書き出し：zip の中身、先読み、選択、オフライン保存と通信なしでの続行", async ({ page, context }) => {
  const out = await exportSample(page, "sample");
  const names = Object.keys(out.zip.files).filter(n => !out.zip.files[n].dir).sort();
  expect(names).toContain("index.html");
  const assetsInZip = names.filter(n => n.startsWith("assets/"));
  expect(assetsInZip.length).toBe(5); // 使っていない unused_bg.png は入らない
  for (const n of assetsInZip) expect(n).toMatch(/^assets\/[0-9a-f]{16}\.webp$/); // 中身から作った名前
  const D = gameData(out.dir);
  expect(D.features).toEqual(expect.arrayContaining(["flags", "audio", "effects", "layers", "offline", "report"]));

  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  const requested = []; game.on("request", r => { if (r.url().includes("/assets/")) requested.push(r.url()); });
  await game.goto(out.url); await game.waitForTimeout(800);
  expect(requested.length).toBeGreaterThanOrEqual(3); // タイトル画面の間に先読みが始まる
  await expect(game.locator("#offlineBtn")).toBeVisible();
  await expect(game.locator("#settingsBtn")).toBeVisible();
  await game.click("#settingsBtn");
  await expect(game.locator("#stage .settings")).toBeVisible(); await expect(game.locator("#title")).toBeHidden();
  await game.click("#stage .set-close"); await expect(game.locator("#title")).toBeVisible();
  await game.click("#startBtn");
  await advanceUntil(game, async () => (await game.locator(".choices button").count()) > 0);
  await game.locator(".choices button").first().click();
  await game.reload(); await game.waitForTimeout(500);
  await game.click("#offlineBtn");
  await expect(game.locator("#offlineBtn")).toHaveText("ダウンロード済み", { timeout: 10000 });
  // 保存した素材は、通信が切れても使える（ゲーム本体は開いてある状態）
  await game.reload(); await game.waitForTimeout(300);
  await context.setOffline(true);
  await game.click("#startBtn"); await game.waitForTimeout(1500);
  expect(await game.evaluate(() => document.querySelector(".bgimg").style.backgroundImage)).toContain("blob:");
  await context.setOffline(false);
  expect(errors).toEqual([]);
});

test("素材の読み込みに失敗しても、読み込み中を出して再試行する", async ({ page, context }) => {
  const out = await exportSample(page, "retry");
  const bgFile = gameData(out.dir).manifest["bg/road_morning.webp"].f;
  const game = await context.newPage();
  let n = 0;
  await game.route(`**/assets/${bgFile}`, async r => { n++; if (n === 1) { await new Promise(s => setTimeout(s, 2500)); return r.abort(); } return r.continue(); });
  await game.goto(out.url); await game.click("#startBtn");
  await expect(game.locator(".loading")).toBeVisible({ timeout: 3000 });
  await expect.poll(() => stageText(game), { timeout: 10000 }).toBe("いつもの通学路。桜はもう、ほとんど散ってしまった。");
  expect(n).toBe(2);
});

test("不具合報告：書き出したゲームで記録をコピーし、エディタの zip の検証で再現する", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const out = await exportSample(page, "report");
  const game = await context.newPage();
  await game.goto(out.url); await game.click("#startBtn");
  await advanceUntil(game, async () => (await game.locator(".choices button").count()) > 0);
  await game.locator(".choices button").first().click();
  await advanceUntil(game, async () => (await stageText(game)) === "放課後。教室には、もうほとんど人が残っていない。");
  await game.click("#gmenuBtn"); await game.click("#gmReport");
  const record = await game.inputValue("#sheetText");
  const r = JSON.parse(record.slice(record.indexOf("{")));
  expect(r.choices).toEqual([expect.objectContaining({ oi: 0, text: "いいよ" })]);
  expect(r.vars["好感度"]).toBe(1);
  // ページが落ちても、タイトル画面から直前の記録を開ける
  await game.reload(); await game.click("#reportBtn");
  expect(await game.inputValue("#sheetText")).toContain('"choices"');

  // エディタ：zip を検証で読み込み、記録から再現する
  await page.setInputFiles("#relFile", out.zipPath); await page.waitForTimeout(1200);
  await expect(page.locator("#relBar")).toContainText("リリース版を検証中");
  await expect(page.locator("#relSame")).toHaveText("エディタの内容と同じ");
  await page.click("#dtab-debug"); await page.click("#dbgReplayBox summary");
  await page.fill("#dbgReplayText", record); await page.click("#dbgReplay"); await page.waitForTimeout(1500);
  const frame = page.frameLocator("#relFrame");
  expect(await frame.locator(".msg .text").textContent()).toBe("放課後。教室には、もうほとんど人が残っていない。");
  expect(await debugState(page)).toContain("# 承諾");
  // 検証中のリリース版でも、ジャンプと自動送りで最後まで
  await page.selectOption("#dbgLabel", "断る"); await page.click("#dbgJump");
  await page.click('#dbgSpeed button[data-k="0"]'); await page.check("#dbgAuto");
  await expect.poll(() => debugState(page), { timeout: 15000 }).toContain("おわり");
  expect(await debugState(page)).toContain("立ち絵 なし"); // 選んでいない「承諾」ルートの立ち絵は出ない
  await page.click("#relClose"); await expect(page.locator("#stage")).toBeVisible();
});

test("最小構成とコード圧縮：使わない機能が外れ、最後まで遊べる", async ({ page, context }) => {
  await openEditor(page);
  await addAssets(page, [["road_morning.webp", dummyPng(300)], ["akane_normal.webp", dummyPng(120)], ["akane_smile.webp", dummyPng(110)]]);
  const sc = `# はじまり
@背景 通学路
あかね「おはよう」
- 行く → 行く
- 行かない → 行かない
# 行く
あかね(笑)「やった」
@jump 終わり
# 行かない
あかね「そっか」
# 終わり
おしまい。`;
  const cfg = `# 設定
- タイトル: 最小構成
- 不具合報告: なし
- オフライン保存: なし
- 遊びやすさ機能: なし
- 設定画面: なし
# キャラクター
## あかね
### 表情
- 通常: chara/akane_normal.webp
- 笑: chara/akane_smile.webp
# 背景
- 通学路: bg/road_morning.webp`;
  await setSources(page, sc, cfg);
  await page.click("#tab-assets");
  await expect(page.locator("#buildInfo")).not.toContainText("入れる");
  const plain = await exportGame(page, "min");
  await setSources(page, null, cfg.replace("# 設定\n", "# 設定\n- コード圧縮: あり\n"));
  const mini = await exportGame(page, "min-z");
  const plainHtml = fs.readFileSync(path.join(plain.dir, "index.html"), "utf8"), miniHtml = fs.readFileSync(path.join(mini.dir, "index.html"), "utf8");
  // 外した機能の中身が入っていない（呼び出し先は「何もしない同名の関数」として残る）
  for (const w of ["tokenizeExpr", "downloadAll", "sheetText", "shaker.animate", "openBacklog", "applyLayer", "buildFlow", "bar.className = \"timerbar\"", "border-image-source", "set-panel", "showLayered", "LoopBgm", "videoPrep", "ni-panel"]) expect(plainHtml).not.toContain(w);
  expect(miniHtml.length).toBeLessThan(plainHtml.length * 0.8);
  for (const out of [plain, mini]) {
    const game = await context.newPage();
    const errors = []; game.on("pageerror", e => errors.push(e.message));
    await game.goto(out.url);
    await expect(game.locator("#offlineBtn")).toBeHidden();
    await expect(game.locator("#reportBtn")).toHaveCount(0);
    await expect(game.locator("#settingsBtn")).toHaveCount(0);
    await game.click("#startBtn");
    await advanceUntil(game, async () => (await game.locator(".choices button").count()) > 0);
    await game.locator(".choices button").nth(1).click();
    await advanceUntil(game, async () => game.locator(".endcard").isVisible());
    expect(await stageText(game)).toBe("おしまい。");
    await game.click("#gmenuBtn");
    expect(await game.$$eval("#gmenu button", bs => bs.map(b => b.textContent))).toEqual(["タイトルに戻る", "閉じる"]);
    expect(errors).toEqual([]);
  }
});

const FONT = ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/TTF/DejaVuSans.ttf"].find(f => fs.existsSync(f));
test("UI の画像・文字色・文言・言語と、使う文字だけに絞ったフォント", async ({ page, context }) => {
  test.skip(!FONT, "DejaVu Sans が見つからない環境では飛ばす");
  await openEditor(page);
  await addAssets(page, [["ui_window.png", framePng([30, 20, 60, 220], [240, 200, 90, 255])], ["ui_choice.png", framePng([20, 60, 40, 230], [120, 220, 160, 255], 4)],
    ["DejaVuSans.ttf", fs.readFileSync(FONT), "font/ttf"], ["road.png", dummyPng(100)]]);
  await setSources(page, `# start
@bg road
Hello. Which day is it?
- Monday → end
- Tuesday → end
# end
See you.`, `# 設定
- タイトル: UI test
- 言語: en
# UI
- メッセージ枠: ui_window.png 12
- 選択肢: ui_choice.png 8
- 文字色: #fff4d0
- フォント: DejaVuSans.ttf
# 文言
- はじめる: Start
- タイトルに戻る: Back to title
# 背景
- road: road.png`);
  await page.click("#playTop"); await page.waitForTimeout(800);
  const st = await page.evaluate(() => { const s = document.querySelector("#stage"), m = s.querySelector(".msg"); return { cls: s.className, font: getComputedStyle(m).fontFamily, color: getComputedStyle(m).color }; });
  expect(st.cls).toContain("sk-msg"); expect(st.font).toContain("HagoromoGameFont"); expect(st.color).toBe("rgb(255, 244, 208)");
  const out = await exportGame(page, "skin");
  expect(out.notice).toMatch(/フォントは \d+文字に絞って/);
  const fontEntry = Object.entries(gameData(out.dir).manifest).find(([p]) => p.endsWith(".ttf"))[1];
  expect(fontEntry.s).toBeLessThan(fs.statSync(FONT).size / 4);
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url);
  await expect(game.locator("#startBtn")).toHaveText("Start");
  expect(await game.getAttribute("html", "lang")).toBe("en");
  await game.click("#startBtn"); await game.waitForTimeout(1200);
  expect(await game.evaluate(() => document.fonts.check("16px HagoromoGameFont", "Hello"))).toBe(true);
  await game.click("#gmenuBtn");
  await expect(game.locator("#gmTitle")).toHaveText("Back to title");
  expect(errors).toEqual([]);
});

test("画面定義とタイマー：書き出したゲームのタイトル画面・マップ・時間切れ・回想の解放", async ({ page, context }) => {
  await openEditor(page);
  await addAssets(page, [["map.png", framePng([30, 20, 60, 220], [240, 200, 90, 255])], ["glow.png", framePng([60, 140, 90, 240], [255, 255, 255, 255])]]);
  await setSources(page, SCREEN_SC, SCREEN_CFG);
  const scr = await exportGame(page, "screens");
  await setSources(page, TIMER_SC, TIMER_CFG);
  const tim = await exportGame(page, "timer");
  const scope = "body";
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(scr.url); await game.waitForTimeout(600);
  await expect(game.locator("#title")).toBeHidden(); // 標準のタイトル画面の代わりに ## タイトル
  expect(await screenButtons(game, scope)).toEqual(["はじめる"]);
  await pressScreen(game, "はじめる", scope); await game.waitForTimeout(300);
  await advanceUntil(game, async () => (await game.locator(".screen").count()) > 0, { max: 6, scope });
  await pressScreen(game, "学校", scope); await game.waitForTimeout(400);
  expect(await stageText(game)).toBe("学校に着いた。");
  await game.click("#gmenuBtn"); await game.click("#gmTitle"); await game.waitForTimeout(400);
  expect(await screenButtons(game, scope)).toEqual(["はじめる"]);

  await game.goto(tim.url); await game.waitForTimeout(600);
  await pressScreen(game, "はじめる", scope);
  await expect.poll(() => stageText(game), { timeout: 5000 }).toBe("何も言えなかった。");
  await game.click("#gmenuBtn"); await game.click("#gmTitle"); await game.waitForTimeout(400);
  await pressScreen(game, "回想", scope); await game.waitForTimeout(200);
  expect(await screenButtons(game, scope)).toEqual(["戻る"]); // 告白はまだ見ていないので出ない
  await pressScreen(game, "戻る", scope); await game.waitForTimeout(200); await pressScreen(game, "流れ", scope); await game.waitForTimeout(300);
  expect(await game.$$eval(".flow-node", gs => gs.map(g => (g.classList.contains("on") ? "●" : "○") + g.textContent))).toEqual(["●はじまり", "○？？？", "○？？？", "●黙る", "○？？？"]);
  expect(errors).toEqual([]);
});

test("CG ギャラリー：書き出したゲームで、見た CG がタイトルのギャラリーに残る", async ({ page, context }) => {
  await openEditor(page);
  await addAssets(page, [["sunset.png", framePng([200, 120, 60, 255], [255, 220, 150, 255])], ["c1.png", dummyPng(200)], ["c2.png", dummyPng(200)], ["secret.png", dummyPng(200)]]);
  await setSources(page, GALLERY_SC, GALLERY_CFG);
  const out = await exportGame(page, "gallery");
  expect(gameData(out.dir).features).toEqual(expect.arrayContaining(["gallery", "screens", "flags"]));
  // ギャラリーにしか出ない CG（秘密）も入る。中身が同じ画像は1つのファイルにまとまる
  expect(Object.keys(gameData(out.dir).manifest).sort()).toEqual(["c1.png", "c2.png", "secret.png", "sunset.png"]);
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url); await game.waitForTimeout(600);
  await expect(game.locator(".gal-cell.locked")).toHaveCount(3);
  await pressScreen(game, "はじめる");
  await advanceUntil(game, async () => (await stageText(game)) === "おしまい。");
  await game.reload(); await game.waitForTimeout(600); // 読み直しても残る
  await expect(game.locator(".gal-cell.locked")).toHaveCount(1);
  await game.click('.gal-cell[aria-label="夕焼け"]');
  await expect(game.locator(".gal-view")).toBeVisible();
  expect(errors).toEqual([]);
});

test("ボイス：書き出したゲームで流れ、オフライン用のダウンロードから外せる", async ({ page, context }) => {
  await openEditor(page);
  await addAssets(page, [["road.png", dummyPng(600000)], ["001.wav", wav(60000), "audio/wav"], ["unused.wav", wav(100), "audio/wav"]]);
  await setSources(page, "@背景 road.png\nあかね「おはよう。」[v 001]\nおしまい。", "# ボイス\n- 形式: wav\n- オフラインに含める: なし");
  const out = await exportGame(page, "voice");
  const D = gameData(out.dir);
  expect(D.features).toContain("voice");
  expect(D.manifest["voice/あかね/001.wav"]).toMatchObject({ k: "voice" });
  expect(Object.keys(D.manifest).sort()).toEqual(["road.png", "voice/あかね/001.wav"]); // 使っていないボイスは入らない
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  const voiceUrl = "/assets/" + D.manifest["voice/あかね/001.wav"].f;
  const requested = []; game.on("request", r => requested.push(new URL(r.url()).pathname));
  await game.goto(out.url); await game.waitForTimeout(600);
  await expect(game.locator("#offlineBtn")).toHaveText("オフライン用に全部ダウンロード（0.6MB）"); // ボイスの 0.9MB は数えない
  await game.click("#offlineBtn");
  await expect(game.locator("#offlineBtn")).toHaveText("ダウンロード済み", { timeout: 10000 });
  const cached = await game.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname); return out; });
  expect(cached.some(p => p.endsWith(voiceUrl))).toBe(false);
  await game.click("#startBtn");
  await expect(game.locator('.qm [data-qm="voice"]')).toBeVisible();
  expect(requested.some(p => p.endsWith(voiceUrl))).toBe(true);
  expect(errors).toEqual([]);
});

test("ボイスなし版：書き出しで選ぶと、ボイスのファイルと仕組みを外し、ゲームはボイスを読みに行かない", async ({ page, context }) => {
  await openEditor(page);
  await expect(page.locator("#exportOmitBox")).toBeHidden(); // 素材を使わない作品では出さない
  await addAssets(page, [["road.png", dummyPng(1000)], ["001.wav", wav(60000), "audio/wav"]]);
  await setSources(page, "@背景 road.png\nあかね「おはよう。」[v 001]\nおしまい。", "# ボイス\n- 形式: wav");
  await expect(page.locator("#exportOmitBox")).toBeVisible();
  await page.click("#exportOmitBox summary");
  await expect(page.locator("#exportOmitList label")).toHaveText([/背景\s*1件/, /ボイス\s*1件/]);
  await page.uncheck('#exportOmitList input[data-k="voice"]');
  await expect(page.locator("#exportOmitSum")).toHaveText("ボイスなし");
  // 素材タブの「書き出しの構成」にも出る
  await page.click("#tab-assets");
  await expect(page.locator("#buildInfo")).toContainText("ボイスなし版で書き出します（ボイス 1件を外します");
  const out = await exportGame(page, "novoice");
  expect(out.notice).toContain("ボイスなし版を書き出しました");
  expect(out.notice).toContain("_ボイスなし.zip");
  const D = gameData(out.dir);
  expect(D.noVoice).toBe(true);
  expect(D.features).not.toContain("voice");
  expect(Object.keys(D.manifest)).toEqual(["road.png"]);
  expect(Object.keys(out.zip.files).filter(f => !f.endsWith("/")).length).toBe(2); // index.html と road.png だけ
  const html = fs.readFileSync(path.join(out.dir, "index.html"), "utf8");
  expect(html).not.toContain("this.voiceEl = au"); // ボイスを鳴らす仕組みは入らない
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  const requested = []; game.on("request", r => requested.push(new URL(r.url()).pathname));
  await game.goto(out.url); await game.waitForTimeout(400);
  await game.click("#startBtn");
  await expect.poll(() => stageText(game)).toBe("「おはよう。」");
  await expect(game.locator('.qm [data-qm="voice"]')).toHaveCount(0);
  await game.click("#stage .msg", { force: true });
  await expect.poll(() => stageText(game)).toBe("おしまい。");
  expect(requested.filter(p => p.includes("/assets/") && !p.endsWith(".png"))).toEqual([]); // ボイスは読みに行かない
  expect(errors).toEqual([]);
  // 選んだ種類は覚えておく。「ボイスあり」に戻すと元どおり
  await page.reload(); await page.waitForTimeout(300);
  await expect(page.locator("#exportOmitSum")).toHaveText("ボイスなし");
  await page.click("#exportOmitBox summary");
  await page.check('#exportOmitList input[data-k="voice"]');
  await expect(page.locator("#exportOmitSum")).toHaveText("すべて入れる");
});

test("立ち絵の重ね合わせ：使う服装と顔だけを書き出し、ゲームでも顔を重ねる", async ({ page, context }) => {
  await openEditor(page);
  await addAssets(page, [["uniform.png", png(200, 400, () => [60, 80, 160, 255])], ["casual.png", png(200, 400, () => [160, 120, 60, 255])],
    ["face_n.png", png(40, 40, () => [250, 220, 200, 255])], ["face_s.png", png(40, 40, () => [255, 180, 180, 255])], ["face_x.png", png(40, 40, () => [0, 0, 0, 255])]]);
  await setSources(page, "あかね「おはよう」\nあかね(笑)「ふふ」\nおしまい。",
    "# キャラクター\n## あかね\n- 顔の位置: 横=80 縦=40\n### 服装\n- 制服: uniform.png\n- 私服: casual.png\n### 表情\n- 通常: face_n.png\n- 笑: face_s.png\n- 怒: face_x.png");
  const out = await exportGame(page, "parts");
  const D = gameData(out.dir);
  expect(D.features).toContain("parts");
  expect(Object.keys(D.manifest).sort()).toEqual(["face_n.png", "face_s.png", "uniform.png"]); // 着ない服装・使わない表情は入らない
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url); await game.waitForTimeout(400);
  await game.click("#startBtn");
  await expect(game.locator(".chara img.face")).toHaveCount(1);
  expect(await game.locator(".chara img.face").evaluate(f => [f.style.left, f.style.top, f.style.width])).toEqual(["40%", "10%", "20%"]);
  expect(errors).toEqual([]);
});

test("表情差分ツールの重ね方：前髪・復元も書き出し、「なし」の表情は下地の顔のまま", async ({ page, context }) => {
  await openEditor(page);
  const clear = [0, 0, 0, 0];
  await addAssets(page, [["base.png", png(200, 400, () => [60, 80, 160, 255])], ["front_hair.png", png(200, 400, (x, y) => y < 20 ? [20, 20, 20, 255] : clear)],
    ["restore.png", png(200, 400, (x, y) => y >= 390 ? [200, 200, 0, 255] : clear)], ["expression_smile.png", png(40, 40, () => [255, 180, 180, 255])]]);
  await setSources(page, "あかね「おはよう」\nあかね(smile)「ふふ」\nおしまい。",
    "# キャラクター\n## あかね\n- 下地: base.png\n- 前髪: front_hair.png\n- 復元: restore.png\n### 表情\n- neutral: なし\n- smile: expression_smile.png 横=70 縦=50");
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#exportOmitBox summary");
  await expect(page.locator("#exportOmitList label")).toHaveText([/立ち絵\s*4件/]);
  await page.click("#exportOmitBox summary");
  // 通常モードの manifest からは「なし」の表情を作る
  const block = await page.evaluate(() => diffConfigBlock({ format: "hagoromo-diff", version: 1, base: "base.png",
    expressions: [{ name: "smile", full: "expressions/smile.png", part: { file: "parts/expression_smile.png", x: 70, y: 50 } }], outfits: [{ name: "casual", full: "outfits/casual.png" }] }, "akane", "あかね"));
  expect(block).toBe("## あかね\n- 下地: akane/base.png\n### 服装\n- casual: akane/outfits/casual.png\n### 表情\n- neutral: なし\n- smile: akane/parts/expression_smile.png 横=70 縦=50");
  const out = await exportGame(page, "diff");
  const D = gameData(out.dir);
  expect(Object.keys(D.manifest).sort()).toEqual(["base.png", "expression_smile.png", "front_hair.png", "restore.png"]);
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url); await game.waitForTimeout(400);
  await game.click("#startBtn");
  const classes = () => game.locator(".chara img").evaluateAll(a => a.filter(i => !i.hidden && i.style.display !== "none").map(i => i.className));
  await expect.poll(classes).toEqual(["body", "over", "over"]);
  await advanceUntil(game, async () => (await stageText(game)).includes("ふふ"), { max: 4 });
  await expect.poll(classes).toEqual(["body", "face", "over", "over"]);
  expect(await game.locator(".chara img.face").evaluate(f => [f.style.left, f.style.top])).toEqual(["35%", "12.5%"]);
  expect(errors).toEqual([]);
});

test("コメント欄：使う作品だけに入り、書き出したゲームでも出る", async ({ page, context }) => {
  await openEditor(page);
  await setSources(page, "@コメント欄\n@コメント 視聴者A「こんばんは」\n最初。\n@コメント 常連さん「わこつ」\n次。\nおしまい。", "");
  const out = await exportGame(page, "comments");
  const D = gameData(out.dir);
  expect(D.features).toContain("comments");
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url); await game.waitForTimeout(400);
  await game.click("#startBtn");
  await expect.poll(() => stageText(game)).toBe("最初。");
  await expect(game.locator(".cmt-chat .cmt-item")).toHaveText(["視聴者Aこんばんは"]);
  await advanceUntil(game, async () => (await stageText(game)) === "次。", { max: 4 });
  await expect(game.locator(".cmt-chat .cmt-item")).toHaveText(["視聴者Aこんばんは", "常連さんわこつ"]);
  expect(errors).toEqual([]);
  // 使わない作品には入れない
  await setSources(page, "こんにちは。", "");
  const out2 = await exportGame(page, "nocomments");
  expect(gameData(out2.dir).features).not.toContain("comments");
});

test("@終了 タイトル：書き出したゲームで標準のタイトル画面に戻る", async ({ page, context }) => {
  await openEditor(page);
  await setSources(page, "本編。\n@終了 タイトル 600", "");
  const out = await exportGame(page, "endtitle");
  expect(gameData(out.dir).features).toContain("effects"); // 暗転を使わない作品でも、暗転とフェードインを入れる
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url); await game.waitForTimeout(400);
  await game.click("#startBtn");
  await expect.poll(() => stageText(game)).toBe("本編。");
  await game.evaluate(() => { const t = document.getElementById("title"), f = t.animate.bind(t); t.animate = (k, o) => { window.__titleFade = o.duration; return f(k, o); }; });
  await game.click("#stage .msg", { force: true });
  await expect.poll(() => game.evaluate(() => +getComputedStyle(document.querySelector(".overlay")).opacity)).toBeGreaterThan(0.3); // 暗転していく
  await expect(game.locator("#startBtn")).toBeVisible();
  await expect.poll(() => game.evaluate(() => window.__titleFade)).toBe(600); // タイトルを同じ時間でフェードイン
  await expect.poll(() => game.evaluate(() => +getComputedStyle(document.querySelector(".overlay")).opacity)).toBe(0);
  await expect(game.locator(".endcard")).toBeHidden();
  // タイトルではホイールで前の遊びの履歴が出ない
  await game.evaluate(() => document.querySelector(".stage").dispatchEvent(new WheelEvent("wheel", { deltaY: -120, bubbles: true, cancelable: true }))); await game.waitForTimeout(300);
  await expect(game.locator(".backlog")).toBeHidden();
  expect(errors).toEqual([]);
});

test("素材を軽くする：PNG は透明があれば WebP・なければ JPEG、WAV は MP3 にし、ループ位置を MP3 の頭の無音の分ずらす", async ({ page, context }) => {
  await openEditor(page);
  let seed = 1; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const noisy = (w, h, alpha) => png(w, h, (x, y) => { const v = 120 + Math.round(rnd() * 60) + Math.round(Math.sin(x / 9) * 40); return [v, v - 20, 200 - (v >> 1), alpha && (x < 20 || y < 20) ? 0 : 255]; });
  await addAssets(page, [["road.png", noisy(320, 180, false)], ["akane.png", noisy(160, 300, true)], ["theme.wav", wav(2000, 44100, 2), "audio/wav"],
    ["chime.wav", wav(500, 44100, 1), "audio/wav"]]);
  await setSources(page, "@背景 通学路\n@BGM 日常\n@キャラ あかね\n@効果音 チャイム\n最初。\nおしまい。",
    "# キャラクター\n## あかね\n### 表情\n- 通常: akane.png\n# 背景\n- 通学路: road.png\n# BGM\n- 日常: theme.wav ループ=0.5-1.5\n# 効果音\n- チャイム: chime.wav");
  await page.click("#exportOmitBox summary");
  await expect(page.locator("#convNote")).toContainText("PNG 2件・WAV 2件");
  await page.check("#convOn"); await page.selectOption("#convQ", "std");
  await expect(page.locator("#exportOmitSum")).toHaveText("すべて入れる・軽く");
  await page.click("#exportOmitBox summary");
  const out = await exportGame(page, "conv");
  expect(out.notice).toMatch(/素材を軽くしました：.*（画像 2件・音 2件）/);
  const D = gameData(out.dir);
  expect(D.manifest["road.png"].f).toMatch(/\.jpg$/);
  expect(D.manifest["akane.png"].f).toMatch(/\.webp$/);
  expect(D.manifest["theme.wav"].f).toMatch(/\.mp3$/);
  expect(D.manifest["chime.wav"].f).toMatch(/\.mp3$/);
  expect(D.config).toContain("theme.wav"); // config.md はそのまま
  expect(D.trim["theme.wav"][0]).toBeCloseTo(1105 / 44100, 6);
  expect(D.trim["theme.wav"][1]).toBeCloseTo(2, 3);
  const size = f => fs.statSync(path.join(out.dir, "assets", D.manifest[f].f)).size;
  expect(size("theme.wav")).toBeLessThan(80000); // 2秒のステレオ WAV（約 350KB）が MP3 で小さくなる
  // ゲーム：画像が出て、BGM は頭の無音を飛ばしてループ位置もずらす
  const game = await context.newPage();
  await game.addInitScript(() => {
    window.__src = [];
    const st = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (w, off) { window.__src.push({ off: off || 0, ls: this.loopStart, le: this.loopEnd, loop: this.loop, dur: this.buffer && this.buffer.duration }); return st.apply(this, arguments); };
  });
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url); await game.waitForTimeout(400);
  await game.click("#startBtn");
  await expect.poll(() => stageText(game)).toBe("最初。");
  await expect.poll(() => game.evaluate(() => [...document.querySelectorAll(".chara img")].map(i => i.naturalWidth))).toEqual([160]);
  await expect.poll(() => game.evaluate(() => window.__src.filter(s => s.loop).length), { timeout: 10000 }).toBe(1);
  const s = await game.evaluate(() => window.__src.find(x => x.loop));
  const d = 1105 / 44100;
  expect(s.off).toBeCloseTo(d, 4);
  expect(s.ls).toBeCloseTo(0.5 + d, 4);
  expect(s.le).toBeCloseTo(1.5 + d, 4);
  expect(errors).toEqual([]);
});

test("タイトル画面：小さい・背の低い画面（16:9 の埋め込みや横向きのスマホ）でも切れず、ボタンとリンクが重ならない", async ({ page, browser }) => {
  const out = await exportSample(page, "titlefit");
  for (const [w, h] of [[360, 200], [750, 340], [390, 844], [1280, 720], [1920, 1080]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const g = await ctx.newPage(); await g.goto(out.url);
    await expect(g.locator("#offlineBtn")).toBeVisible(); await expect(g.locator("#settingsBtn")).toBeVisible();
    const boxes = await g.evaluate(() => [...document.querySelectorAll("#title > :not([hidden]):not(.note)")].map(e => { const r = e.getBoundingClientRect(); return { id: e.id, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }));
    expect(boxes.map(b => b.id)).toEqual(["gameTitle", "startBtn", "offlineBtn", "settingsBtn", "reportBtn"]);
    for (const b of boxes) { // 画面の中に収まる
      expect(b.top, `${w}x${h} ${b.id}`).toBeGreaterThanOrEqual(0); expect(b.bottom, `${w}x${h} ${b.id}`).toBeLessThanOrEqual(h);
      expect(b.left, `${w}x${h} ${b.id}`).toBeGreaterThanOrEqual(0); expect(b.right, `${w}x${h} ${b.id}`).toBeLessThanOrEqual(w);
    }
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].top, `${w}x${h} ${boxes[i].id}`).toBeGreaterThanOrEqual(boxes[i - 1].bottom); // 上から順に並び、重ならない
    if (w >= 1280 || h >= 800) { // 全画面の PC・縦持ちのスマホでは、今までどおり 17px のボタンで、リンクは画面の下
      expect(await g.locator("#startBtn").evaluate(e => getComputedStyle(e).fontSize)).toBe("17px");
      expect(h - boxes[4].bottom).toBeCloseTo(12, 0);
    }
    await ctx.close();
  }
});

test("タイトル画面（# 画面）：大きな文字は、縦長の画面でも画面の幅に収まるように小さくなる。横長では書いた大きさのまま", async ({ page, browser }) => {
  await openEditor(page);
  await setSources(page, "こんにちは", "# 設定\n- タイトル: 特別移籍の秘密\n# 画面\n## タイトル\n- 文字: 特別移籍の秘密 縦=35 大きさ=4\n- 文字: 左の文字 横=20 縦=50 大きさ=2\n- ボタン: はじめる 縦=60 → 開始\n- ボタン: 設定 縦=72 → 設定");
  const out = await exportGame(page, "titletext");
  for (const [w, h] of [[340, 670], [360, 200], [1280, 720]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const g = await ctx.newPage(); await g.goto(out.url);
    const t = g.locator(".scr-text").first(); await expect(t).toHaveText("特別移籍の秘密");
    await g.waitForTimeout(300);
    const r = await g.evaluate(() => {
      const st = document.querySelector("#stage").getBoundingClientRect(), fs = parseFloat(getComputedStyle(document.querySelector("#stage")).getPropertyValue("--fs")) || 0;
      return { st: [st.left, st.right], texts: [...document.querySelectorAll(".scr-text")].map(e => { const b = e.getBoundingClientRect(); return [b.left, b.right, parseFloat(getComputedStyle(e).fontSize)]; }), h: st.height };
    });
    for (const [l, rt] of r.texts) { expect(l, `${w}x${h}`).toBeGreaterThanOrEqual(r.st[0] - 0.5); expect(rt, `${w}x${h}`).toBeLessThanOrEqual(r.st[1] + 0.5); }
    if (w === 1280) expect(r.texts[0][2]).toBeCloseTo(r.h * 0.041 * 4, 0); // 横長の全画面では、書いた大きさ（4倍）のまま
    await ctx.close();
  }
});

test("選択肢のカバー：画面全体にかかり（メッセージ枠のまわりも暗くなる）、枠の文と枠の上のボタンはカバーの上に出る", async ({ page, context }) => {
  await openEditor(page);
  await setSources(page, "どうする？\n- 行く → A\n- やめる → A\n# A\nおわり", "");
  const out = await exportGame(page, "choicecover");
  const g = await context.newPage(); await g.goto(out.url); await g.click("#startBtn");
  await advanceUntil(g, async () => (await g.locator(".choices button").count()) > 0);
  const hit = await g.evaluate(() => {
    const st = document.querySelector("#stage").getBoundingClientRect(), at = (x, y) => document.elementFromPoint(st.left + st.width * x, st.top + st.height * y);
    const qm = document.querySelector(".qm button").getBoundingClientRect(), msg = document.querySelector(".msg").getBoundingClientRect();
    return { corner: at(.01, .99).className, side: at(.01, .8).className, msg: !!document.elementFromPoint(msg.left + 20, msg.top + 20).closest(".msg"),
      qm: !!document.elementFromPoint(qm.left + qm.width / 2, qm.top + qm.height / 2).closest(".qm") };
  });
  expect(hit).toEqual({ corner: "choices", side: "choices", msg: true, qm: true });
  await g.locator(".choices button").first().click();
  await expect.poll(() => stageText(g)).toBe("おわり");
});

test("ダブルクリックで開いたとき（file://）も、ループ位置つきの BGM・MP3 にした音・ループする効果音が鳴る", async ({ page, browser }) => {
  await openEditor(page);
  await addAssets(page, [["road.png", png(64, 36, () => [200, 100, 50, 255])], ["theme.wav", wav(3000, 44100, 2), "audio/wav"], ["rain.wav", wav(1000, 44100, 1), "audio/wav"]]);
  await setSources(page, "@背景 通学路\n@BGM 日常\n@効果音 雨 ループ\nこんにちは\nおしまい。",
    "# 背景\n- 通学路: road.png\n# BGM\n- 日常: theme.wav ループ=0.2-0.9\n# 効果音\n- 雨: rain.wav");
  await page.click("#exportOmitBox summary"); await page.check("#convOn"); await page.click("#exportOmitBox summary");
  const out = await exportGame(page, "filecheck");
  const D = gameData(out.dir), d = D.trim["theme.wav"][0];
  const g = await browser.newPage(); const errors = [];
  g.on("pageerror", e => errors.push(e.message)); g.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await g.addInitScript(() => { window.__aud = []; const pl = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (!window.__aud.includes(this)) window.__aud.push(this); return pl.apply(this, arguments); }; });
  await g.goto("file://" + path.join(out.dir, "index.html")); await g.waitForTimeout(500);
  await g.click("#startBtn");
  await expect.poll(() => stageText(g)).toBe("こんにちは");
  const look = () => g.evaluate(() => window.__aud.map(a => ({ src: a.src.split("/").pop(), t: a.currentTime, paused: a.paused, loop: a.loop })));
  await expect.poll(async () => (await look()).filter(a => !a.paused).length, { timeout: 8000 }).toBe(2);
  // ループの終わり（0.9秒＋頭の無音）を越えても、ループの始まりに戻って鳴り続ける
  let maxT = 0;
  for (let k = 0; k < 25; k++) { const a = (await look()).find(x => x.src === D.manifest["theme.wav"].f); maxT = Math.max(maxT, a.t); await g.waitForTimeout(100); }
  const bgm = (await look()).find(x => x.src === D.manifest["theme.wav"].f);
  expect(bgm.paused).toBe(false);
  expect(maxT).toBeLessThan(0.9 + d + 0.08);
  expect(maxT).toBeGreaterThan(0.6);
  expect(errors).toEqual([]);
});

test("動画と BGM のループ：書き出したゲームで流れ、動画はオフライン用のダウンロードから外せる", async ({ page, context }) => {
  await openEditor(page);
  await addAssets(page, [["road.png", dummyPng(600000)], ["loop.wav", wav(2000), "audio/wav"], ["clip.webm", media("clip.webm"), "video/webm"]]);
  await setSources(page, "@背景 road.png\n@BGM 日常\n最初。\n@動画 OP\nおしまい。",
    "# 設定\n- 動画をオフラインに含める: なし\n# BGM\n- 日常: loop.wav ループ=0.2-1.8\n# 動画\n- OP: clip.webm");
  const out = await exportGame(page, "video");
  const D = gameData(out.dir);
  expect(D.features).toEqual(expect.arrayContaining(["video", "audio"]));
  expect(D.manifest["clip.webm"]).toMatchObject({ k: "video" });
  const videoUrl = "/assets/" + D.manifest["clip.webm"].f;
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url); await game.waitForTimeout(600);
  await expect(game.locator("#offlineBtn")).toHaveText(/オフライン用に全部ダウンロード（0\.6MB）/); // 動画は数えない
  await game.click("#offlineBtn");
  await expect(game.locator("#offlineBtn")).toHaveText("ダウンロード済み", { timeout: 10000 });
  const cached = await game.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname); return out; });
  expect(cached.some(p => p.endsWith(videoUrl))).toBe(false);
  await game.click("#startBtn");
  await advanceUntil(game, async () => (await game.locator(".movie").count()) > 0, { max: 4 });
  await expect(game.locator(".movie video")).toBeVisible();
  await game.waitForTimeout(300); await game.click(".movie");
  await expect.poll(() => stageText(game)).toBe("おしまい。");
  expect(errors).toEqual([]);
});

test("名前入力：書き出したゲームで名前を入れ、表示名と文中に出る", async ({ page, context }) => {
  await openEditor(page);
  await setSources(page, "@名前入力 主人公 既定=ユウ 確認=なし\n主人公「{主人公}です」\nおしまい。", "# キャラクター\n## 主人公\n- 表示名: {主人公}");
  const out = await exportGame(page, "name");
  expect(gameData(out.dir).features).toEqual(expect.arrayContaining(["nameinput", "flags"]));
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url); await game.waitForTimeout(400);
  await game.click("#startBtn");
  await game.locator(".ni-input").fill("ミナ");
  await game.keyboard.press("Enter"); // 確認=なし ならすぐ決まる
  await expect.poll(() => stageText(game)).toBe("「ミナです」");
  expect(await game.textContent(".name")).toBe("ミナ");
  expect(errors).toEqual([]);
});

test("複数のファイルに分けたシナリオ：つなげて書き出し、zip の検証からファイルごとに読み戻す", async ({ page, context }) => {
  await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "# はじまり\n一つ目のファイル。", "# 設定\n- タイトル: 分割書き出し\n# シナリオ\n- a.md\n- b.md");
  await page.click("#scnRename"); await page.fill("#scnName", "a.md"); await page.press("#scnName", "Enter");
  await page.click("#scnAdd"); await page.fill("#scnName", "b.md"); await page.press("#scnName", "Enter");
  await setSources(page, "二つ目のファイル。\n@終了");
  const out = await exportGame(page, "split");
  const D = gameData(out.dir);
  expect(D.scenario).toBe("# はじまり\n一つ目のファイル。\n二つ目のファイル。\n@終了");
  expect(D.files).toEqual([{ name: "a.md", text: "# はじまり\n一つ目のファイル。" }, { name: "b.md", text: "二つ目のファイル。\n@終了" }]);
  const game = await context.newPage();
  await game.goto(out.url); await game.click("#startBtn");
  await advanceUntil(game, async () => (await stageText(game)) === "二つ目のファイル。", { max: 4 });
  // 別のシナリオにしてから、zip の検証で読み戻す
  await page.click("#scnDel"); await page.click("#scnDel");
  await setSources(page, "別の内容。");
  await page.setInputFiles("#relFile", out.zipPath); await page.waitForTimeout(1200);
  await expect(page.locator("#relSame")).not.toHaveText("エディタの内容と同じ");
  await page.click("#relLoad"); await page.click("#relLoad");
  await expect(page.locator("#relSame")).toHaveText("エディタの内容と同じ");
  expect(await page.$$eval("#scnFile option", os => os.map(o => o.textContent))).toEqual(["a.md", "b.md"]);
});

test("キーボードだけで遊べ、読み上げソフトに文章が伝わる（動きを減らす設定も守る）", async ({ page, context }) => {
  await openEditor(page);
  await setSources(page, "# はじまり\nあかね「おはよう」\n- 右へ → 右\n- 左へ → 左\n# 右\n右に来た。\n@終了\n# 左\n@揺れ 強 1000\n左に来た。\n@終了",
    "# 設定\n- タイトル: キーボード");
  const out = await exportGame(page, "keyboard");
  const game = await context.newPage();
  await game.emulateMedia({ reducedMotion: "reduce" });
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url); await game.waitForTimeout(300);
  await game.focus("#startBtn"); await game.keyboard.press("Enter");
  await expect.poll(() => game.textContent(".sr-live")).toBe("あかね　「おはよう」");
  const active = () => game.evaluate(() => document.activeElement.id === "stage" ? "stage" : document.activeElement.textContent);
  await expect.poll(active).toBe("stage"); // 開始後はゲーム画面にフォーカス
  for (let k = 0; k < 3 && !(await game.locator(".choices button").count()); k++) { await game.keyboard.press("Enter"); await game.waitForTimeout(250); }
  await expect(game.locator(".choices button")).toHaveCount(2);
  await expect.poll(active).toBe("右へ"); // 選択肢が出たら最初の選択肢へ
  await game.keyboard.press("ArrowDown");
  await expect.poll(active).toBe("左へ");
  await game.keyboard.press("Enter");
  await expect.poll(() => stageText(game)).toBe("左に来た。");
  expect(await game.evaluate(() => document.activeElement.id)).toBe("stage"); // 選んだあとはゲーム画面に戻る
  expect(await game.evaluate(() => document.querySelector(".shaker").getAnimations().length)).toBe(0); // 揺らさない
  // 履歴：L で開くと閉じるボタンへ、Esc で閉じるとゲーム画面へ
  await game.keyboard.press("l");
  await expect.poll(active).toBe("履歴を閉じる");
  await game.keyboard.press("Escape");
  await expect.poll(() => game.evaluate(() => document.activeElement.id)).toBe("stage");
  expect(errors).toEqual([]);
});

test("アニメ：書き出したゲームで、押せる画像・くりかえしのアニメ・いつ が動く", async ({ page, context }) => {
  await openEditor(page);
  await addAssets(page, [["bg.png", png(64, 36, () => [40, 40, 60, 255])], ["cat.png", png(16, 16, () => [240, 180, 80, 255])]]);
  await setSources(page, "@画面 部屋\nおしまい。", `# 画像
- 部屋: bg.png
- 猫: cat.png
# 画面
## 部屋
- 背景: 部屋
- 画像: 猫 横=40 縦=60 幅=10 中心=下 → アニメ 猫が跳ねる; 変数 なでた += 1
- ボタン: 待機 横=80 縦=85 → アニメ ゆらゆら
- いつ: なでた >= 1 → 戻る
# アニメ
## 猫が跳ねる
- 猫: 縦-=10 時間=150
- 猫: 縦+=10 時間=150
## ゆらゆら（くりかえし）
- 猫: 回転=10 時間=100
- 猫: 回転=-10 時間=100`);
  const out = await exportGame(page, "anime");
  expect(gameData(out.dir).features).toEqual(expect.arrayContaining(["anime", "layers", "screens", "flags"]));
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url); await game.click("#startBtn");
  const cat = game.locator('.screen button[aria-label="猫"]');
  await expect(cat).toBeVisible();
  expect(await cat.evaluate(e => e.style.transformOrigin)).toBe("50% 100%");
  // くりかえしは押したあと待たずに続く
  await pressScreen(game, "待機", "#stage");
  const rots = new Set();
  for (let k = 0; k < 6; k++) { rots.add(await cat.evaluate(e => e.style.transform)); await game.waitForTimeout(60); }
  expect(rots.size).toBeGreaterThan(1);
  // 画像そのものを押すと跳ね、いつ で画面を抜ける
  await cat.click({ force: true }); // くりかえしのアニメで動き続けているので、止まるのを待たずに押す
  await expect.poll(() => stageText(game), { timeout: 5000 }).toBe("おしまい。");
  expect(errors).toEqual([]);
});

test("公開先：Cloudflare 向けにキャッシュの設定を入れ、上限を超える素材を知らせる。書き出した zip はプロジェクトとしては開けない", async ({ page }) => {
  await openEditor(page);
  await page.uncheck("#autoPreview");
  await addAssets(page, [["road.png", dummyPng(1000)]]);
  await setSources(page, "@背景 road.png\nおしまい。", "# 設定\n- タイトル: 公開先\n- 公開先: cloudflare");
  await page.click("#tab-assets");
  await expect(page.locator("#buildInfo")).toContainText("公開先：Cloudflare Pages（3ファイル");
  await expect(page.locator("#buildInfo")).toContainText("上限の内に収まっています");
  const out = await exportGame(page, "host-cf");
  expect(Object.keys(out.zip.files).filter(n => !out.zip.files[n].dir).sort()).toEqual(expect.arrayContaining(["_headers", "index.html"]));
  expect(await out.zip.files["_headers"].async("string")).toContain("/assets/*\n  Cache-Control: public, max-age=31536000, immutable");
  expect(out.notice).toContain("公開先：Cloudflare Pages");
  // 1ファイル 25MiB を超える素材
  await addAssets(page, [["big.png", dummyPng(26 * 1048576)]]);
  await setSources(page, "@背景 big.png\nおしまい。", null);
  await page.click("#tab-assets");
  await expect(page.locator("#buildInfo .host-ng")).toContainText("「big.png」が");
  const out2 = await exportGame(page, "host-cf-big");
  expect(out2.notice).toContain("Cloudflare Pages にはこのままでは上げられません");
  // itch.io では _headers を入れない
  await setSources(page, "@背景 road.png\nおしまい。", "# 設定\n- タイトル: 公開先\n- 公開先: itch");
  const out3 = await exportGame(page, "host-itch");
  expect(out3.zip.files["_headers"]).toBeUndefined();
  expect(out3.notice).toContain("公開先：itch.io");
  // 書き出したゲームの zip は、プロジェクトとしては開けないと知らせる
  await page.click("#projOpen");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("#projOpen")]);
  await chooser.setFiles(out3.zipPath);
  await expect(page.locator("#notice")).toContainText("これは書き出したゲームの zip です");
});

test("シーン回想：書き出したゲームで、通ったラベルの場面が一覧に出て再生でき、終わると一覧に戻る", async ({ page, context }) => {
  await openEditor(page);
  await setSources(page, "# はじまり\n本編。\n# 告白\n告白の場面。\n# その後\nその後。\n@終了",
    "# 回想\n- 告白 変数=好感度:3\n# 画面\n## タイトル\n- ボタン: はじめる 縦=40 → 開始\n- ボタン: 回想 縦=60 → 画面 回想一覧\n## 回想一覧\n- 回想: 列=2 縦=45\n- ボタン: 戻る 横=90 縦=92 → 戻る");
  const out = await exportGame(page, "recalls");
  expect(gameData(out.dir).features).toEqual(expect.arrayContaining(["screens", "gallery", "flags"]));
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  await game.goto(out.url); await game.waitForTimeout(500);
  await pressScreen(game, "はじめる", "#stage");
  await advanceUntil(game, async () => (await stageText(game)) === "その後。", { max: 8 });
  await game.reload(); await game.waitForTimeout(500);
  await pressScreen(game, "回想", "#stage"); await game.waitForTimeout(300);
  await game.click('.rec-cell[aria-label="告白"]'); // 「- 告白」だけで、名前もラベルも「告白」
  await expect.poll(() => stageText(game)).toBe("告白の場面。");
  await advanceUntil(game, async () => (await game.locator(".screen .rec-cell").count()) > 0, { max: 4 }); // 次のラベル（その後）に入ったら一覧に戻る
  expect(errors).toEqual([]);
});

test("立ち絵なし版：書き出す素材で立ち絵・CG を外すと、ファイルを入れず、立ち絵は出さず CG は黒い画面になる", async ({ page, context }) => {
  await openEditor(page);
  await addAssets(page, [["road.png", png(32, 18, () => [120, 160, 200, 255])], ["akane_n.png", png(20, 40, () => [250, 0, 0, 255])],
    ["akane_s.png", png(20, 40, () => [0, 250, 0, 255])], ["kiss.png", png(32, 18, () => [255, 200, 0, 255])], ["bell.wav", wav(300), "audio/wav"]]);
  await setSources(page, "@背景 通学路\n@キャラ あかね 通常\nあかね「おはよう。」\nあかね（笑顔）「ふふ。」\n@効果音 ベル\n@背景 告白\n「……」\nおしまい。",
    "# キャラクター\n## あかね\n### 表情\n- 通常: akane_n.png\n- 笑顔: akane_s.png\n# 背景\n- 通学路: road.png\n# CG\n- 告白: kiss.png\n# 効果音\n- ベル: bell.wav");
  await page.click("#exportOmitBox summary");
  await expect(page.locator("#exportOmitList label")).toHaveText([/立ち絵\s*2件/, /背景\s*1件/, /CG\s*1件/, /効果音\s*1件/]);
  await page.uncheck('#exportOmitList input[data-k="chara"]');
  await page.uncheck('#exportOmitList input[data-k="cg"]');
  await expect(page.locator("#exportOmitSum")).toHaveText("立ち絵・CGなし");
  await page.click("#tab-assets"); // 外側を押すと閉じる
  await expect(page.locator("#exportOmitBox")).not.toHaveAttribute("open", "");
  await expect(page.locator("#buildInfo")).toContainText("立ち絵・CGなし版で書き出します（立ち絵 2件・CG 1件を外します");
  const out = await exportGame(page, "nochara");
  expect(out.notice).toContain("立ち絵・CGなし版を書き出しました（立ち絵 2件・CG 1件を外しました）");
  expect(out.notice).toContain("_立ち絵・CGなし.zip");
  const D = gameData(out.dir);
  expect(D.omit.sort()).toEqual(["cg", "chara"]);
  expect(Object.keys(D.manifest).sort()).toEqual(["bell.wav", "road.png"]);
  const game = await context.newPage();
  const errors = []; game.on("pageerror", e => errors.push(e.message));
  const requested = []; game.on("request", r => requested.push(new URL(r.url()).pathname));
  await game.goto(out.url); await game.waitForTimeout(400);
  await game.click("#startBtn");
  await expect.poll(() => stageText(game)).toBe("「おはよう。」");
  await expect(game.locator("#stage .msg .name")).toHaveText("あかね"); // 名前は出す
  expect(await game.locator("#stage .chara").count()).toBe(0); // 立ち絵は出さない
  await game.click("#stage .msg", { force: true });
  await expect.poll(() => stageText(game)).toBe("「ふふ。」");
  expect(await game.locator("#stage .chara").count()).toBe(0);
  await game.click("#stage .msg", { force: true });
  await expect.poll(() => stageText(game)).toBe("「……」");
  // CG は黒い画面
  await expect.poll(() => game.evaluate(() => { const l = [...document.querySelectorAll("#stage .bgimg")].pop(); return l && l.style.backgroundImage; })).toContain("data:image/svg+xml");
  expect(requested.filter(p => p.includes("/assets/") && !/\.(png|wav)$/.test(p))).toEqual([]);
  expect(requested.filter(p => /akane|kiss/.test(p))).toEqual([]); // 外したファイルは読みに行かない
  expect(errors).toEqual([]);
  await page.click("#exportOmitBox summary");
  await page.check('#exportOmitList input[data-k="chara"]'); await page.check('#exportOmitList input[data-k="cg"]');
});
