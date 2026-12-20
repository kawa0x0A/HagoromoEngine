// エディタ上での動作（プレビュー・チェック・デバッグパネル・各機能）
const { test, expect } = require("@playwright/test");
const { openEditor, setSources, wav, png, media, dummyPng, framePng, addAssets, stageText, clickStage, advanceUntil,
  pressScreen, screenButtons, debugState } = require("./helpers");
const { SCREEN_SC, SCREEN_CFG, TIMER_SC, TIMER_CFG, GALLERY_SC, GALLERY_CFG } = require("./fixtures");

const choices = page => page.locator("#stage .choices button");
const varsOf = page => page.$$eval("#dbgVars [data-var]", is => Object.fromEntries(is.map(i => [i.dataset.var, i.value])));

test("サンプルが問題なく読み込まれ、両ルートで変数と条件分岐が働く", async ({ page }) => {
  const errors = await openEditor(page);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#dtab-debug");
  for (const [pick, endText] of [[0, "今日はありがと"], [1, "帰り道、なんとなくあかねのことを考えていた。"]]) {
    await page.click("#playTop");
    await advanceUntil(page, async () => (await choices(page).count()) > 0);
    await choices(page).nth(pick).click();
    await advanceUntil(page, async () => (await stageText(page)).includes(endText));
    expect(await stageText(page)).toContain(endText);
    expect((await varsOf(page))["好感度"]).toBe(pick === 0 ? "1" : "0");
  }
  expect(errors).toEqual([]);
});

test("チェック機能が書き間違いを知らせる", async ({ page }) => {
  await openEditor(page);
  await setSources(page, `# はじまり
@もし 謎 > 1
{未設定}だよ
@変数 3x = 1
@jump どこにもない
@画面 ない画面
@謎の命令`, "");
  const text = await page.innerText("#problems");
  for (const s of ["@ここまで（@endif）がありません", "変数「謎」に値を入れている行がありません", "{未設定} がそのまま表示されます",
    "「3x」は変数名に使えません", "飛び先のラベル「どこにもない」がありません", "画面「ない画面」が config.md の # 画面 にありません", "「@謎の命令」という命令はありません"]) {
    expect(text).toContain(s);
  }
});

test("デバッグパネル：遅い回線での素材待ち、ジャンプ、一瞬＋自動送りで最後まで", async ({ page }) => {
  const errors = await openEditor(page);
  await addAssets(page, [["road_morning.webp", dummyPng(300000)], ["akane_normal.webp", dummyPng(120000)], ["akane_smile.webp", dummyPng(110000)],
    ["mio_normal.webp", dummyPng(90000)], ["classroom_evening.webp", dummyPng(400000)]]);
  await page.click("#dtab-debug");
  await page.selectOption("#dbgNet", "3g");
  await page.click("#dbgClear");
  await page.waitForTimeout(800);
  expect(await debugState(page)).toContain("素材待ち");
  await expect(page.locator("#dbgAssets")).toContainText("読み込み中");
  await page.selectOption("#dbgNet", "none");
  await page.selectOption("#dbgLabel", "承諾"); await page.click("#dbgJump");
  // 3G のときに始まった読み込みが終わるまで待つ
  await expect.poll(() => debugState(page), { timeout: 15000 }).toContain("背景 通学路");
  const st = await debugState(page);
  expect(st).toContain("# 承諾"); expect(st).toContain("背景 通学路"); expect(st).toContain("BGM 日常");
  await page.click('#dbgSpeed button[data-k="0"]'); await page.check("#dbgAuto");
  await expect.poll(() => debugState(page), { timeout: 15000 }).toContain("おわり");
  expect(await debugState(page)).toContain("立ち絵 あかね（照・左）、みお（笑・右）");
  expect(await page.$$eval("#dbgLog li", ls => ls.map(l => l.innerText).join("\n"))).toContain("移動");
  expect(errors).toEqual([]);
});

test("遊びやすさ：履歴・隠す・既読スキップ・オート・共通変数", async ({ page }) => {
  await openEditor(page);
  await setSources(page, `# はじまり
@変数 共通.回数 += 1
一行目。
二行目。
三行目。
- A → A
- B → B
# A
Aの一行目。
Aの二行目。
@jump 終わり
# B
Bの一行目。
# 終わり
おしまい。`);
  await page.click("#playTop"); await page.waitForTimeout(300);
  await advanceUntil(page, async () => (await choices(page).count()) > 0);
  await choices(page).first().click(); await page.waitForTimeout(400);
  expect(await stageText(page)).toBe("Aの一行目。");
  await page.click('#stage .qm [data-qm="log"]');
  expect(await page.$$eval("#stage .bl-item p", ps => ps.map(x => x.textContent))).toEqual(["一行目。", "二行目。", "三行目。", "Aの一行目。"]);
  await page.click("#stage .bl-close");
  await page.click('#stage .qm [data-qm="hide"]');
  await expect(page.locator("#stage")).toHaveClass(/ui-hidden/);
  await clickStage(page);
  await expect(page.locator("#stage")).not.toHaveClass(/ui-hidden/);
  expect(await stageText(page)).toBe("Aの一行目。"); // 枠を戻すクリックでは進まない
  // 2周目：既読は飛ばして選択肢で止まり、未読の B では止まる
  await page.click("#playTop"); await page.waitForTimeout(300);
  await page.click('#stage .qm [data-qm="skip"]');
  await expect(choices(page)).toHaveCount(2, { timeout: 5000 });
  await choices(page).nth(1).click(); await page.waitForTimeout(300);
  await page.click('#stage .qm [data-qm="skip"]'); await page.waitForTimeout(600);
  expect(await stageText(page)).toBe("おしまい。");
  await expect(page.locator('#stage [data-qm="skip"]')).not.toHaveClass(/on/);
  // 共通.回数 は再生した回数だけ増え、途中からの状態の再現では増えない
  await page.click("#dtab-debug");
  expect((await varsOf(page))["共通.回数"]).toBe("2");
  expect((await varsOf(page))["通過.B"]).toBe("true");
});

test("ルビと縦書き、文末のクリック待ち", async ({ page }) => {
  await openEditor(page);
  await setSources(page, "あかね「今日は｜何曜日《なんようび》？　明日は土曜日《どようび》」", "# UI\n- 書字方向: 縦\n- クリック待ち位置: 文末\n# キャラクター\n## あかね\n- 色: #e8707e");
  await page.click("#playTop"); await page.waitForTimeout(300); await clickStage(page);
  expect(await page.$$eval("#stage .msg ruby", rs => rs.map(r => r.innerHTML))).toEqual(["何曜日<rt>なんようび</rt>", "土曜日<rt>どようび</rt>"]);
  expect(await page.$eval("#stage .msg", m => getComputedStyle(m).writingMode)).toBe("vertical-rl");
  await expect(page.locator("#stage .msg .text .next.inline")).toHaveCount(1);
});

test("レイヤー：配置・相対移動・親子・背景とキャラの変形・消去・途中からの再現", async ({ page }) => {
  const errors = await openEditor(page);
  await addAssets(page, [["cloud.png", framePng([20, 60, 40, 230], [120, 220, 160, 255])]]);
  await setSources(page, `# はじまり
@背景 通学路
@レイヤー 空 横=50 縦=50
@レイヤー 雲 雲 親=空 横=20 縦=20 透明度=0.8 合成=スクリーン
@レイヤー 星 星 重なり=奥 横=80 縦=30 拡大=0.5
あかね「レイヤーのテスト」
@レイヤー 雲 横+=40 時間=300
@レイヤー 空 回転=10 時間=200
@レイヤー あかね 縦+=5 拡大=1.1 時間=200
@レイヤー 背景 拡大=1.2 時間=200
二行目。
@レイヤー消去 雲 時間=100
@レイヤー消去 背景
三行目。`, "# キャラクター\n## あかね\n- 色: #e8707e\n# 画像\n- 雲: cloud.png");
  const layers = () => page.evaluate(() => {
    const st = document.querySelector("#stage");
    return { L: [...st.querySelectorAll(".lyr")].map(e => ({ parent: e.parentElement.className, left: e.style.left, tf: e.style.transform, blend: e.style.mixBlendMode })),
      chara: st.querySelector(".chara") ? st.querySelector(".chara").style.transform : "", bg: st.querySelector(".bglayer").style.transform, bgCount: st.querySelector(".bglayer").children.length };
  });
  await page.click("#playTop");
  await advanceUntil(page, async () => (await stageText(page)) === "二行目。");
  await page.waitForTimeout(300);
  let s = await layers();
  expect(s.bgCount).toBe(1);
  expect(s.L.find(l => l.parent === "layers-back").tf).toContain("scale(0.5)");
  expect(s.L.find(l => l.parent.includes("group") && l.blend === "screen").left).toBe("60%"); // 親に入ったまま右へ
  expect(s.L.find(l => l.parent === "layers-front").tf).toContain("rotate(10deg)");
  expect(s.chara).toContain("scale(1.1)"); expect(s.bg).toContain("scale(1.2)");
  await advanceUntil(page, async () => (await stageText(page)) === "三行目。");
  s = await layers();
  expect(s.L.length).toBe(2); expect(s.bg).toContain("scale(1)");
  await page.evaluate(() => { const t = document.querySelector("#src-scenario"); t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
  await page.click("#playCursor"); await page.waitForTimeout(500);
  const r = await layers();
  expect(r.L.length).toBe(2); expect(r.chara).toContain("scale(1.1)"); expect(r.bgCount).toBe(1);
  expect(errors).toEqual([]);
});

test("作業フォルダ：読み込み・自動保存・Ctrl+S・外部の変更の取り込み・空フォルダへの書き出し", async ({ page }) => {
  // メモリ上の擬似フォルダで showDirectoryPicker を置き換える
  await page.addInitScript(() => {
    const mkFile = (name, data, t) => ({ kind: "file", name, data, t: t || Date.now() });
    const mkDir = name => ({ kind: "dir", name, items: new Map() });
    const wrap = node => node.kind === "dir" ? {
      kind: "directory", name: node.name,
      async *entries() { for (const [n, c] of node.items) yield [n, wrap(c)]; },
      async getFileHandle(n, o) { let c = node.items.get(n); if (!c) { if (!(o && o.create)) throw new DOMException("nf", "NotFoundError"); c = mkFile(n, ""); node.items.set(n, c); } return wrap(c); },
      async queryPermission() { return "granted"; }, async requestPermission() { return "granted"; },
    } : {
      kind: "file", name: node.name,
      async getFile() { return new File([node.data], node.name, { lastModified: node.t }); },
      async createWritable() { let buf = ""; return { async write(x) { buf += x; }, async close() { node.data = buf; node.t = Date.now(); } }; },
    };
    const root = mkDir("MyNovel"), bg = mkDir("bg"), git = mkDir(".git");
    root.items.set("scenario.md", mkFile("scenario.md", "# はじまり\n@背景 通学路\nフォルダから読んだシナリオ。", 1000));
    root.items.set("config.md", mkFile("config.md", "# 設定\n- タイトル: フォルダ版\n# 背景\n- 通学路: bg/road.png", 1000));
    bg.items.set("road.png", mkFile("road.png", new Uint8Array([137, 80, 78, 71]), 1000)); root.items.set("bg", bg);
    git.items.set("HEAD", mkFile("HEAD", "ref", 1000)); root.items.set(".git", git);
    window.__fs = { root }; window.__empty = mkDir("Empty");
    let useEmpty = false; window.__useEmpty = () => { useEmpty = true; };
    window.showDirectoryPicker = async () => wrap(useEmpty ? window.__empty : root);
  });
  const errors = await openEditor(page);
  await page.click("#openFolder"); await page.waitForTimeout(800);
  await expect(page.locator("#projName")).toHaveText("MyNovel");
  await expect(page.locator("#assetCount")).toContainText("素材 1件"); // .git は数えない
  expect(await page.inputValue("#src-scenario")).toContain("フォルダから読んだシナリオ。");
  await page.evaluate(() => { const s = document.querySelector("#src-scenario"); s.value += "\n追加した行。"; s.dispatchEvent(new Event("input")); });
  await expect(page.locator("#projStatus")).toHaveText("未保存");
  await expect.poll(() => page.evaluate(() => window.__fs.root.items.get("scenario.md").data.endsWith("追加した行。"))).toBe(true);
  await page.evaluate(() => { const c = document.querySelector("#src-config"); c.value += "\n- 先読み: 2"; c.dispatchEvent(new Event("input")); });
  await page.keyboard.press("Control+s");
  await expect.poll(() => page.evaluate(() => window.__fs.root.items.get("config.md").data.includes("先読み: 2"))).toBe(true);
  await page.evaluate(() => { const f = window.__fs.root.items.get("scenario.md"); f.data = "# はじまり\nVS Code で書き換えた。"; f.t = Date.now() + 5000; });
  await expect.poll(() => page.inputValue("#src-scenario"), { timeout: 6000 }).toBe("# はじまり\nVS Code で書き換えた。");
  await page.evaluate(() => window.__useEmpty()); await page.click("#openFolder"); await page.waitForTimeout(600);
  expect(await page.evaluate(() => [...window.__empty.items.keys()].sort())).toEqual(["config.md", "scenario.md"]);
  await page.click("#closeFolder"); await expect(page.locator("#projChip")).toBeHidden();
  expect(errors).toEqual([]);
});

test("画面定義：タイトル・マップ・画面の切り替えと戻る・クリア後の解放・記録から再現", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors = await openEditor(page);
  await addAssets(page, [["map.png", framePng([30, 20, 60, 220], [240, 200, 90, 255])], ["glow.png", framePng([60, 140, 90, 240], [255, 255, 255, 255])]]);
  await setSources(page, SCREEN_SC, SCREEN_CFG);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  const toMap = async () => {
    await page.click("#playTop"); await page.waitForTimeout(400);
    expect(await screenButtons(page)).toContain("はじめる");
    await pressScreen(page, "はじめる"); await page.waitForTimeout(300);
    await advanceUntil(page, async () => (await page.locator("#stage .screen").count()) > 0, { max: 6 });
  };
  await toMap();
  expect(await screenButtons(page)).toEqual(["学校", "別の画面", "やめる"]);
  await page.locator("#stage .scr-area").hover();
  await expect.poll(() => page.$eval("#stage .scr-area .on", e => getComputedStyle(e).opacity)).toBe("1");
  await pressScreen(page, "学校"); await page.waitForTimeout(400);
  expect(await stageText(page)).toBe("学校に着いた。");
  await page.click("#dtab-debug"); await page.click("#dbgReplayBox summary"); await page.click("#dbgReport");
  const record = await page.inputValue("#dbgReplayText");
  // 地図 → 確認 → 地図 と行き来しても、「戻る」で画面を閉じて次の行へ
  await toMap();
  await pressScreen(page, "別の画面"); await page.waitForTimeout(200);
  expect(await screenButtons(page)).toEqual(["地図へ"]);
  await pressScreen(page, "地図へ"); await page.waitForTimeout(200);
  await pressScreen(page, "やめる"); await page.waitForTimeout(400);
  expect(await stageText(page)).toBe("戻ってきた。");
  await advanceUntil(page, async () => (await stageText(page)) === "おしまい。");
  await page.click("#playTop"); await page.waitForTimeout(500);
  expect(await screenButtons(page)).toEqual(["はじめる", "おまけ"]);
  await page.fill("#dbgReplayText", record); await page.click("#dbgReplay"); await page.waitForTimeout(1200);
  expect(await stageText(page)).toBe("学校に着いた。");
  expect(errors).toEqual([]);
});

test("タイマー・回想・フローチャート", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors = await openEditor(page);
  await setSources(page, TIMER_SC, TIMER_CFG);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  // 放置すると時間切れ
  await page.click("#playTop"); await page.waitForTimeout(400); await pressScreen(page, "はじめる");
  await expect(page.locator("#stage .timerbar")).toHaveCount(1);
  await expect.poll(() => stageText(page), { timeout: 5000 }).toBe("何も言えなかった。");
  await expect(page.locator("#stage .timerbar")).toHaveCount(0);
  await page.click("#dtab-debug"); await page.click("#dbgReplayBox summary"); await page.click("#dbgReport");
  const record = await page.inputValue("#dbgReplayText");
  // 選べばタイマーは止まる
  await page.click("#playTop"); await page.waitForTimeout(400); await pressScreen(page, "はじめる"); await page.waitForTimeout(200);
  await advanceUntil(page, async () => (await choices(page).count()) > 0, { max: 5 });
  await choices(page).first().click(); await page.waitForTimeout(1800);
  expect(await stageText(page)).toBe("告白した。");
  // 回想：解放され、何もない状態から再生し、@回想終わり で一覧に戻る
  await page.click("#playTop"); await page.waitForTimeout(400);
  await page.evaluate(() => player.setVar("通過.結末", true)); // 回想は通ったことのあるラベルにしか進まない
  await pressScreen(page, "回想"); await page.waitForTimeout(200);
  expect(await screenButtons(page)).toEqual(["告白", "戻る"]);
  await pressScreen(page, "告白"); await page.waitForTimeout(400);
  expect(await stageText(page)).toBe("告白した。");
  await advanceUntil(page, async () => (await page.locator("#stage .screen").count()) > 0, { max: 8 });
  expect(await screenButtons(page)).toEqual(["告白", "戻る"]);
  await pressScreen(page, "戻る"); await page.waitForTimeout(200);
  expect(await screenButtons(page)).toEqual(["はじめる", "回想", "流れ"]);
  // フローチャート：通過したラベルは名前、まだのラベルは ？？？。押すとそこから再開
  await pressScreen(page, "流れ"); await page.waitForTimeout(300);
  expect(await page.$$eval("#stage .flow-node", gs => gs.map(g => (g.classList.contains("on") ? "●" : "○") + g.textContent))).toEqual(["●はじまり", "●告白", "○？？？", "●黙る", "●結末"]);
  await page.evaluate(() => [...document.querySelectorAll("#stage .flow-node.on")].find(g => g.textContent === "告白").dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await page.waitForTimeout(400);
  expect(await stageText(page)).toBe("告白した。");
  // 時間切れも記録から再現できる
  await page.fill("#dbgReplayText", record); await page.click("#dbgReplay"); await page.waitForTimeout(1200);
  expect(await stageText(page)).toBe("何も言えなかった。");
  expect(errors).toEqual([]);
});

test("設定画面：開いている間は進まず、文字の速さと音量が反映されてブラウザに残る", async ({ page }) => {
  const errors = await openEditor(page);
  await setSources(page, "最初の行です。\n二行目の、少し長めの文章です。ここまで一瞬で出るはず。", "# 設定\n- タイトル: 設定テスト\n- 文字速度: 120");
  await page.click("#playTop"); await page.waitForTimeout(300);
  await page.click('#stage .qm [data-qm="settings"]');
  const panel = page.locator("#stage .settings");
  await expect(panel).toBeVisible();
  await page.locator('#stage .settings input[aria-label="文字の速さ"]').fill("100");
  await page.locator('#stage .settings input[aria-label="BGM"]').fill("30");
  await expect(page.locator("#stage .set-sample")).toHaveText("文字はこの速さで表示されます。");
  await page.click("#stage .msg", { force: true }); // 設定画面の外をクリックしても進まない
  expect(await stageText(page)).not.toContain("二行目");
  await page.click("#stage .set-close"); await expect(panel).toHaveCount(0);
  await advanceUntil(page, async () => (await stageText(page)).startsWith("二行目"), { max: 3 });
  expect(await stageText(page)).toBe("二行目の、少し長めの文章です。ここまで一瞬で出るはず。"); // 文字の速さ最大で一瞬
  // 読み直しても残る
  await page.reload(); await expect(page.locator("#stage .msg")).toBeAttached(); await page.waitForTimeout(500);
  await page.click('#stage .qm [data-qm="settings"]');
  expect(await page.inputValue('#stage .settings input[aria-label="BGM"]')).toBe("30");
  expect(await page.inputValue('#stage .settings input[aria-label="文字の速さ"]')).toBe("100");
  expect(errors).toEqual([]);
});

test("設定画面：画面定義のスライダーと「設定」ボタン", async ({ page }) => {
  const errors = await openEditor(page);
  await setSources(page, "本編。", `# 画面
## タイトル
- ボタン: はじめる 横=50 縦=40 → 開始
- ボタン: 設定 横=50 縦=55 → 設定
- スライダー: 効果音 横=50 縦=75 幅=50`);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#playTop"); await page.waitForTimeout(400);
  await expect(page.locator('#stage .screen .scr-slider input[aria-label="効果音"]')).toHaveCount(1);
  await pressScreen(page, "設定");
  await expect(page.locator("#stage .settings")).toBeVisible();
  await page.click("#stage .set-close");
  expect(await screenButtons(page)).toEqual(["はじめる", "設定"]); // 閉じると同じ画面に戻る
  expect(errors).toEqual([]);
});

test("CG ギャラリー：見た CG だけが解放され、差分を全画面で送れる", async ({ page }) => {
  const errors = await openEditor(page);
  await addAssets(page, [["sunset.png", framePng([200, 120, 60, 255], [255, 220, 150, 255])], ["c1.png", framePng([60, 60, 160, 255], [200, 200, 255, 255])],
    ["c2.png", framePng([160, 60, 120, 255], [255, 200, 230, 255])], ["secret.png", framePng([20, 20, 20, 255], [90, 90, 90, 255])]]);
  await setSources(page, GALLERY_SC, GALLERY_CFG);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  const cells = () => page.$$eval("#stage .gal-cell", cs => cs.map(c => c.classList.contains("locked") ? "？" : (c.getAttribute("aria-label") + (c.querySelector(".gal-count") ? " " + c.querySelector(".gal-count").textContent : ""))));
  await page.click("#playTop"); await page.waitForTimeout(500);
  expect(await cells()).toEqual(["？", "？", "？"]);
  await pressScreen(page, "はじめる");
  await advanceUntil(page, async () => (await stageText(page)) === "おしまい。");
  await page.click("#playTop"); await page.waitForTimeout(500);
  expect(await cells()).toEqual(["夕焼け", "告白 1/2", "？"]);
  await page.click('#stage .gal-cell[aria-label="告白"]');
  const view = page.locator("#stage .gal-view");
  await expect(view).toBeVisible();
  expect(await view.evaluate(v => v.style.backgroundImage)).toContain("blob:");
  await view.click(); // 見た差分は1枚なので、送ると一覧に戻る
  await expect(view).toHaveCount(0);
  await page.click('#stage .gal-cell[aria-label="夕焼け"]');
  await page.keyboard.press("Escape");
  await expect(view).toHaveCount(0);
  await page.click("#dtab-debug");
  const vars = await page.$$eval("#dbgVars [data-var]", is => Object.fromEntries(is.map(i => [i.dataset.var, i.value])));
  expect(vars["見た.夕焼け"]).toBe("true"); expect(vars["見た.告白"]).toBe("true"); expect(vars["見た.告白_笑顔"] || "").toBe(""); // 見た. は選択式（見ていなければ未設定）
  expect(errors).toEqual([]);
});

test("ボイス：ID を振る・収録台本・次の行で止める・聞き直し・音量・オートはボイスを待つ", async ({ page }) => {
  const errors = await openEditor(page);
  await setSources(page, "あかね「おはよう。」\nあかね「今日もいい天気。」\n地の文です。\nみお「うん。」\nあかね「またね。」[v 009]",
    "# ボイス\n- 形式: wav\n- BGMを下げる: 0.5");
  await page.click("#tab-assets");
  await expect(page.locator("#voiceInfo")).toContainText("台詞 4行のうち、ボイスあり 1行");
  await page.click("#voiceAssign");
  // キャラごとに、すでにある番号の続きから振る（地の文には振らない）
  expect(await page.inputValue("#src-scenario")).toBe("あかね「おはよう。」[v 010]\nあかね「今日もいい天気。」[v 011]\n地の文です。\nみお「うん。」[v 001]\nあかね「またね。」[v 009]");
  await page.waitForTimeout(700);
  await addAssets(page, [["010.wav", wav(1500), "audio/wav"], ["011.wav", wav(300), "audio/wav"]]);
  await page.click("#tab-assets");
  await expect(page.locator("#voiceInfo")).toContainText("ボイスあり 4行・ファイルがない 2行");
  // 収録を始めると、抜けているファイルを知らせる
  await expect(page.locator("#problems")).toContainText("voice/あかね/009.wav");
  // 収録台本（BOM 付き CSV）
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#voiceScript")]);
  const csv = require("fs").readFileSync(await dl.path(), "utf8");
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv.slice(1).split("\r\n")).toEqual(["キャラ,ID,ファイル,台詞,行,ファイル",
    "あかね,010,voice/あかね/010.wav,「おはよう。」,1,あり", "あかね,011,voice/あかね/011.wav,「今日もいい天気。」,2,あり",
    "みお,001,voice/みお/001.wav,「うん。」,4,なし", "あかね,009,voice/あかね/009.wav,「またね。」,5,なし"]);

  await page.evaluate(() => { window.__voices = []; player.on(e => { if (e.type === "voice") window.__voices.push(e.path); }); });
  await page.click("#playTop");
  await expect.poll(() => page.evaluate(() => player.voiceEl && !player.voiceEl.paused)).toBe(true);
  expect(await page.evaluate(() => player.voiceEl.volume)).toBe(1);
  await expect(page.locator('#stage .qm [data-qm="voice"]')).toBeVisible();
  // 次の行に進むと止まる。地の文ではボイスなし・「もう一度」も出さない
  await advanceUntil(page, async () => (await stageText(page)).includes("いい天気"), { max: 4 });
  expect(await page.evaluate(() => window.__voices)).toEqual(["voice/あかね/010.wav", "voice/あかね/011.wav"]);
  await advanceUntil(page, async () => (await stageText(page)) === "地の文です。", { max: 4 });
  expect(await page.evaluate(() => player.voiceEl)).toBe(null);
  await expect(page.locator('#stage .qm [data-qm="voice"]')).toBeHidden();
  // 履歴の ▶ で聞き直す
  await page.click('#stage .qm [data-qm="log"]');
  await expect(page.locator("#stage .bl-voice")).toHaveCount(2);
  await page.locator("#stage .bl-voice").first().click();
  await expect.poll(() => page.evaluate(() => window.__voices.at(-1))).toBe("voice/あかね/010.wav");
  await page.keyboard.press("Escape");
  // 設定：ボイス全体とキャラごとの音量
  await page.click('#stage .qm [data-qm="settings"]');
  await expect(page.locator('#stage .settings .set-sub input')).toHaveCount(2);
  await page.locator('#stage .settings input[aria-label="ボイス"]').fill("50");
  await page.locator('#stage .settings input[aria-label="あかね"]').fill("50");
  await page.click("#stage .set-close");
  await page.click("#playTop");
  await expect.poll(() => page.evaluate(() => player.voiceEl && player.voiceEl.volume)).toBe(0.25);
  // オートはボイス（1.5秒）が終わるまで進まない
  await page.click('#stage .qm [data-qm="auto"]');
  await page.waitForTimeout(900);
  expect(await stageText(page)).toContain("おはよう");
  await expect.poll(() => stageText(page), { timeout: 5000 }).toContain("いい天気");
  expect(errors).toEqual([]);
});

test("書く人の補助：入力補完・コメント・検索と置換・構成・原稿のチェック", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "# はじまり\n@背景 通学路\nあかね「おはよう」\n- 行く → 行く\n# 行く\nおしまい。\n@終了\n# 孤立\n誰も来ない。",
    "# キャラクター\n## あかね\n### 表情\n- 通常: a.png\n- 笑: b.png\n# 背景\n- 通学路: road.png\n- 教室: room.png");
  // たどり着けないラベル
  await expect(page.locator("#problems")).toContainText("ラベル「孤立」には、どこからもたどり着けません");
  const ta = page.locator("#src-scenario");
  const val = () => ta.inputValue();
  const items = () => page.$$eval(".ac:not([hidden]) .ac-item b", bs => bs.map(b => b.textContent));
  await ta.focus(); await page.keyboard.press("Control+End");
  // 命令の名前 → 引数（背景の名前）
  await page.keyboard.type("\n@背");
  expect(await items()).toEqual(["背景"]);
  await page.keyboard.press("Enter");
  expect(await items()).toEqual(["通学路", "教室", "時間="]); // 名前のあとに、その命令の「項目=」も並べる
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
  expect((await val()).endsWith("\n@背景 教室")).toBe(true);
  // 話す人の名前 → 「」の中にカーソル
  await page.keyboard.press("Enter"); await page.keyboard.type("あ");
  expect(await items()).toEqual(["あかね", "あかね(通常)", "あかね(笑)"]); // 名前のあとに、表情つきの候補も並べる
  // 候補は、打っている行のすぐ下に出す（エディタの欄を基準に位置を決める）
  const [acBox, lineBox] = await Promise.all([page.locator(".ac:not([hidden])").boundingBox(), page.evaluate(() => {
    const t = document.querySelector("#src-scenario"), n = t.value.slice(0, t.selectionStart).split("\n").length;
    const r = document.querySelectorAll("#ed-scenario pre:not(.marks) .ln")[n - 1].getBoundingClientRect(); return { top: r.top, bottom: r.bottom };
  })]);
  expect(acBox.y).toBeGreaterThanOrEqual(lineBox.bottom - 2);
  expect(acBox.y).toBeLessThan(lineBox.bottom + 12);
  // 表情つきの候補を選ぶと、かっこと「」まで入る
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
  await page.keyboard.type("ふふん");
  expect((await val()).endsWith("\nあかね(笑)「ふふん」")).toBe(true);
  await page.keyboard.press("End"); await page.keyboard.type("\nあ");
  await page.keyboard.press("Tab"); await page.keyboard.type("やあ");
  expect((await val()).endsWith("\nあかね「やあ」")).toBe(true);
  // 表情
  await page.keyboard.press("End"); await page.keyboard.type("\nあかね(");
  expect(await items()).toEqual(["通常", "笑"]);
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter"); await page.keyboard.type("ふふ");
  expect((await val()).endsWith("\nあかね(笑)「ふふ」")).toBe(true);
  // 選択肢の行き先
  await page.keyboard.press("End"); await page.keyboard.type("\n- 戻る → 孤");
  expect(await items()).toEqual(["孤立"]);
  await page.keyboard.press("Enter");
  expect((await val()).endsWith("\n- 戻る → 孤立")).toBe(true);
  // Esc で閉じれば、Enter はふつうの改行
  await page.keyboard.type("\nあ"); await page.keyboard.press("Escape"); await page.keyboard.press("Enter");
  expect((await val()).endsWith("\nあ\n")).toBe(true);
  await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace");
  // Ctrl+/ でコメントにする・戻す
  await page.keyboard.press("Control+/");
  expect((await val()).endsWith("\n// - 戻る → 孤立")).toBe(true);
  await page.keyboard.press("Control+/");
  expect((await val()).endsWith("\n- 戻る → 孤立")).toBe(true);
  // 「孤立」の中から自分へ戻る選択肢を足しても、たどり着けないまま
  await expect(page.locator("#problems")).toContainText("ラベル「孤立」には、どこからもたどり着けません");

  // 検索と置換（元に戻すで戻せる）
  await page.keyboard.press("Control+f");
  await expect(page.locator("#findBar")).toBeVisible();
  await page.locator("#findQ").fill("あかね");
  await expect(page.locator("#findCount")).toHaveText(/\d \/ 4/);
  await expect(page.locator("#ed-scenario .marks mark")).toHaveCount(4);
  await page.locator("#findR").fill("アカネ");
  await page.click("#findRepAll");
  expect((await val()).match(/アカネ/g).length).toBe(4);
  await expect(page.locator("#findCount")).toHaveText("見つかりません");
  await ta.focus(); await page.keyboard.press("Control+z");
  expect((await val()).match(/あかね/g).length).toBe(4);
  await page.click("#findClose");
  await expect(page.locator("#ed-scenario .marks")).toHaveCount(0);

  // かっこの閉じ忘れ
  await page.keyboard.press("Control+End"); await page.keyboard.type("\nあかね「閉じ忘れ"); await page.keyboard.press("Escape");
  await expect(page.locator("#problems")).toContainText("「」の数が合っていません（「 1つ・」 0つ）");
  // 構成：分量・行き先・キャラごとの台詞
  await page.click("#tab-outline");
  const box = page.locator("#ed-outline");
  await expect(box.locator(".stats")).toContainText("たどり着けないラベル1");
  expect(await box.locator(".otable tr").nth(1).innerText()).toMatch(/はじまり\s+\d+\s+1\s+選択肢 1\s*行く/);
  await expect(box).toContainText("あかね");
  await box.locator(".otable .lbl", { hasText: "孤立" }).first().click();
  await expect(page.locator("#ed-scenario")).toBeVisible();
  expect(errors).toEqual([]);
});

test("立ち絵の重ね合わせ：体＋顔、顔だけの切り替え、服装の引き継ぎ、ドラッグで位置合わせ", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await addAssets(page, [["uniform.png", png(200, 400, () => [60, 80, 160, 255])], ["casual.png", png(200, 400, () => [160, 120, 60, 255])],
    ["face_n.png", png(40, 40, () => [250, 220, 200, 255])], ["face_s.png", png(40, 40, () => [255, 180, 180, 255])]]);
  await setSources(page, "@キャラ あかね\nあかね「制服、通常」\nあかね(笑)「制服、笑」\n@キャラ あかね 私服\nあかね「私服」\n@退場 あかね\n@キャラ あかね\nあかね「まだ私服」",
    "# キャラクター\n## あかね\n- 顔の位置: 横=80 縦=40\n### 服装\n- 制服: uniform.png\n- 私服: casual.png 横=60 縦=50\n### 表情\n- 通常: face_n.png\n- 笑: face_s.png");
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  const look = () => page.evaluate(() => {
    const el = document.querySelector("#stage .chara"); if (!el) return null;
    const b = el.querySelector("img.body"), f = [...el.querySelectorAll("img.face")];
    // 画像は真ん中の色で見分ける
    const name = img => { const c = document.createElement("canvas"); c.width = c.height = 1; const g = c.getContext("2d"); g.drawImage(img, img.naturalWidth / 2, img.naturalHeight / 2, 1, 1, 0, 0, 1, 1);
      return { "60,80,160": "uniform.png", "160,120,60": "casual.png", "250,220,200": "face_n.png", "255,180,180": "face_s.png" }[[...g.getImageData(0, 0, 1, 1).data.slice(0, 3)].join(",")]; };
    return { body: name(b), faces: f.map(name), pos: f.length ? [f.at(-1).style.left, f.at(-1).style.top, f.at(-1).style.width] : null };
  });
  await page.click("#playTop");
  await expect.poll(look).toEqual({ body: "uniform.png", faces: ["face_n.png"], pos: ["40%", "10%", "20%"] });
  await advanceUntil(page, async () => (await stageText(page)).includes("制服、笑"), { max: 4 });
  await expect.poll(look).toEqual({ body: "uniform.png", faces: ["face_s.png"], pos: ["40%", "10%", "20%"] }); // 顔だけ替わり、古い顔は消える
  await advanceUntil(page, async () => (await stageText(page)).includes("私服"), { max: 4 });
  await expect.poll(look).toEqual({ body: "casual.png", faces: ["face_s.png"], pos: ["30%", "12.5%", "20%"] }); // 服装ごとの位置。表情は前のまま
  await advanceUntil(page, async () => (await stageText(page)).includes("まだ私服"), { max: 4 });
  await expect.poll(look).toEqual({ body: "casual.png", faces: ["face_n.png"], pos: ["30%", "12.5%", "20%"] }); // 退場しても服装はそのまま
  expect(await page.evaluate(() => player.snapshot().charas)).toEqual([{ name: "あかね", face: "通常", pos: "center", costume: "私服" }]);

  // 素材タブ：見本の顔をドラッグすると config.md の位置が変わる（表示 360px ＝ 実際 400px）
  await page.click("#tab-assets");
  const view = page.locator('#partsInfo .parts[data-char="あかね"]');
  await expect(view.locator(".parts-xy")).toHaveText("横 80・縦 40");
  await expect(view).toContainText("表情ごとに1枚絵にすると");
  const drag = async (dx, dy) => {
    await view.locator("img.face").scrollIntoViewIfNeeded(); const b = await view.locator("img.face").boundingBox();
    await page.mouse.move(b.x + 5, b.y + 5); await page.mouse.down();
    await page.mouse.move(b.x + 5 + dx / 2, b.y + 5 + dy / 2); await page.mouse.move(b.x + 5 + dx, b.y + 5 + dy); await page.mouse.up();
  };
  await drag(18, -9);
  await expect.poll(() => page.inputValue("#src-config")).toContain("- 顔の位置: 横=100 縦=30");
  await view.locator('select[data-k="costume"]').selectOption("私服");
  await expect(view.locator(".parts-xy")).toHaveText("横 60・縦 50");
  await view.locator("img.face").focus(); await page.keyboard.press("Shift+ArrowRight"); await page.keyboard.press("ArrowDown");
  await expect.poll(() => page.inputValue("#src-config")).toContain("- 私服: casual.png 横=70 縦=51");
  expect(errors).toEqual([]);
});

test("表情差分ツールの重ね方：manifest.json から登録、下地→表情→前髪→復元、表情ごとの位置", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  const W = 200, H = 400, clear = [0, 0, 0, 0];
  const manifest = { format: "hagoromo-diff", version: 2, width: W, height: H, base: "base.png",
    layers: { mode: "seethrough", under: "layers/under.png", over: ["layers/front_hair.png", "layers/restore.png"] },
    expressions: [
      { name: "smile", full: "expressions/smile.png", part: { file: "parts/expression_smile.png", x: 70, y: 50, w: 40, h: 40 } },
      { name: "neutral", original: true, full: "expressions/neutral.png", part: { file: "parts/expression_neutral.png", x: 80, y: 40, w: 40, h: 40 } }],
    outfits: [{ name: "casual", full: "outfits/casual.png", under: "outfits/under/casual.png" }], combinations: [] };
  await addAssets(page, [["under.png", png(W, H, () => [60, 80, 160, 255])], ["casual.png", png(W, H, () => [160, 120, 60, 255])],
    ["front_hair.png", png(W, H, (x, y) => y < 20 ? [20, 20, 20, 255] : clear)], ["restore.png", png(W, H, (x, y) => y >= H - 10 ? [200, 200, 0, 255] : clear)],
    ["expression_neutral.png", png(40, 40, () => [250, 220, 200, 255])], ["expression_smile.png", png(40, 40, () => [255, 180, 180, 255])],
    ["manifest.json", Buffer.from(JSON.stringify(manifest)), "application/json"]]);
  await setSources(page, "@キャラ あかね\nあかね「通常」\nあかね(smile)「笑」\n@キャラ あかね casual\nあかね「私服」",
    "# 設定\n- タイトル: てすと\n\n# キャラクター\n\n## あかね\n- 色: #e8707e\n- 体: old.png\n### 表情\n- 通常: old_face.png\n\n# 背景\n");
  // 素材タブで manifest.json から登録（同じ名前のキャラは置き換え、色の行は残す）
  await page.click("#tab-assets");
  const imp = page.locator("#diffImport .diff-imp");
  await expect(imp).toContainText("See-through レイヤー・表情 2・衣装 1");
  await expect(imp).toContainText("フォルダ名のない場所に読み込まれています");
  await imp.locator(".diff-name").fill("あかね");
  await expect(imp.locator(".diff-reg")).toHaveText("「あかね」を置き換える");
  await imp.locator(".diff-reg").click();
  await expect.poll(() => page.inputValue("#src-config")).toBe("# 設定\n- タイトル: てすと\n\n# キャラクター\n\n## あかね\n- 色: #e8707e\n- 下地: under.png\n- 前髪: front_hair.png\n- 復元: restore.png\n"
    + "### 服装\n- casual: casual.png\n### 表情\n- neutral: expression_neutral.png 横=80 縦=40\n- smile: expression_smile.png 横=70 縦=50\n\n# 背景\n"); // 読み込んだファイルのパスで書く
  await page.waitForTimeout(700);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  // 見本：前髪・復元も重ね、表情ごとの位置を使う。ドラッグするとその表情の行が変わる
  const view = page.locator('#partsInfo .parts[data-char="あかね"]');
  await expect(view.locator("img.over")).toHaveCount(2);
  await expect(view.locator(".parts-xy")).toHaveText("横 80・縦 40");
  await view.locator('select[data-k="face"]').selectOption("smile");
  await expect(view.locator(".parts-xy")).toHaveText("横 70・縦 50");
  await view.locator("img.face").focus(); await page.keyboard.press("ArrowRight");
  await expect.poll(() => page.inputValue("#src-config")).toContain("- smile: expression_smile.png 横=71 縦=50");
  expect(await page.inputValue("#src-config")).toContain("- neutral: expression_neutral.png 横=80 縦=40");

  // 画面：下地 → 表情 → 前髪 → 復元 の順に重なる
  const look = () => page.evaluate(() => {
    const el = document.querySelector("#stage .chara"); if (!el) return null;
    const name = img => { const c = document.createElement("canvas"); c.width = c.height = 1; const g = c.getContext("2d"); g.drawImage(img, img.naturalWidth / 2, img.naturalHeight / 2, 1, 1, 0, 0, 1, 1);
      const k = [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)].join(",");
      if (img.naturalHeight === 400 && k === "0,0,0") { const c2 = document.createElement("canvas"); c2.width = c2.height = 1; const g2 = c2.getContext("2d"); g2.drawImage(img, 100, 5, 1, 1, 0, 0, 1, 1); return g2.getImageData(0, 0, 1, 1).data[3] ? "front_hair" : "restore"; }
      return { "60,80,160": "under", "160,120,60": "casual", "250,220,200": "neutral", "255,180,180": "smile" }[k] || k; };
    const imgs = [...el.querySelectorAll("img")].filter(i => !i.hidden && i.style.display !== "none");
    const f = el.querySelector("img.face");
    return { order: imgs.map(name), pos: f ? [f.style.left, f.style.top] : null };
  });
  await page.click("#playTop");
  await expect.poll(look).toEqual({ order: ["under", "neutral", "front_hair", "restore"], pos: ["40%", "10%"] });
  await advanceUntil(page, async () => (await stageText(page)).includes("笑"), { max: 4 });
  await expect.poll(look).toEqual({ order: ["under", "smile", "front_hair", "restore"], pos: ["35.5%", "12.5%"] });
  await advanceUntil(page, async () => (await stageText(page)).includes("私服"), { max: 4 });
  await expect.poll(look).toEqual({ order: ["casual", "smile", "front_hair", "restore"], pos: ["35.5%", "12.5%"] });
  expect(errors).toEqual([]);
});

test("表情差分ツールの出力フォルダを1キャラずつ読み込んでも、ファイルがぶつからず顔の位置がずれない", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  const mk = (dir, W, H, fx, fy, fs, col) => {
    const m = { format: "hagoromo-diff", version: 2, width: W, height: H, base: "base.png",
      layers: { mode: "seethrough", under: "layers/under.png", over: ["layers/front_hair.png", "layers/restore.png"] },
      expressions: [{ name: "neutral", original: true, part: { file: "parts/expression_neutral.png", x: fx, y: fy, w: fs, h: fs } }], outfits: [] };
    return [[dir + "/manifest.json", Buffer.from(JSON.stringify(m))], [dir + "/layers/under.png", png(W, H, () => col)],
      [dir + "/layers/front_hair.png", png(W, H, () => [0, 0, 0, 0])], [dir + "/layers/restore.png", png(W, H, () => [0, 0, 0, 0])],
      [dir + "/parts/expression_neutral.png", png(fs, fs, () => [250, 0, 0, 255])]];
  };
  await setSources(page, "@キャラ あかね\n@キャラ みお\nふたり", "# キャラクター\n");
  await page.click("#tab-assets");
  // 「フォルダを読み込む」で出力フォルダを直接選んだのと同じ（webkitRelativePath がフォルダ名から始まる）
  const load = files => page.evaluate(fs => addAssets(fs.map(([p, b]) => { const f = new File([new Uint8Array(b)], p.split("/").pop()); Object.defineProperty(f, "webkitRelativePath", { value: p }); return f; })), files.map(([p, b]) => [p, [...b]]));
  for (const [n, f] of [["あかね", mk("20261213_akane", 200, 400, 80, 40, 40, [60, 80, 160, 255])], ["みお", mk("20261213_mio", 300, 500, 120, 60, 60, [160, 120, 60, 255])]]) {
    await load(f);
    const row = page.locator("#diffImport .diff-imp").last();
    await expect(row).not.toContainText("フォルダ名のない場所");
    await row.locator(".diff-name").fill(n); await row.locator(".diff-reg").click();
    await expect.poll(() => page.inputValue("#src-config")).toContain(`## ${n}`);
  }
  const conf = await page.inputValue("#src-config");
  expect(conf).toContain("- 下地: 20261213_akane/layers/under.png");
  expect(conf).toContain("- neutral: 20261213_mio/parts/expression_neutral.png 横=120 縦=60");
  await page.waitForTimeout(700);
  const face = n => page.locator(`#partsInfo .parts[data-char="${n}"] img.face`).evaluate(f => [f.style.left, f.style.top, f.style.width]);
  await expect.poll(() => face("あかね")).toEqual(["40%", "10%", "20%"]);
  await expect.poll(() => face("みお")).toEqual(["40%", "12%", "20%"]);
  await page.click("#playTop");
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll("#stage .chara")].map(el => { const f = el.querySelector("img.face"); return [el.querySelector("img.body").naturalWidth, f.style.left, f.style.top]; })))
    .toEqual([[200, "40%", "10%"], [300, "40%", "12%"]]);
  // 以前の読み込み方で、2人が同じファイルを指している config.md には注意を出す
  await setSources(page, null, conf.replace(/20261213_(akane|mio)\//g, ""));
  await expect(page.locator("#problems")).toContainText("みおの前髪があかねと同じファイルです");
  expect(errors).toEqual([]);
});

test("表情差分ツールの出力をフォルダ分けせずにまとめた場合も、読み込んだファイルのパスで登録し、どれか決められないパスは知らせる", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  const mk = (dir, W, H, fx, fy, fs, col) => {
    const m = { format: "hagoromo-diff", version: 2, width: W, height: H, base: "base.png", source: dir,
      layers: { mode: "seethrough", under: "layers/under.png", over: ["layers/front_hair.png", "layers/restore.png"] },
      expressions: [{ name: "neutral", original: true, part: { file: "parts/expression_neutral.png", x: fx, y: fy, w: fs, h: fs } },
        { name: "laugh", part: { file: "parts/expression_laugh.png", x: fx, y: fy, w: fs, h: fs } }], outfits: [] };
    // layers/・parts/ を作らず、キャラのフォルダに全部入れる。laugh は入れ忘れ
    return [[dir + "/manifest.json", Buffer.from(JSON.stringify(m))], [dir + "/under.png", png(W, H, () => col)],
      [dir + "/front_hair.png", png(W, H, () => [0, 0, 0, 0])], [dir + "/restore.png", png(W, H, () => [0, 0, 0, 0])],
      [dir + "/expression_neutral.png", png(fs, fs, () => [250, 0, 0, 255])]];
  };
  // 親のフォルダ（chara）を「フォルダを読み込む」で読み込んだのと同じ
  const files = [...mk("akane", 200, 400, 80, 40, 40, [60, 80, 160, 255]), ...mk("mio", 300, 500, 120, 60, 60, [160, 120, 60, 255])].map(([p, b]) => ["chara/" + p, b]);
  await page.evaluate(fs => addAssets(fs.map(([p, b]) => { const f = new File([new Uint8Array(b)], p.split("/").pop()); Object.defineProperty(f, "webkitRelativePath", { value: p }); return f; })), files.map(([p, b]) => [p, [...b]]));
  // 以前のやり方で登録した、フォルダ名のないパス：どの under.png か決められない
  await setSources(page, "@キャラ あかね\n@キャラ みお\nふたり", "# キャラクター\n\n## あかね\n- 色: #e8707e\n- 下地: layers/under.png\n### 表情\n- neutral: parts/expression_neutral.png 横=80 縦=40\n");
  await expect(page.locator("#problems")).toContainText("「layers/under.png」というファイルはなく、同じ名前のファイルが 2つ");
  await page.click("#tab-assets");
  await expect(page.locator('#partsInfo .parts[data-char="あかね"] .parts-xy')).toContainText("「under.png」が 2つあり");
  const rows = page.locator("#diffImport .diff-imp"); await expect(rows).toHaveCount(2);
  for (const [i, n] of [[0, "あかね"], [1, "みお"]]) {
    await expect(rows.nth(i).locator("code")).toHaveText(n === "あかね" ? "akane/manifest.json" : "mio/manifest.json");
    await rows.nth(i).locator(".diff-name").fill(n); await rows.nth(i).locator(".diff-reg").click();
    await expect.poll(() => page.inputValue("#src-config")).toContain(`## ${n}\n`);
  }
  const conf = await page.inputValue("#src-config");
  expect(conf).toContain("## あかね\n- 色: #e8707e\n- 下地: akane/under.png\n- 前髪: akane/front_hair.png\n- 復元: akane/restore.png\n### 表情\n- neutral: akane/expression_neutral.png 横=80 縦=40\n- laugh: akane/expression_laugh.png 横=80 縦=40");
  expect(conf).toContain("- 下地: mio/under.png");
  await page.waitForTimeout(700);
  await expect(page.locator("#problems")).not.toContainText("どれを使うか決められません");
  const face = n => page.locator(`#partsInfo .parts[data-char="${n}"]`).evaluate(el => [el.querySelector(".parts-xy").textContent, el.querySelector("img.body").naturalWidth, el.querySelector("img.face").style.left]);
  await expect.poll(() => face("あかね")).toEqual(["横 80・縦 40", 200, "40%"]);
  await expect.poll(() => face("みお")).toEqual(["横 120・縦 60", 300, "40%"]);
  expect(errors).toEqual([]);
});

test("コメント欄：チャット欄に名前と本文が増え、待ち・色・非表示が効き、途中から再生しても出し直す。流れる形式は右から左へ", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, [
    "@変数 名前 = 「ユウ」",
    "@コメント欄 幅=30",
    "@コメント 視聴者A「こんばんは〜」",
    "@コメント 常連さん「{名前}さん待ってた！」 色=#e8707e 待ち=300",
    "配信はじめます。",
    "@コメント 名前のない人のコメント",
    "二つめ。",
    "@コメント欄 非表示",
    "消えた。",
    "@コメント欄 形式=流れる 時間=3000",
    "@コメント 草",
    "@コメント 「わこつ」 色=yellow",
    "流れる。",
  ].join("\n"), null);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  const items = () => page.locator("#stage .cmt-chat .cmt-item").evaluateAll(a => a.map(x => [x.querySelector(".cmt-name")?.textContent || "", x.querySelector(".cmt-text").textContent, x.querySelector(".cmt-name")?.style.color || ""]));
  await page.click("#playTop");
  await expect.poll(() => stageText(page)).toBe("配信はじめます。");
  expect(await items()).toEqual([["視聴者A", "こんばんは〜", ""], ["常連さん", "ユウさん待ってた！", "rgb(232, 112, 126)"]]);
  expect(await page.locator("#stage .cmt-chat").evaluate(e => e.style.width)).toBe("30%");
  await advanceUntil(page, async () => (await stageText(page)) === "二つめ。", { max: 4 });
  expect((await items()).at(-1)).toEqual(["", "名前のない人のコメント", ""]);
  await advanceUntil(page, async () => (await stageText(page)) === "消えた。", { max: 4 });
  await expect(page.locator("#stage .cmt")).toHaveCount(0);
  await advanceUntil(page, async () => (await stageText(page)) === "流れる。", { max: 4 });
  await expect(page.locator("#stage .cmt-flow")).toHaveCount(1);
  const fly = await page.locator("#stage .cmt-flow .cmt-fly").evaluateAll(a => a.map(x => [x.textContent, x.style.top, x.style.color]));
  expect(fly.map(f => f[0])).toEqual(["草", "わこつ"]);
  expect(fly[0][1]).not.toBe(fly[1][1]); // 同時に出したものは別の段に
  expect(fly[1][2]).toBe("yellow");
  await page.waitForTimeout(3300);
  await expect(page.locator("#stage .cmt-fly")).toHaveCount(0); // 流れきったら消える
  // 途中（7行目）から再生すると、それまでのコメントを出し直す
  await page.evaluate(() => play(7, true));
  await expect.poll(() => stageText(page)).toBe("二つめ。");
  expect((await items()).map(x => x[1])).toEqual(["こんばんは〜", "ユウさん待ってた！", "名前のない人のコメント"]);
  // 書き間違い
  await setSources(page, "@コメント\n@コメント欄 形式=縦", null);
  await expect(page.locator("#problems")).toContainText("コメントの本文がありません");
  await expect(page.locator("#problems")).toContainText("形式「縦」はありません");
  expect(errors).toEqual([]);
});

test("@背景 なし：背景を消して黒い画面にし、CG の間を終えて台詞で立ち絵が出る", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, ["@背景 夕日CG", "あかね「CG中」", "# 次の場面", "あかね「まだCG」", "@背景 なし 0", "あかね「黒い画面」"].join("\n"),
    "# キャラクター\n## あかね\n### 表情\n- 通常: a.png\n# CG\n- 夕日CG: cg.png\n");
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  const st = () => page.evaluate(() => ({ bg: player.snapshot().bg, charas: player.snapshot().charas.map(c => c.name), imgs: [...document.querySelectorAll("#stage .bgimg")].map(e => e.style.backgroundImage ? "img" : e.style.backgroundColor) }));
  await page.click("#playTop");
  await expect.poll(() => stageText(page)).toBe("「CG中」");
  expect((await st()).charas).toEqual([]);
  await advanceUntil(page, async () => (await stageText(page)) === "「まだCG」", { max: 4 });
  expect((await st()).charas).toEqual([]); // ラベルを越えても、背景が CG のままなら出さない
  await advanceUntil(page, async () => (await stageText(page)) === "「黒い画面」", { max: 4 });
  await expect.poll(st).toEqual({ bg: null, charas: ["あかね"], imgs: ["rgb(0, 0, 0)"] });
  expect(errors).toEqual([]);
});

test("@終了 タイトル：「おわり」を出さずにタイトル画面へ戻る", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "本編。\n@終了 タイトル 200", "# 画面\n## タイトル\n- 文字: テストのタイトル\n- ボタン: はじめる → 開始\n");
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#playTop");
  await expect(page.locator("#stage .screen")).toContainText("テストのタイトル");
  await pressScreen(page, "はじめる");
  await expect.poll(() => stageText(page)).toBe("本編。");
  await clickStage(page);
  await expect(page.locator("#stage .screen")).toContainText("テストのタイトル");
  await expect(page.locator("#stage .endcard")).toBeHidden();
  await expect.poll(() => page.evaluate(() => +getComputedStyle(document.querySelector("#stage .overlay")).opacity)).toBe(0); // 暗転から戻る
  await page.evaluate(() => document.querySelector("#stage").dispatchEvent(new WheelEvent("wheel", { deltaY: -120, bubbles: true, cancelable: true })));
  await page.waitForTimeout(300);
  await expect(page.locator("#stage .backlog")).toBeHidden(); // タイトルではホイールで前の履歴が出ない
  // タイトル画面がなければ、最初から再生し直す
  await setSources(page, "本編。\n@終了 タイトル\n", "");
  await page.click("#playTop");
  await expect.poll(() => stageText(page)).toBe("本編。");
  await clickStage(page); await page.waitForTimeout(300);
  await expect.poll(() => stageText(page)).toBe("本編。");
  await expect(page.locator("#stage .endcard")).toBeHidden();
  await setSources(page, "@終了 どこか", null);
  await expect(page.locator("#problems")).toContainText("「どこか」は使われません");
  expect(errors).toEqual([]);
});

test("BGM のループ位置・動画（飛ばす／飛ばせない）・音声と動画の診断", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await addAssets(page, [["loop.wav", wav(3000, 8000, 2), "audio/wav"], ["clip.webm", media("clip.webm"), "video/webm"],
    ["slow.mp4", media("slow.mp4"), "video/mp4"], ["fast.mp4", media("fast.mp4"), "video/mp4"]]);
  await setSources(page, "@BGM 日常\n最初。\n@動画 OP\n動画のあと。\n@動画 OP スキップ=なし\nおしまい。\n@終了\n@動画 重い\n@動画 軽い",
    "# BGM\n- 日常: loop.wav ループ=0.5-2.5\n# 動画\n- OP: clip.webm\n- 重い: slow.mp4\n- 軽い: fast.mp4");
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.evaluate(() => { window.__ev = []; player.on(e => { if (e.type === "video" || e.type === "video-end" || e.type === "bgm") window.__ev.push(e.type + ":" + (e.name || "")); }); });
  await page.click("#playTop");
  // ループ位置つきの BGM は Web Audio で、指定した区間を繰り返す
  await expect.poll(() => page.evaluate(async () => { await player.bgm.ready; return player.bgm.src && [player.bgm.src.loop, player.bgm.src.loopStart, player.bgm.src.loopEnd]; })).toEqual([true, 0.5, 2.5]);
  await advanceUntil(page, async () => (await page.locator("#stage .movie").count()) > 0, { max: 4 });
  await expect(page.locator("#stage .movie video")).toBeVisible();
  expect(await page.evaluate(() => player.state)).toBe("video");
  await page.waitForTimeout(300);
  await page.click("#stage .movie"); // クリックで飛ばす（次の行には進まない）
  await expect(page.locator("#stage .movie")).toHaveCount(0);
  await expect.poll(() => stageText(page)).toBe("動画のあと。");
  await advanceUntil(page, async () => (await page.locator("#stage .movie").count()) > 0, { max: 4 });
  await expect(page.locator("#stage .movie video")).toBeVisible();
  await page.waitForTimeout(300); await page.click("#stage .movie");
  await expect(page.locator("#stage .movie")).toHaveCount(1); // スキップ=なし は飛ばせない
  await expect(page.locator("#stage .movie")).toHaveCount(0, { timeout: 5000 }); // 最後まで流れたら進む
  await expect.poll(() => stageText(page)).toBe("おしまい。");
  expect(await page.evaluate(() => window.__ev)).toEqual(["bgm:日常", "video:OP", "video-end:OP", "video:OP", "video-end:OP"]);

  // 診断
  await page.click("#tab-assets");
  const box = page.locator("#mediaInfo");
  await expect(box.locator(".media-save b")).toContainText("減", { timeout: 10000 });
  const row = name => box.locator("tr", { has: page.locator(`code:text-is("${name}")`) });
  const tips = name => row(name).locator("xpath=following-sibling::tr[1]");
  await expect(row("loop.wav")).toContainText("3.0秒");
  await expect(row("loop.wav")).toContainText("WAV・ステレオ");
  await expect(tips("loop.wav")).toContainText("圧縮していない形式です");
  await expect(tips("loop.wav")).toContainText("左右が同じ音");
  await expect(row("slow.mp4")).toContainText("1920×1080・H.264");
  await expect(tips("slow.mp4")).toContainText("faststart");
  await expect(tips("slow.mp4")).toContainText("1280×720 で十分");
  await expect(row("fast.mp4")).toContainText("すぐ再生できる");
  await expect(tips("fast.mp4")).not.toContainText("faststart");
  await expect(row("clip.webm")).toContainText("160×90・WebM");
  await expect(row("clip.webm")).toContainText("1.5秒");
  expect(errors).toEqual([]);
});

test("名前入力：入力・使えない文字と文字数・確認・表示名・記録に残さない・次回の初期値", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "@名前入力 主人公 既定=ユウ 最大=5\n{主人公}、よろしく。\n主人公「僕は{主人公}だ」\n- {主人公}でいく → 次\n# 次\nおしまい。",
    "# キャラクター\n## 主人公\n- 表示名: {主人公}\n- 色: #88aaff");
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#playTop");
  const box = page.locator("#stage .namein"), input = box.locator(".ni-input");
  await expect(input).toHaveValue("ユウ");
  expect(await page.evaluate(() => player.state)).toBe("input");
  await page.click("#stage .msg", { force: true, position: { x: 5, y: 5 } }); // 外を押しても進まない
  await input.focus(); await page.keyboard.press("a"); // キー操作（A でオート）は入力欄の中では効かない
  expect(await page.evaluate(() => player.autoPlay)).toBe(false);
  // シナリオの記号は入らず、上限の5文字まで
  await input.fill("  [アキ」ラ太郎長い名前 ");
  await expect(input).toHaveValue("アキラ太郎");
  await expect(box.locator(".ni-note")).toHaveText("5 / 5");
  await page.keyboard.press("Enter");
  await expect(box.locator(".ni-title")).toHaveText("「アキラ太郎」でよろしいですか？");
  await box.locator(".ni-reset").click(); // いいえ → 入力に戻る
  await expect(input).toBeVisible(); await expect(input).toHaveValue("アキラ太郎");
  await box.locator(".ni-ok").click(); await box.locator(".ni-ok").click(); // 決定 → はい
  await expect(box).toHaveCount(0);
  await expect.poll(() => stageText(page)).toBe("アキラ太郎、よろしく。");
  await advanceUntil(page, async () => (await stageText(page)).includes("僕は"), { max: 4 });
  expect(await page.textContent("#stage .name")).toBe("アキラ太郎"); // 表示名
  await advanceUntil(page, async () => (await page.locator("#stage .choices button").count()) > 0, { max: 4 });
  expect(await page.textContent("#stage .choices button")).toBe("アキラ太郎でいく");
  // 不具合報告の記録には、入力した名前を残さない
  const rep = await page.evaluate(() => player.report());
  expect(rep.vars["主人公"]).toBe("ユウ");
  expect(JSON.stringify(rep)).not.toContain("アキラ");
  // 次に遊ぶときは前回の名前が初期値。空欄で決めると既定の名前
  await page.click("#playTop");
  await expect(input).toHaveValue("アキラ太郎");
  await input.fill(""); await box.locator(".ni-ok").click();
  await expect(box.locator(".ni-title")).toHaveText("「ユウ」でよろしいですか？");
  await box.locator(".ni-ok").click();
  await expect.poll(() => stageText(page)).toBe("ユウ、よろしく。");
  // 途中から再生するときは尋ねない
  await page.evaluate(() => { const t = document.querySelector("#src-scenario"); t.focus(); t.setSelectionRange(t.value.indexOf("主人公「"), t.value.indexOf("主人公「")); });
  await page.click("#playCursor");
  await expect.poll(() => stageText(page)).toContain("僕はユウだ");
  await expect(box).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("表記のゆれ（まとめて置換）と、読み合わせ用の台本の書き出し", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "# はじまり\n@背景 通学路\nあかね(笑)「えっ!そうなの...」[v 001]\n彼女は｜驚《おどろ》いた…\nみお「待って〜」\nみお「ちょっと～」\n- 行く → 次\n# 次\n@BGM 停止\nおしまい！本当に。",
    "# キャラクター\n## あかね\n### 表情\n- 笑: a.png\n# 背景\n- 通学路: road.png");
  await page.click("#tab-outline");
  const titles = () => page.$$eval("#proofInfo .proof b", bs => bs.map(b => b.textContent));
  await expect.poll(titles).toEqual(["三点リーダ：「...」「・・・」", "三点リーダ：「…」が奇数個", "「！」「？」のあとの空き：空きがない", "波ダッシュが混ざっています", "感嘆符・疑問符の全角と半角が混ざっています"]);
  await expect(page.locator("#proofInfo .proof").nth(2)).toContainText("10行");
  // まとめて置換：検索と置換の欄に入るので、確かめてから置換する
  await page.locator("#proofInfo .proof").first().locator("[data-fix]").click();
  await expect(page.locator("#findBar")).toBeVisible();
  await expect(page.locator("#findCount")).toHaveText("1 / 1");
  await page.click("#findRepAll");
  expect(await page.inputValue("#src-scenario")).toContain("あかね(笑)「えっ!そうなの……」[v 001]");
  await page.click("#findClose");
  await page.click("#tab-outline");
  await expect.poll(titles).not.toContain("三点リーダ：「...」「・・・」");
  // 台本（テキスト）
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#scriptTxt")]);
  const txt = require("fs").readFileSync(await dl.path(), "utf8").replace(/^﻿/, "").split("\r\n");
  for (const l of ["■ はじまり", "　　（背景：通学路）", "あかね（笑）［001］「えっ!そうなの……」", "彼女は驚（おどろ）いた…", "　　【選択肢】", "　　　・行く →「次」", "■ 次", "　　（BGM 停止）", "おしまい！本当に。"]) expect(txt).toContain(l);
  // 台本（印刷用 HTML）
  const [dl2] = await Promise.all([page.waitForEvent("download"), page.click("#scriptHtml")]);
  const html = require("fs").readFileSync(await dl2.path(), "utf8");
  expect(html).toContain("<h2>次</h2>");
  expect(html).toContain('<span class="who">あかね<small>（笑）</small></span>');
  expect(errors).toEqual([]);
});

test("シナリオを複数のファイルに分ける：追加・順番・続き・場所の表示・全ファイル検索・名前の変更と削除", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "# はじまり\n最初の行。", "# 設定\n- タイトル: 分割");
  const opts = () => page.$$eval("#scnFile option", os => os.map(o => o.textContent));
  // ファイルを追加すると、config.md に # シナリオ ができる
  await page.click("#scnAdd");
  await expect(page.locator("#scnName")).toHaveValue("02_新しい章.md");
  await page.fill("#scnName", "02_一章"); await page.press("#scnName", "Enter");
  expect(await opts()).toEqual(["scenario.md", "02_一章.md"]);
  await expect(page.locator("#tab-scenario")).toHaveText("02_一章.md");
  expect(await page.inputValue("#src-config")).toContain("# シナリオ\n<!-- つなげる順にファイルを並べます -->\n- scenario.md\n- 02_一章.md");
  await setSources(page, "# 一章\n一章の最初。\n# はじまり\n@終了");
  // ラベルは全ファイル共通。場所は「ファイル名:行」で出し、押すとそのファイルに移る
  await expect(page.locator("#problems")).toContainText("02_一章.md:3");
  await expect(page.locator("#problems")).toContainText("ラベル「はじまり」が重複しています");
  await page.selectOption("#scnFile", { label: "scenario.md" });
  await expect(page.locator("#src-scenario")).toHaveValue("# はじまり\n最初の行。");
  await page.locator("#problems button", { hasText: "02_一章.md:3" }).click();
  await expect(page.locator("#tab-scenario")).toHaveText("02_一章.md");
  await setSources(page, "# 一章\n一章の最初。\nあかね「次へ」\n@終了");
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  // 最初のファイルの最後から、次のファイルに続く
  await page.click("#playTop");
  await expect.poll(() => stageText(page)).toBe("最初の行。");
  await advanceUntil(page, async () => (await stageText(page)) === "一章の最初。", { max: 4 });
  expect(await page.evaluate(() => player.pos.line)).toBe(4); // つなげた1本の中の行
  // カーソルのある行から（ほかのファイルでも）
  await page.evaluate(() => { const t = document.querySelector("#src-scenario"); t.focus(); t.setSelectionRange(t.value.indexOf("あかね"), t.value.indexOf("あかね")); });
  await page.click("#playCursor");
  await expect.poll(() => stageText(page)).toBe("「次へ」");
  await expect(page.locator("#ed-scenario .ln.cur")).toHaveText("あかね「次へ」");
  // 構成タブ：ファイルごとの分量と、次のファイルへ続く箇所
  await page.click("#tab-outline");
  await expect(page.locator("#ed-outline")).toContainText("→ 次の「02_一章.md」へ続く");
  // 順番は config.md の # シナリオ で決まる
  await page.click("#tab-config");
  await page.evaluate(() => { const c = document.querySelector("#src-config"); c.value = c.value.replace("- scenario.md\n- 02_一章.md", "- 02_一章.md\n- scenario.md"); c.dispatchEvent(new Event("input")); });
  await page.waitForTimeout(700);
  expect(await opts()).toEqual(["02_一章.md", "scenario.md"]);
  await page.click("#playTop");
  await expect.poll(() => stageText(page)).toBe("一章の最初。");
  // 全ファイルから探して置き換える
  await page.click("#tab-scenario");
  await page.locator("#src-scenario").focus(); await page.keyboard.press("Control+f");
  await page.check("#findAll"); await page.fill("#findQ", "最初");
  await expect(page.locator("#findCount")).toHaveText(/^\d \/ 2/); // 両方のファイルで見つかる
  const tabs = new Set();
  for (let k = 0; k < 2; k++) { await page.click("#findNext"); tabs.add(await page.textContent("#tab-scenario")); }
  expect([...tabs].sort()).toEqual(["02_一章.md", "scenario.md"]); // 次へで、別のファイルの箇所に移る
  await page.fill("#findR", "始め"); await page.click("#findRepAll");
  await expect(page.locator("#findCount")).toHaveText("見つかりません");
  await page.click("#findClose");
  // ブラウザを読み直しても残る
  await page.reload(); await expect(page.locator("#stage .msg")).toBeAttached(); await page.waitForTimeout(400);
  expect(await opts()).toEqual(["02_一章.md", "scenario.md"]);
  await page.selectOption("#scnFile", { label: "scenario.md" });
  await expect(page.locator("#src-scenario")).toHaveValue("# はじまり\n始めの行。");
  // 名前の変更と削除は、config.md の # シナリオ にも反映する
  await page.click("#scnRename"); await page.fill("#scnName", "00_序章.md"); await page.press("#scnName", "Enter");
  await expect.poll(() => page.inputValue("#src-config")).toContain("- 02_一章.md\n- 00_序章.md");
  await page.click("#scnDel"); await page.click("#scnDel"); // 2回押すと削除
  expect(await opts()).toEqual(["02_一章.md"]);
  expect(await page.inputValue("#src-config")).not.toContain("00_序章.md");
  await expect(page.locator("#scnDel")).toBeDisabled(); // 最後の1つは消せない
  expect(errors).toEqual([]);
});

test("シナリオを複数のファイルに分ける：作業フォルダの scenario/ フォルダ", async ({ page }) => {
  await page.addInitScript(() => {
    const mkFile = (name, data, t) => ({ kind: "file", name, data, t: t || Date.now() });
    const mkDir = name => ({ kind: "dir", name, items: new Map() });
    const wrap = node => node.kind === "dir" ? {
      kind: "directory", name: node.name,
      async *entries() { for (const [n, c] of node.items) yield [n, wrap(c)]; },
      async getFileHandle(n, o) { let c = node.items.get(n); if (!c || c.kind !== "file") { if (!(o && o.create)) throw new DOMException("nf", "NotFoundError"); c = mkFile(n, ""); node.items.set(n, c); } return wrap(c); },
      async getDirectoryHandle(n, o) { let c = node.items.get(n); if (!c || c.kind !== "dir") { if (!(o && o.create)) throw new DOMException("nf", "NotFoundError"); c = mkDir(n); node.items.set(n, c); } return wrap(c); },
      async removeEntry(n) { node.items.delete(n); },
      async queryPermission() { return "granted"; }, async requestPermission() { return "granted"; },
    } : {
      kind: "file", name: node.name,
      async getFile() { return new File([node.data], node.name, { lastModified: node.t }); },
      async createWritable() { let buf = ""; return { async write(x) { buf += x; }, async close() { node.data = buf; node.t = Date.now(); } }; },
    };
    const root = mkDir("Long"), sd = mkDir("scenario");
    sd.items.set("01_序章.md", mkFile("01_序章.md", "# 序章\n序章です。", 1000));
    sd.items.set("02_一章.md", mkFile("02_一章.md", "# 一章\n一章です。", 1000));
    root.items.set("scenario", sd);
    root.items.set("config.md", mkFile("config.md", "# 設定\n- タイトル: 長編\n# シナリオ\n- 02_一章.md\n- 01_序章.md", 1000));
    window.__sd = sd;
    window.showDirectoryPicker = async () => wrap(root);
  });
  const errors = await openEditor(page);
  await page.click("#openFolder"); await page.waitForTimeout(800);
  const opts = () => page.$$eval("#scnFile option", os => os.map(o => o.textContent));
  expect(await opts()).toEqual(["02_一章.md", "01_序章.md"]); // config.md の順
  await expect.poll(() => stageText(page)).toBe("一章です。");
  // 編集したファイルだけを保存する
  await page.selectOption("#scnFile", { label: "01_序章.md" });
  await page.evaluate(() => { const s = document.querySelector("#src-scenario"); s.value += "\n書き足した。"; s.dispatchEvent(new Event("input")); });
  await expect.poll(() => page.evaluate(() => window.__sd.items.get("01_序章.md").data)).toBe("# 序章\n序章です。\n書き足した。");
  // 追加したファイルは scenario/ に作る
  await page.click("#scnAdd"); await page.fill("#scnName", "03_二章.md"); await page.press("#scnName", "Enter");
  await expect.poll(() => page.evaluate(() => [...window.__sd.items.keys()].sort())).toEqual(["01_序章.md", "02_一章.md", "03_二章.md"]);
  // ほかのエディタで置いたファイルも取り込む
  await page.evaluate(() => { window.__sd.items.set("04_終章.md", { kind: "file", name: "04_終章.md", data: "# 終章\nおわり。", t: Date.now() }); });
  await expect.poll(opts, { timeout: 6000 }).toContain("04_終章.md");
  // 削除するとフォルダからも消える
  await page.selectOption("#scnFile", { label: "03_二章.md" });
  await page.click("#scnDel"); await page.click("#scnDel");
  await expect.poll(() => page.evaluate(() => window.__sd.items.has("03_二章.md"))).toBe(false);
  await page.waitForTimeout(2500); // 取り込みの確認が走っても、消したファイルは戻らない
  expect(await opts()).not.toContain("03_二章.md");
  expect(errors).toEqual([]);
});

test("色付けは書き換えた行だけ作り直し、コメントの範囲の変化は後ろの行にも反映する", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "# はじまり\n一行目。\n二行目。\n三行目。\n@終了");
  const kinds = () => page.$$eval("#ed-scenario pre:not(.marks) .ln", ls => ls.map(l => l.firstElementChild ? l.firstElementChild.className : "plain"));
  expect(await kinds()).toEqual(["h-label", "plain", "plain", "plain", "h-cmd"]);
  const keep = await page.evaluate(() => { window.__keep = document.querySelectorAll("#ed-scenario pre .ln")[4]; return true; });
  // 2行目を <!-- にすると、閉じるまで後ろもコメントになる
  await page.evaluate(() => { const t = document.querySelector("#src-scenario"); t.value = t.value.replace("一行目。", "<!-- 一行目。"); t.dispatchEvent(new Event("input")); });
  expect(await kinds()).toEqual(["h-label", "h-comment", "h-comment", "h-comment", "h-comment"]);
  await page.evaluate(() => { const t = document.querySelector("#src-scenario"); t.value = t.value.replace("二行目。", "二行目。-->"); t.dispatchEvent(new Event("input")); });
  expect(await kinds()).toEqual(["h-label", "h-comment", "h-comment", "plain", "h-cmd"]);
  // 書き換えていない行の要素はそのまま使う
  expect(await page.evaluate(() => document.querySelectorAll("#ed-scenario pre .ln")[4] === window.__keep)).toBe(true);
  // 行を足す・消す
  await page.evaluate(() => { const t = document.querySelector("#src-scenario"); t.value = t.value.replace("三行目。", "三行目。\n@背景 通学路"); t.dispatchEvent(new Event("input")); });
  expect(await kinds()).toEqual(["h-label", "h-comment", "h-comment", "plain", "h-cmd", "h-cmd"]);
  expect(await page.$$eval("#ed-scenario pre:not(.marks) .ln", ls => ls.map(l => l.textContent).join("\n"))).toBe(await page.inputValue("#src-scenario"));
  // 再生中の行の印は、その行だけ付け替える
  await page.click("#playTop");
  await expect(page.locator("#ed-scenario .ln.cur")).toHaveText("三行目。");
  await expect(page.locator("#ed-scenario .ln.cur")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("配置：縦長の画面は上下に並べ、ゲーム画面の周りに黒い余白を作らない。切り替えと境目のドラッグ", async ({ browser }) => {
  // スマホの縦向き（幅 390）
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = await openEditor(page);
  const box = sel => page.locator(sel).evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); // 横にはみ出さない
  expect(await page.getAttribute("main", "data-layout")).toBe("rows");
  const wrap = await box("#stageWrap"), stage = await box("#stage");
  expect(Math.abs(wrap.h - stage.h)).toBeLessThan(2); // ゲーム画面の上下に余白がない
  expect(Math.abs(stage.w / stage.h - 16 / 9)).toBeLessThan(0.02);
  expect((await box(".preview-pane")).y).toBeLessThan((await box(".editor-pane")).y); // プレビューが上
  // 境目をドラッグしてプレビューを広げると、読み直しても残る
  const g = await box("#gutter");
  await page.mouse.move(g.x + g.w / 2, g.y + g.h / 2); await page.mouse.down();
  await page.mouse.move(g.x + g.w / 2, g.y + 120, { steps: 4 }); await page.mouse.up();
  const grown = (await box(".preview-pane")).h;
  expect(grown).toBeGreaterThan(wrap.h + 100);
  await page.reload(); await page.waitForTimeout(400);
  expect(Math.abs((await box(".preview-pane")).h - grown)).toBeLessThan(4);
  // ダブルクリックで元に戻す
  await page.dblclick("#gutter");
  expect(Math.abs((await box("#stageWrap")).h - wrap.h)).toBeLessThan(2);
  // エディタだけ・プレビューだけ
  await page.selectOption("#layoutSel", "editor");
  await expect(page.locator(".preview-pane")).toBeHidden();
  await expect(page.locator("#src-scenario")).toBeVisible();
  await page.selectOption("#layoutSel", "preview");
  await expect(page.locator(".editor-pane")).toBeHidden();
  await page.selectOption("#layoutSel", "cols");
  expect(await page.getAttribute("main", "data-layout")).toBe("cols");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("配置：スマホの横向き（高さが低い）では、操作を1行にし、チェック欄はタブだけにしてゲーム画面を広くする", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 932, height: 400 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = await openEditor(page);
  const h = sel => page.locator(sel).evaluate(e => e.getBoundingClientRect().height);
  expect(await page.getAttribute("main", "data-layout")).toBe("cols");
  expect(await h(".bar")).toBeLessThan(48); // 見出しは1行
  expect(await h("#dock")).toBeLessThan(40); // チェック欄はタブだけ
  expect(await h("#stage")).toBeGreaterThan(260);
  await page.click("#dtab-problems");
  expect(await h("#dock")).toBeGreaterThan(100); // タブを押すと開く
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#dtab-problems");
  expect(await h("#dock")).toBeLessThan(40); // もう一度押すと閉じる
  // スマホ表示（縦長のゲーム画面）では、エディタを広くする
  const edW = await page.locator(".editor-pane").evaluate(e => e.getBoundingClientRect().width);
  await page.click("#modeSP");
  expect(await page.locator(".editor-pane").evaluate(e => e.getBoundingClientRect().width)).toBeGreaterThan(edW + 100);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("表記のゆれ：項目ごとにオン・オフでき、config.md の # 表記 に書く", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "えっ!そうなの…\n待って〜\nちょっと～", "# 設定\n- タイトル: 表記");
  await page.click("#tab-outline");
  const titles = () => page.$$eval("#proofInfo .proof b", bs => bs.map(b => b.textContent));
  await expect.poll(titles).toEqual(["三点リーダ：「…」が奇数個", "波ダッシュが混ざっています"]);
  // 三点リーダを外す → config.md に # 表記 ができる
  await page.uncheck('#proofInfo [data-proof="dots"]');
  await expect.poll(titles).toEqual(["波ダッシュが混ざっています"]);
  expect(await page.inputValue("#src-config")).toContain("# 表記\n<!-- 構成タブの「表記のゆれ」で調べる項目。なし にすると調べない -->\n- 三点リーダ: なし");
  // 2つ目は同じ見出しの下に足し、戻すと「あり」に書き換える
  await page.uncheck('#proofInfo [data-proof="wave"]');
  await expect(page.locator("#proofInfo")).toContainText("表記のゆれは見つかりませんでした");
  await page.check('#proofInfo [data-proof="dots"]');
  await expect.poll(titles).toEqual(["三点リーダ：「…」が奇数個"]);
  const cf = await page.inputValue("#src-config");
  expect(cf).toContain("- 三点リーダ: あり\n- 波ダッシュの混在: なし");
  expect(cf.match(/# 表記/g).length).toBe(1);
  // config.md に手で書いても効く。名前の間違いはチェックで知らせる
  await setSources(page, null, "# 表記\n- 三点リーダ: なし\n- 句読点: なし");
  await page.click("#tab-outline");
  await expect.poll(titles).toEqual(["波ダッシュが混ざっています"]);
  await expect(page.locator("#problems")).toContainText("# 表記 の「句読点」はありません");
  expect(errors).toEqual([]);
});

test("アニメ：画面のボタンで部品を動かす・途中の連打は無視・いつ で抜ける・記録から再現・@アニメ", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await addAssets(page, [["machine.png", png(64, 36, () => [40, 40, 60, 255])], ["lever.png", png(8, 24, () => [200, 60, 60, 255])],
    ["gear.png", png(12, 12, () => [220, 200, 80, 255])], ["star.png", png(8, 8, () => [255, 255, 200, 255])]]);
  await setSources(page, "@画面 機械\n戻った。\n@終了\n# クリア\nクリア！\n@終了\n# 星\n@レイヤー 星 star.png\n@アニメ ふわっと\n星が浮かんだ。",
    `# 画像
- 機械: machine.png
- レバー: lever.png
- 歯車: gear.png
# 画面
## 機械
- 背景: 機械
- 画像: レバー 横=60 縦=50 幅=5 中心=50,90
- 画像: 歯車 横=30 縦=50 幅=8
- ボタン: 引く 横=50 縦=88 → アニメ レバーを引く; 変数 回数 += 1
- ボタン: 隠す 横=20 縦=88 → 隠す 歯車
- いつ: 回数 >= 2 → クリア
- ボタン: やめる 横=90 縦=10 → 戻る
- ボタン: 星へ 横=90 縦=20 → 星
# アニメ
## レバーを引く
- レバー: 回転=40 時間=500
- 歯車: 回転+=90 時間=500 同時
- レバー: 回転=0 時間=300
## ふわっと
- 星: 縦=30 時間=200
## ゆらゆら（くりかえし）
- レバー: 拡大=1.1 時間=200`);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#playTop");
  const lever = page.locator('#stage .screen img.scr-el').nth(0), gear = page.locator('#stage .screen img.scr-el').nth(1);
  await expect(lever).toBeVisible();
  expect(await lever.evaluate(e => e.style.transformOrigin)).toBe("50% 90%");
  const rot = loc => loc.evaluate(e => (e.style.transform.match(/rotate\(([-\d.]+)deg\)/) || [])[1]);
  await page.evaluate(() => { window.__ev = []; player.on(e => { if (e.type === "anime" || e.type === "screen-pick") window.__ev.push(e.type + ":" + (e.type === "anime" ? e.name : e.text)); }); });
  await pressScreen(page, "引く");
  await expect.poll(() => rot(lever), { intervals: [20] }).toBe("40"); // 1行目の動き（500ms のあいだ 40 度へ）
  await pressScreen(page, "引く"); // アニメの途中は、もう一度押しても反応しない
  await expect.poll(() => rot(lever)).toBe("0");
  expect(await rot(gear)).toBe("90");
  expect(await page.evaluate(() => player.vars["回数"])).toBe(1);
  // 隠す：画面を出ずにその場で
  await pressScreen(page, "隠す");
  await expect(gear).toBeHidden();
  expect(await screenButtons(page)).toEqual(["引く", "隠す", "やめる", "星へ"]);
  // 2回目でいつ（回数 >= 2）を満たし、クリアへ
  await pressScreen(page, "引く");
  await expect.poll(() => stageText(page), { timeout: 5000 }).toBe("クリア！");
  expect(await page.evaluate(() => window.__ev)).toEqual(["screen-pick:引く", "anime:レバーを引く", "screen-pick:隠す", "screen-pick:引く", "anime:レバーを引く"]);
  // 記録から再現：その場の操作もたどって同じ場所へ
  const rec = await page.evaluate(() => player.report());
  expect(rec.choices.filter(c => c.stay).length).toBe(3);
  await page.evaluate(r => { compile(); player.replay(r, prog, cfg); }, rec);
  await expect.poll(() => stageText(page), { timeout: 8000 }).toBe("クリア！");
  expect(await page.evaluate(() => player.vars["回数"])).toBe(2);
  // シナリオから @アニメ でレイヤーを動かす
  await page.evaluate(() => player.jumpTo("星"));
  await expect.poll(() => stageText(page), { timeout: 5000 }).toBe("星が浮かんだ。");
  expect(await page.evaluate(() => player.layers.get("星").props.y)).toBe(30);
  expect(errors).toEqual([]);
});

// docs/parts-tool.md の計算式：キャンバス W×H 上の部品の位置 (x, y, w, h) → 横・縦・幅、回転の中心 (px, py) → 中心
test("部品の配置：外部ツールの計算式どおりに、元の絵と同じ位置・大きさに重なる", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  const W = 1920, H = 1080, x = 1150, y = 420, w = 80, h = 200, px = 1190, py = 600;
  const r2 = v => Math.round(v * 100) / 100;
  const 横 = r2((x + w / 2) / W * 100), 縦 = r2((y + h / 2) / H * 100), 幅 = r2(w / W * 100);
  const 中心 = `${r2((px - x) / w * 100)},${r2((py - y) / h * 100)}`;
  expect([横, 縦, 幅, 中心]).toEqual([61.98, 48.15, 4.17, "50,90"]);
  await addAssets(page, [["bg.png", png(192, 108, () => [30, 30, 50, 255])], ["lever.png", png(8, 20, () => [200, 60, 60, 255])]]);
  await setSources(page, "@画面 機械", `# 画像\n- 機械_背景: bg.png\n- 機械_レバー: lever.png\n# 画面\n## 機械\n- 背景: 機械_背景\n- 画像: 機械_レバー 名前=レバー 横=${横} 縦=${縦} 幅=${幅} 中心=${中心}\n- ボタン: 戻る 横=90 縦=90 → 戻る`);
  await page.click("#playTop");
  const lever = page.locator('#stage .screen img.scr-el');
  await expect(lever).toBeVisible();
  const [st, lv] = await Promise.all([page.locator("#stage").boundingBox(), lever.boundingBox()]);
  const k = st.width / W; // 画面の 1px あたり
  expect(Math.abs(lv.x - (st.x + x * k))).toBeLessThan(1.5);
  expect(Math.abs(lv.y - (st.y + y * k))).toBeLessThan(1.5);
  expect(Math.abs(lv.width - w * k)).toBeLessThan(1.5);
  expect(Math.abs(lv.height - h * k)).toBeLessThan(1.5); // 高さは画像の縦横比から決まる（8:20 = 80:200）
  expect(await lever.evaluate(e => e.style.transformOrigin)).toBe("50% 90%");
  expect(errors).toEqual([]);
});

test("タブを切り替えても、タブの行は縮まず、構成・素材・書き方は欄の中でスクロールする", async ({ page }) => {
  const errors = await openEditor(page);
  const h = sel => page.locator(sel).evaluate(e => e.getBoundingClientRect().height);
  const tabsH = await h(".tabs");
  for (let k = 0; k < 2; k++) for (const t of ["outline", "assets", "ref", "scenario", "config"]) {
    await page.click("#tab-" + t);
    expect(Math.abs(await h(".tabs") - tabsH)).toBeLessThan(1);
  }
  await page.click("#tab-ref");
  const ref = await page.locator("#ed-ref").evaluate(e => ({ sh: e.scrollHeight, ch: e.clientHeight, bottom: e.getBoundingClientRect().bottom }));
  expect(ref.sh).toBeGreaterThan(ref.ch); // 長い中身は欄の中でスクロール
  expect(ref.bottom).toBeLessThanOrEqual(await page.locator(".editor-pane").evaluate(e => e.getBoundingClientRect().bottom) + 1);
  expect(errors).toEqual([]);
});

test("スマホ作業：読み込んだ素材はブラウザに残り、プロジェクトを zip で保存して別の端末で開ける", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await addAssets(page, [["road.png", png(8, 8, () => [120, 160, 200, 255])]]);
  await expect(page.locator("#assetCount")).toHaveText(/素材 1件/);
  // 開き直しても素材が残る
  await page.reload(); await expect(page.locator("#stage .msg")).toBeAttached();
  await expect(page.locator("#assetCount")).toHaveText(/素材 1件/);
  await expect(page.locator("#notice")).toContainText("ブラウザに保存した素材 1件");
  // シナリオを2ファイルにして、プロジェクトを保存
  await setSources(page, "# はじまり\n@背景 road.png\n一つ目。", "# 設定\n- タイトル: 持ち運び");
  await page.click("#scnAdd"); await page.fill("#scnName", "02_続き.md"); await page.press("#scnName", "Enter");
  await setSources(page, "二つ目。\n@終了");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#projSave")]);
  const zipPath = await dl.path();
  const zip = await require("jszip").loadAsync(require("fs").readFileSync(zipPath));
  expect(Object.keys(zip.files).filter(n => !zip.files[n].dir).sort()).toEqual(["config.md", "road.png", "scenario.md", "scenario/02_続き.md"]);
  expect(await zip.files["scenario/02_続き.md"].async("string")).toBe("二つ目。\n@終了");
  // 別の端末のつもりで、中身を消してから開く（2回押すとファイルを選ぶ）
  await page.click("#resetSample"); await page.click("#resetSample");
  await page.click("#tab-assets"); await page.click("#clearBrowserAssets"); await page.click("#clearBrowserAssets");
  await expect(page.locator("#assetCount")).toHaveText(/素材 0件/);
  await page.click("#projOpen");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("#projOpen")]);
  await chooser.setFiles(zipPath);
  await expect(page.locator("#notice")).toContainText("プロジェクトを開きました：シナリオ 2ファイル・素材 1件");
  expect(await page.$$eval("#scnFile option", os => os.map(o => o.textContent))).toEqual(["scenario.md", "02_続き.md"]);
  expect(await page.inputValue("#src-config")).toContain("タイトル: 持ち運び");
  await expect(page.locator("#assetCount")).toHaveText(/素材 1件/);
  await expect.poll(() => page.evaluate(() => document.querySelector("#stage .bgimg") && document.querySelector("#stage .bgimg").style.backgroundImage)).toContain("blob:");
  // 開いた素材もブラウザに残る
  await page.reload(); await expect(page.locator("#stage .msg")).toBeAttached();
  await expect(page.locator("#assetCount")).toHaveText(/素材 1件/);
  expect(errors).toEqual([]);
});

test("タイトル画面を自動プレビューしながら入力してもフォーカスが外れず、クリア後の状態をデバッグパネルで試せる", async ({ page }) => {
  const errors = await openEditor(page);
  await setSources(page, "# はじまり\n本編。\n@終了\n# おまけ\nおまけの話。", "# 画面\n## タイトル\n- ボタン: はじめる 縦=50 → 開始\n- ボタン: おまけ 縦=70 → おまけ もし 共通.クリア\n");
  await page.click("#playTop"); await page.waitForTimeout(400);
  expect(await screenButtons(page)).toEqual(["はじめる"]);
  // config.md を打っている間、自動プレビューでタイトル画面が出し直されても、入力欄からフォーカスが外れない（スマホではキーボードが閉じない）
  await page.click("#tab-config");
  await page.locator("#src-config").focus(); await page.keyboard.press("Control+End");
  await page.keyboard.type("- 文字: 試作 縦=20");
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => document.activeElement.id)).toBe("src-config");
  await page.keyboard.type("版");
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => document.activeElement.id)).toBe("src-config");
  expect(await page.inputValue("#src-config")).toContain("- 文字: 試作 縦=20版");
  // デバッグパネル：条件で使っている 共通. の変数は、まだ値がなくても一覧に出る。変えるとタイトル画面にすぐ反映
  await page.click("#dtab-debug");
  // はい・いいえ で使う変数は選ぶだけ（未設定・true・false）
  const sel = page.locator('#dbgVars select[data-var="共通.クリア"]');
  await expect(sel).toHaveValue("");
  await sel.selectOption("true");
  await expect.poll(() => screenButtons(page)).toEqual(["はじめる", "おまけ"]);
  await page.locator('#dbgVars select[data-var="共通.クリア"]').selectOption("");
  await expect.poll(() => screenButtons(page)).toEqual(["はじめる"]);
  expect(await page.evaluate(() => "共通.クリア" in player.vars)).toBe(false);
  await page.locator('#dbgVars select[data-var="共通.クリア"]').selectOption("true");
  await expect.poll(() => screenButtons(page)).toEqual(["はじめる", "おまけ"]);
  // ブラウザに残るので、開き直してもクリア後のまま
  await page.reload(); await expect(page.locator("#stage .msg")).toBeAttached(); await page.waitForTimeout(500);
  expect(await screenButtons(page)).toEqual(["はじめる", "おまけ"]);
  expect(errors).toEqual([]);
});

test("CG ギャラリーの枠は中身に合わせた高さで、上下の余白がそろう", async ({ page }) => {
  const errors = await openEditor(page);
  await setSources(page, "本編。", "# CG\n- 一: a.png\n- 二: b.png\n- 三: c.png\n- 四: d.png\n- 五: e.png\n- 六: f.png\n# 画面\n## タイトル\n- ギャラリー: 列=3\n- ボタン: はじめる 横=50 縦=95 → 開始");
  await page.click("#playTop"); await page.waitForTimeout(400);
  const g = await page.evaluate(() => {
    const grid = document.querySelector("#stage .scr-gallery"), r = grid.getBoundingClientRect(), cells = [...grid.querySelectorAll(".gal-cell")].map(c => c.getBoundingClientRect());
    return { top: cells[0].top - r.top, bottom: r.bottom - cells[cells.length - 1].bottom };
  });
  expect(Math.abs(g.top - g.bottom)).toBeLessThan(2);
  expect(errors).toEqual([]);
});

test("CG ギャラリーのページ式・スライド式と、ギャラリーの画面からタイトルへ戻る", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  const cg = Array.from({ length: 8 }, (_, i) => `- CG${i + 1}: c${i}.png`).join("\n");
  const cfgOf = mode => `# CG\n${cg}\n# 画面\n## タイトル\n- ボタン: はじめる 縦=40 → 開始\n- ボタン: ギャラリー 縦=60 → 画面 ギャラリー\n## ギャラリー\n- ギャラリー: 列=3 行=2 形式=${mode} 縦=45\n- ボタン: 戻る 横=90 縦=92 → 戻る`;
  await setSources(page, "本編。", cfgOf("ページ"));
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#playTop"); await page.waitForTimeout(400);
  await pressScreen(page, "ギャラリー");
  const visible = () => page.$$eval("#stage .gal-cell:not(.gal-blank)", cs => cs.filter(c => !c.hidden).length);
  await expect(page.locator("#stage .gal-page")).toHaveText("1 / 2");
  expect(await visible()).toBe(6);
  await expect(page.locator("#stage .gal-turn").first()).toBeDisabled();
  const h1 = await page.locator("#stage .scr-gallery").evaluate(e => e.getBoundingClientRect().height);
  await page.locator("#stage .gal-turn").last().click();
  await expect(page.locator("#stage .gal-page")).toHaveText("2 / 2");
  expect(await visible()).toBe(2);
  expect(Math.abs(await page.locator("#stage .scr-gallery").evaluate(e => e.getBoundingClientRect().height) - h1)).toBeLessThan(1); // 最後のページでも高さは同じ
  await page.locator("#stage .gal-turn").first().click();
  await expect(page.locator("#stage .gal-page")).toHaveText("1 / 2");
  // 戻る：ギャラリーの画面からタイトルへ
  await pressScreen(page, "戻る");
  expect(await screenButtons(page)).toEqual(["はじめる", "ギャラリー"]);
  // スライド式：横に並べて送る
  await setSources(page, null, cfgOf("スライド"));
  await page.click("#playTop"); await page.waitForTimeout(400);
  await pressScreen(page, "ギャラリー"); await page.waitForTimeout(200);
  const grid = page.locator("#stage .scr-gallery");
  expect(await grid.evaluate(e => e.scrollWidth > e.clientWidth)).toBe(true);
  await page.locator("#stage .gal-turn").last().click();
  await expect.poll(() => grid.evaluate(e => e.scrollLeft)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("デバッグ：閲覧フラグ（CG・通過）を一括で切り替え、表示中の画面にすぐ反映し、一括で変える前に戻せる", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "# はじまり\n本編。\n@終了\n# 秘密\n秘密の話。\n@終了",
    "# CG\n- 一: a.png\n- 二: b.png\n- 三: c.png\n# 画面\n## タイトル\n- ギャラリー: 列=3 縦=40\n- ボタン: はじめる 縦=75 → 開始\n- ボタン: 回想 縦=88 → 回想 秘密 もし 通過.秘密");
  await expect(page.locator("#problems")).not.toContainText("エラー");
  await page.click("#playTop"); await page.waitForTimeout(400);
  const locked = () => page.locator("#stage .gal-cell.locked").count();
  const btns = () => page.$$eval("#stage .screen .scr-btn", bs => bs.filter(b => !b.hidden).map(b => b.textContent));
  expect(await locked()).toBe(3);
  expect(await btns()).toEqual(["はじめる"]);
  await page.click("#dtab-debug");
  await expect(page.locator("#dbgBulkUndo")).toBeHidden();
  // CG をすべて見たことに → ギャラリーがその場で開く
  await page.click('[data-bulk="cg-on"]');
  await expect.poll(locked).toBe(0);
  // ラベルをすべて通過したことに → 回想のボタンが出る
  await page.click('[data-bulk="pass-on"]');
  await expect.poll(() => btns()).toContain("回想");
  expect(await page.evaluate(() => [player.vars["見た.二"], player.vars["通過.秘密"]])).toEqual([true, true]);
  // 一括で変える前に戻す
  await expect(page.locator("#dbgBulkUndo")).toBeVisible();
  await page.click("#dbgBulkUndo");
  await expect.poll(locked).toBe(3);
  expect(await btns()).not.toContain("回想");
  expect(await page.evaluate(() => ["見た.一", "通過.秘密"].some(k => k in player.vars))).toBe(false);
  await expect(page.locator("#dbgBulkUndo")).toBeHidden();
  expect(errors).toEqual([]);
});

test("ラベル名を打っている途中に自動プレビューが走っても、打ちかけの名前の 通過. は残らない", async ({ page }) => {
  const errors = await openEditor(page);
  await setSources(page, "# はじまり\n本編。\n@終了\n# 秘\n秘密の話。", "# 設定\n- タイトル: 打ちかけ");
  // 打ちかけの「秘」の行から自動プレビュー → 通過.秘 が記録される
  await page.evaluate(() => { const t = document.querySelector("#src-scenario"); t.focus(); const i = t.value.indexOf("# 秘") + 3; t.setSelectionRange(i, i); });
  await page.click("#playCursor");
  await expect.poll(() => page.evaluate(() => player.vars["通過.秘"])).toBe(true);
  // 続けて「秘密」まで打つと、もうないラベルの 通過.秘 はブラウザの記録からも消える
  await page.keyboard.type("密");
  await expect.poll(() => page.evaluate(() => "通過.秘" in player.vars)).toBe(false);
  await expect.poll(() => page.evaluate(() => player.vars["通過.秘密"])).toBe(true);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("hagoromo.global.打ちかけ|") || "{}"));
  expect(Object.keys(stored).filter(k => k.startsWith("通過."))).not.toContain("通過.秘");
  expect(errors).toEqual([]);
});

test("日本語入力の変換中は自動プレビューを待ち、確定したときに再生し直す", async ({ page }) => {
  const errors = await openEditor(page);
  await setSources(page, "# はじまり\n本編。", null);
  await page.waitForTimeout(600);
  const starts = () => page.evaluate(() => player.log.filter(e => e.type === "start").length);
  const before = await starts();
  // 変換中の入力（isComposing）
  await page.evaluate(() => { const t = document.querySelector("#src-scenario"); t.value += "\nひみ"; t.dispatchEvent(new InputEvent("input", { isComposing: true })); });
  await page.waitForTimeout(900);
  expect(await starts()).toBe(before);
  // 確定
  await page.evaluate(() => { const t = document.querySelector("#src-scenario"); t.value = t.value.replace(/ひみ$/, "秘密"); t.dispatchEvent(new CompositionEvent("compositionend", { data: "秘密" })); });
  await expect.poll(starts).toBeGreaterThan(before);
  expect(await page.inputValue("#src-scenario")).toContain("秘密");
  expect(errors).toEqual([]);
});

test("シーン回想：# 回想 の一覧・解放・回想ごとの変数・次のラベルで終わる・回想を終えるボタン", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, `# はじまり
@変数 好感度 = 0
本編の始まり。
@ジャンプ 告白
# 告白
@もし 好感度 >= 3
あかね「大好き」
@でなければ
あかね「……」
@ここまで
- 続ける → 余韻
@終了
# 余韻
余韻の一言。
# 後日
後日の話。
@終了`, `# CG
- 告白絵: c.png
# 回想
- 告白の場面: 告白 画像=告白絵 変数=好感度:3
- 秘密: 後日 もし 共通.クリア
# 画面
## タイトル
- ボタン: はじめる 縦=40 → 開始
- ボタン: 回想 縦=60 → 画面 回想一覧
## 回想一覧
- 回想: 列=3 縦=45
- ボタン: 戻る 横=90 縦=92 → 戻る`);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#playTop"); await page.waitForTimeout(400);
  await pressScreen(page, "回想"); await page.waitForTimeout(300);
  const cells = () => page.$$eval("#stage .rec-cell", cs => cs.map(c => (c.classList.contains("locked") ? "？" : "") + c.textContent));
  expect(await cells()).toEqual(["？？？？", "？？？？"]);
  // 始めるラベルを通ったら解放（ここではデバッグで通ったことにする）
  await page.evaluate(() => { player.setVar("通過.告白", true); player.setVar("通過.余韻", true); });
  await expect.poll(cells).toEqual(["告白の場面", "？？？？"]);
  // 回想：変数=好感度:3 で始まり、選択肢で移った先（余韻）は続け、次のラベル（後日）に入ったら終わる
  await page.click('#stage .rec-cell[aria-label="告白の場面"]');
  await expect.poll(() => stageText(page)).toBe("「大好き」");
  await expect(page.locator('#stage .qm [data-qm="recallend"]')).toBeVisible();
  await advanceUntil(page, async () => (await page.locator("#stage .choices button").count()) > 0, { max: 4 });
  await page.locator("#stage .choices button").first().click();
  await expect.poll(() => stageText(page)).toBe("余韻の一言。");
  await advanceUntil(page, async () => (await page.locator("#stage .screen").count()) > 0, { max: 4 });
  expect(await cells()).toEqual(["告白の場面", "？？？？"]); // 回想の一覧に戻った
  expect(await page.evaluate(() => player.vars["好感度"])).toBeUndefined();
  // 途中で「回想を終える」
  await page.click('#stage .rec-cell[aria-label="告白の場面"]');
  await expect.poll(() => stageText(page)).toBe("「大好き」");
  await page.click('#stage .qm [data-qm="recallend"]');
  await expect.poll(cells).toEqual(["告白の場面", "？？？？"]);
  // もし で解放する回想
  await page.evaluate(() => player.setVar("共通.クリア", true));
  await expect.poll(cells).toEqual(["告白の場面", "秘密"]);
  // 戻る → タイトル。ふつうに遊ぶときは「回想を終える」は出ない
  await pressScreen(page, "戻る");
  await pressScreen(page, "はじめる");
  await expect.poll(() => stageText(page)).toBe("本編の始まり。");
  await expect(page.locator('#stage .qm [data-qm="recallend"]')).toBeHidden();
  expect(errors).toEqual([]);
});

test("### 並べる：出ているボタンだけを詰めて並べ、フラグが変わったら並び直す（横向き・中央揃え・下揃えも）", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "# はじまり\n本編。\n@終了\n# 秘密\n秘密。", `# 画面
## タイトル
### 並べる 縦=50 間隔=12
- ボタン: はじめる → 開始
- ボタン: 回想 → 秘密 もし 共通.クリア
- ボタン: 設定 → 設定
- ボタン: おわる → タイトル
### 並べる 向き=横 横=50 縦=92 間隔=20 揃え=中央
- ボタン: 甲 → 開始
- ボタン: 乙 → 開始 もし 共通.クリア
### 並べる 横=85 縦=80 間隔=10 揃え=下
- ボタン: 丙 → 開始
- ボタン: 丁 → 開始 もし 共通.クリア`);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#playTop"); await page.waitForTimeout(400);
  const pos = () => page.$$eval("#stage .screen .scr-btn", bs => bs.filter(b => !b.hidden).map(b => `${b.textContent}:${b.style.left},${b.style.top}`));
  expect(await pos()).toEqual(["はじめる:50%,50%", "設定:50%,62%", "おわる:50%,74%", "甲:50%,92%", "丙:85%,80%"]);
  // クリアすると「回想」が間に入り、後ろが下にずれる。横の並びは中央に揃え直す
  await page.evaluate(() => player.setVar("共通.クリア", true));
  await expect.poll(pos).toEqual(["はじめる:50%,50%", "回想:50%,62%", "設定:50%,74%", "おわる:50%,86%", "甲:40%,92%", "乙:60%,92%", "丙:85%,70%", "丁:85%,80%"]);
  expect(errors).toEqual([]);
});

test("回想：まだ通っていないルートの選択肢は ？？？ で押せず、ジャンプで未通過のラベルに入ると終える（設定で隠す）", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  const scen = `# 分岐
どちらにする？
- 右へ → エンド1
- 左へ → エンド2
# エンド1
エンド1の話。
@終了
# エンド2
エンド2の話。
@終了
# 寄り道
寄り道の始まり。
@ジャンプ エンド2`;
  const conf = extra => `# 回想
- 分岐
- 寄り道
${extra}# 画面
## タイトル
- 回想: 縦=45`;
  await setSources(page, scen, conf(""));
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#playTop"); await page.waitForTimeout(400);
  await page.evaluate(() => { player.setVar("通過.分岐", true); player.setVar("通過.寄り道", true); player.setVar("通過.エンド1", true); });
  const choices = () => page.$$eval("#stage .choices button", bs => bs.map(b => (b.disabled ? "×" : "") + b.textContent));
  const toChoice = () => advanceUntil(page, async () => (await page.locator("#stage .choices button").count()) > 0, { max: 3 });
  await page.click('#stage .rec-cell[aria-label="分岐"]'); await toChoice();
  await expect.poll(choices).toEqual(["右へ", "×？？？"]);
  await page.keyboard.press("2"); await page.waitForTimeout(150); // 押せない選択肢は数字キーでも選べない
  expect(await choices()).toEqual(["右へ", "×？？？"]);
  await page.locator("#stage .choices button").first().click();
  await expect.poll(() => stageText(page)).toBe("エンド1の話。");
  await advanceUntil(page, async () => (await page.locator("#stage .screen").count()) > 0, { max: 4 });
  // ジャンプで未通過のエンド2に入ろうとしたら、そこで回想を終える
  await page.click('#stage .rec-cell[aria-label="寄り道"]');
  await expect.poll(() => stageText(page)).toBe("寄り道の始まり。");
  await advanceUntil(page, async () => (await page.locator("#stage .screen").count()) > 0, { max: 3 });
  expect(await page.evaluate(() => player.recall)).toBeNull();
  // 設定で隠す
  await setSources(page, scen, conf("# 設定\n- 回想の未開放の選択肢: 隠す\n"));
  await page.click("#playTop"); await page.waitForTimeout(400);
  await page.click('#stage .rec-cell[aria-label="分岐"]'); await toChoice();
  await expect.poll(choices).toEqual(["右へ"]);
  // ふつうに遊ぶときは関係ない
  await page.evaluate(() => { player.start(player.prog, player.cfg, 0); }); await toChoice();
  await expect.poll(choices).toEqual(["右へ", "左へ"]);
  expect(errors).toEqual([]);
});

test("デバッグ：閲覧フラグを1つずつ見て変えられ、回想の名前も出る。しぼりこみ・変える前に戻す", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "# はじまり\n本編。\n@終了\n# 秘密\n秘密の話。\n@終了",
    "# CG\n- 一: a.png\n- 二: b.png\n# 回想\n- 秘密の場面: 秘密\n# 画面\n## タイトル\n- ギャラリー: 列=2 縦=40\n- ボタン: はじめる 縦=75 → 開始\n- ボタン: 回想 縦=88 → 回想 秘密 もし 通過.秘密");
  await page.click("#playTop"); await page.waitForTimeout(400);
  const locked = () => page.locator("#stage .gal-cell.locked").count();
  const btns = () => page.$$eval("#stage .screen .scr-btn", bs => bs.filter(b => !b.hidden).map(b => b.textContent));
  await page.click("#dtab-debug");
  await page.click("#dbgFlags summary");
  const rows = () => page.$$eval("#dbgFlagList label", ls => ls.map(l => (l.querySelector("input").checked ? "■" : "□") + l.textContent.trim()));
  await expect.poll(rows).toEqual(["□一", "□二", "□はじまり", "□秘密 回想: 秘密の場面"]);
  await expect(page.locator("#dbgFlagList")).toContainText("CG（見た.）（0 / 2）");
  // 1つだけ見たことに → ギャラリーのその1枚だけ開く
  await page.check('#dbgFlagList [data-flag="見た.二"]');
  await expect.poll(locked).toBe(1);
  await page.check('#dbgFlagList [data-flag="通過.秘密"]');
  await expect.poll(btns).toContain("回想");
  await expect(page.locator("#dbgFlagList")).toContainText("ラベル（通過.）（1 / 2）");
  // 再生中に通ったラベルも反映される
  await page.evaluate(() => player.setVar("通過.はじまり", true));
  await expect.poll(rows).toEqual(["□一", "■二", "■はじまり", "■秘密 回想: 秘密の場面"]);
  // しぼりこみ（回想の名前でも探せる）
  await page.fill("#dbgFlagFilter", "場面");
  await expect.poll(rows).toEqual(["■秘密 回想: 秘密の場面"]);
  await page.fill("#dbgFlagFilter", "");
  // 外す → 未設定に戻る
  await page.uncheck('#dbgFlagList [data-flag="通過.秘密"]');
  await expect.poll(btns).not.toContain("回想");
  expect(await page.evaluate(() => "通過.秘密" in player.vars)).toBe(false);
  // 変える前に戻す（1つずつ変えたときも戻せる）
  await page.click("#dbgBulkUndo");
  await expect.poll(locked).toBe(2);
  expect(await page.evaluate(() => "見た.二" in player.vars)).toBe(false);
  await expect.poll(rows).toEqual(["□一", "□二", "□はじまり", "□秘密 回想: 秘密の場面"]);
  expect(errors).toEqual([]);
});

test("CG を背景に出している間は、台詞で立ち絵を出さない（表情は覚えておき、CG が終わってから使う）", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, `@背景 教室
あかね「教室で。」
@全退場
@背景 夕焼けCG
あかね(笑)「CG の上では出ない。」
ひかる「ぼくも出ない。」
@キャラ ひかる
ひかる「明示すれば出る。」
@背景 教室
あかね「CG が終わったら出る。」
@終了`, `# キャラクター
## あかね
### 表情
- 通常: a.png
- 笑: a2.png
## ひかる
### 表情
- 通常: h.png
# 背景
- 教室: room.png
# CG
- 夕焼けCG: cg.png`);
  await page.click("#playTop"); await page.waitForTimeout(300);
  const charas = () => page.evaluate(() => player.snapshot().charas.map(c => c.name + ":" + c.face).sort().join(","));
  const go = async text => { await advanceUntil(page, async () => (await stageText(page)) === text, { max: 4 }); };
  await go("「教室で。」"); expect(await charas()).toBe("あかね:通常");
  await go("「CG の上では出ない。」"); expect(await charas()).toBe("");
  expect(await page.locator("#stage .name").textContent()).toBe("あかね");
  await go("「ぼくも出ない。」"); expect(await charas()).toBe("");
  await go("「明示すれば出る。」"); expect(await charas()).toBe("ひかる:通常");
  await go("「CG が終わったら出る。」"); expect(await charas()).toBe("あかね:笑,ひかる:通常");
  // 途中から再生したときも同じ（状態の再現）
  await page.evaluate(() => { player.start(player.prog, player.cfg, player.prog.nodes.findIndex(n => n.line === 6)).catch(() => {}); });
  await expect.poll(() => stageText(page)).toBe("「ぼくも出ない。」");
  expect(await charas()).toBe("");
  expect(errors).toEqual([]);
});

test("入力補完：命令の「項目=」と値、config.md の見出しごとの項目・部品・動作", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "# はじまり\n@キャラ あかね\nあかね「やあ」\n@変数 好感度 = 1\n# 告白\n告白。", `# キャラクター
## あかね
### 表情
- 通常: a.png
- 笑: b.png
# 効果音
- ピコ: se/p.mp3
# CG
- 夕焼け: cg.png
# アニメ
## 揺らす
- 待つ: 100
# 画面
## タイトル
- 画像: 歯車 名前=歯車
- ボタン: はじめる → 開始`);
  const items = () => page.$$eval(".ac:not([hidden]) .ac-item b", bs => bs.map(b => b.textContent));
  // シナリオ：項目= と値
  const ts = page.locator("#src-scenario"), vs = () => ts.inputValue();
  await ts.focus(); await page.keyboard.press("Control+End");
  await page.keyboard.type("\n@キャラ あかね 笑 ");
  expect(await items()).toEqual(expect.arrayContaining(["位置=", "時間="]));
  await page.keyboard.type("位");
  expect(await items()).toEqual(["位置="]);
  await page.keyboard.press("Enter");
  expect(await items()).toEqual(["左", "中央", "右"]);
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
  expect((await vs()).endsWith("@キャラ あかね 笑 位置=中央 ")).toBe(true);
  await page.keyboard.type("位"); expect(await items()).toEqual([]); // 書いた項目は出さない
  await page.keyboard.press("Backspace"); await page.keyboard.type("時"); expect(await items()).toEqual(["時間="]);
  await page.keyboard.press("Escape");
  await page.keyboard.type("\n@動画 OP ス"); expect(await items()).toEqual(["スキップ="]);
  await page.keyboard.press("Enter"); expect(await items()).toEqual(["なし", "あり"]);
  await page.keyboard.press("Escape");

  // config.md：見出しごとに
  const tc = page.locator("#src-config"), vc = () => tc.inputValue();
  await page.click("#tab-config"); await tc.focus(); await page.keyboard.press("Control+End");
  await page.keyboard.type("\n# ");
  expect(await items()).toEqual(expect.arrayContaining(["キャラクター", "BGM", "CG", "回想", "表記", "シナリオ", "設定", "UI"]));
  await page.keyboard.type("設定"); await page.keyboard.press("Escape"); await page.keyboard.type("\n- 公");
  expect(await items()).toEqual(["公開先"]);
  await page.keyboard.press("Enter");
  expect(await items()).toEqual(["itch", "cloudflare", "なし"]);
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
  expect((await vc()).endsWith("- 公開先: cloudflare")).toBe(true);
  await page.keyboard.type("\n- 遊");
  await page.keyboard.press("Enter"); expect(await items()).toEqual(["あり", "なし"]);
  await page.keyboard.press("Escape");
  // キャラ：項目、### 表情・服装、既定の表情
  await page.keyboard.type("\n# キャラクター\n## ひかる\n### ");
  expect(await items()).toEqual(["表情", "服装"]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Home"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("End"); // 「## あかね」の行
  await page.keyboard.type("\n- 既");
  await page.keyboard.press("Enter");
  expect(await items()).toEqual(["通常", "笑"]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+End");
  // 画面：部品の種類 → 項目 → 動作 → 名前、### 並べる
  await page.keyboard.type("\n# 画面\n## メニュー\n### 並べる 揃");
  await page.keyboard.press("Enter"); expect(await items()).toEqual(["上", "中央", "下", "左", "右"]);
  await page.keyboard.press("Escape");
  await page.keyboard.type("\n- ギャ");
  expect(await items()).toEqual(["ギャラリー"]);
  await page.keyboard.press("Enter");
  await page.keyboard.type("形");
  await page.keyboard.press("Enter"); expect(await items()).toEqual(["ページ", "スライド"]);
  await page.keyboard.press("Escape");
  await page.keyboard.type("\n- ボタン: 戻る → ");
  expect(await items()).toEqual(expect.arrayContaining(["開始", "戻る", "画面", "回想", "アニメ", "はじまり", "告白"]));
  await page.keyboard.type("アニメ ");
  expect(await items()).toEqual(["揺らす"]);
  await page.keyboard.type("揺らす; 効果音 ");
  expect(await items()).toEqual(["ピコ"]);
  await page.keyboard.type("ピコ; タイトル もし 通");
  expect(await items()).toEqual(["通過.はじまり", "通過.告白"]);
  await page.keyboard.press("Escape");
  // 回想：ラベル、画像= は CG
  await page.keyboard.type("\n# 回想\n- 告");
  expect(await items()).toEqual(["告白"]);
  await page.keyboard.press("Enter");
  await page.keyboard.type(" 画像=");
  expect(await items()).toEqual(["夕焼け"]);
  await page.keyboard.press("Escape");
  // アニメ：部品の名前と項目
  await page.keyboard.type("\n# アニメ\n## 回す\n- 歯");
  expect(await items()).toEqual(["歯車"]);
  await page.keyboard.press("Enter"); await page.keyboard.type("回");
  expect(await items()).toEqual(["回転="]);
  // 補完の表が、パーサーの名前の表とずれていない（機能を足したときに補完が古くならないように）
  const bad = await page.evaluate(() => {
    const out = [];
    for (const [cmd, os] of Object.entries(CMD_OPTS)) { if (!Object.values(CMD).includes(cmd)) out.push("命令 " + cmd); for (const o of os) if (!KEY[o[0]]) out.push(`@${cmd} ${o[0]}=`); }
    for (const [kind, os] of Object.entries(PART_OPTS)) { if (!Object.values(SCREEN_KIND).includes(kind)) out.push("部品 " + kind); for (const o of os) if (!SCREEN_KEY[o[0]] && !KEY[o[0]]) out.push(`部品 ${kind} ${o[0]}=`); }
    for (const k of Object.keys(SET_VALUES)) if (!Object.values(SETKEY).includes(k)) out.push("設定 " + k);
    for (const k of Object.keys(VOICE_VALUES)) if (!Object.values(VOICEKEY).includes(k)) out.push("ボイス " + k);
    for (const k of Object.keys(UI_VALUES)) if (!Object.values(UIKEY).includes(k)) out.push("UI " + k);
    for (const v of new Set(Object.values(SECTION))) if (!CONFIG_SECTIONS.some(n => SECTION[n.toLowerCase()] === v)) out.push("見出し " + v);
    for (const v of new Set(Object.values(SCREEN_KIND))) if (!PART_OPTS[v]) out.push("部品の項目がない " + v);
    for (const a of SCREEN_ACTIONS) if (parseScreenAction(a[0] + " x").type === "jump" && !/^(開始|戻る|タイトル|設定)$/.test(a[0])) out.push("動作 " + a[0]);
    return out;
  });
  expect(bad).toEqual([]);
  expect(errors).toEqual([]);
});

test("暗転 → 全退場 → 明転 のあとの台詞で、前の文章が一瞬でも見えない", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, `@背景 教室
あかね「前の場面の台詞。」
@暗転 300
@全退場
@背景 廊下
@明転 300
ひかる「次の場面。」
@終了`, `# キャラクター
## あかね
### 表情
- 通常: a.png
## ひかる
### 表情
- 通常: h.png
# 背景
- 教室: r.png
- 廊下: c.png`);
  await page.click("#playTop"); await page.waitForTimeout(300);
  await advanceUntil(page, async () => (await stageText(page)) === "「前の場面の台詞。」", { max: 3 });
  // 暗転でメッセージ枠が隠れたあと、枠が見えている間の文章と名前をすべて記録する
  await page.evaluate(() => {
    window.__seen = [];
    const st = document.querySelector("#stage"), rec = () => { const m = st.querySelector(".msg"); if (m && m.classList.contains("gone")) window.__dark = true; else if (m && window.__dark) window.__seen.push(m.querySelector(".name").textContent + "|" + m.querySelector(".text").textContent); };
    new MutationObserver(rec).observe(st, { subtree: true, attributes: true, childList: true, characterData: true });
    const loop = () => { rec(); if (window.__seen.length < 5000) requestAnimationFrame(loop); }; loop();
  });
  await page.locator("#stage").click();
  await expect.poll(() => stageText(page), { timeout: 5000 }).toBe("「次の場面。」");
  const seen = await page.evaluate(() => window.__seen);
  expect(seen.filter(s => s.includes("前の場面"))).toEqual([]);
  expect(seen.filter(s => s.startsWith("あかね|"))).toEqual([]);
  expect(errors).toEqual([]);
});

test("暗転：メッセージ枠は画面と一緒にフェードして消える（枠の所だけ先に明るくならない）", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, "@背景 教室\nあかね「台詞。」\n@暗転 800\n@明転 0\n次。", "# キャラクター\n## あかね\n### 表情\n- 通常: a.png\n# 背景\n- 教室: r.png");
  await page.click("#playTop"); await page.waitForTimeout(300);
  await advanceUntil(page, async () => (await stageText(page)) === "「台詞。」", { max: 3 });
  const st = () => page.evaluate(() => { const s = document.querySelector("#stage"), m = s.querySelector(".msg"); return { gone: m.classList.contains("gone"), fading: s.classList.contains("ui-fading"), op: +getComputedStyle(m).opacity }; });
  await page.locator("#stage").click();
  await page.waitForTimeout(350);
  const mid = await st();
  expect(mid.gone).toBe(false); expect(mid.fading).toBe(true);
  expect(mid.op).toBeGreaterThan(0.05); expect(mid.op).toBeLessThan(0.95); // 途中まで薄くなっている
  await expect.poll(() => stageText(page), { timeout: 4000 }).toBe("次。");
  const after = await st();
  expect(after.fading).toBe(false); expect(after.op).toBe(1);
  expect(errors).toEqual([]);
});

test("ルビ：ルビのある所まで打ち進めても、文章の位置と折り返しがずれない（横書き・縦書き）", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  for (const dir of ["横", "縦"]) {
    await setSources(page, "あかね「今日は朝から雨が降っていて、窓の外を眺めながら｜何曜日《なんようび》だったかを考えていた。明日はきっと土曜日《どようび》で、学校は休みのはずだ。」",
      `# 設定\n- 文字速度: 40\n# UI\n- 書字方向: ${dir}`);
    await page.click("#playTop");
    // 打っている間、最初の文字と、文章の各文字の位置を記録する
    const samples = await page.evaluate(async () => {
      const t = document.querySelector("#stage .msg .text"), out = [];
      const pos = () => {
        const first = t.firstChild && t.firstChild.nodeType === 3 && t.firstChild.length ? t.firstChild : null;
        if (!first) return null;
        const r = document.createRange(); r.setStart(first, 0); r.setEnd(first, 1); const b = r.getBoundingClientRect();
        return Math.round(b.left) + "," + Math.round(b.top);
      };
      const t0 = performance.now();
      while (performance.now() - t0 < 4500) { const p = pos(); if (p) out.push({ p, ruby: t.querySelectorAll("ruby rt:not(.unrev)").length, len: t.textContent.length }); await new Promise(r => setTimeout(r, 25)); }
      return out;
    });
    expect(samples.some(s => s.ruby === 0)).toBe(true); // ルビの前から
    expect(samples.some(s => s.ruby === 2)).toBe(true); // 2つ目のルビのあとまで見た
    expect(new Set(samples.map(s => s.p)).size).toBe(1); // 最初の文字の位置は一度も変わらない
  }
  // 打ち終わった文章は、ルビと文字だけ（見えない文字は残らない）
  expect(await page.$$eval("#stage .msg .unrev", e => e.length)).toBe(0);
  expect(await page.$$eval("#stage .msg ruby", rs => rs.map(r => r.innerHTML))).toEqual(["何曜日<rt>なんようび</rt>", "土曜日<rt>どようび</rt>"]);
  expect(errors).toEqual([]);
});

test("@ウィンドウ非表示：消してすぐ次へ進み、ウィンドウを戻す前にクリックを待つ。@クリック待ち（途中からの再生では待たない）", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, `@背景 告白CG
あかね「……ありがとう」
@ウィンドウ非表示 200
@待機 300
@背景 告白CG_笑顔 0
@クリック待ち
@背景 告白CG_涙 0
あかね「これからも、よろしくね」
@ウィンドウ非表示 0
- はい → 終わり
- いいえ → 終わり
# 終わり
@ウィンドウ非表示 0
@ウィンドウ表示
おしまい。`, `# キャラクター\n## あかね\n### 表情\n- 通常: a.png\n# CG\n- 告白CG: c1.png\n- 告白CG_笑顔: c2.png\n- 告白CG_涙: c3.png`);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#playTop"); await page.waitForTimeout(300);
  const st = () => page.evaluate(() => ({ gone: document.querySelector("#stage .msg").classList.contains("gone"), bg: player.snapshot().bg, state: player.snapshot().state }));
  const click = () => page.locator("#stage").click({ position: { x: 50, y: 50 } });
  await advanceUntil(page, async () => (await stageText(page)) === "「……ありがとう」", { max: 3 });
  await click();
  // 消したあと、待たずに 待機 → 差分 まで進み、@クリック待ち で止まる
  await expect.poll(st, { timeout: 3000 }).toEqual({ gone: true, bg: "告白CG_笑顔", state: "click" });
  await click();
  // 次の差分まで進み、ウィンドウを戻す前にクリックを待つ
  await expect.poll(st).toEqual({ gone: true, bg: "告白CG_涙", state: "click" });
  await page.waitForTimeout(300);
  expect((await st()).gone).toBe(true);
  await click();
  await expect.poll(() => stageText(page)).toBe("「これからも、よろしくね」");
  expect((await st()).gone).toBe(false);
  // 選択肢の前でも待つ
  await click();
  await expect.poll(st).toMatchObject({ gone: true, state: "click" });
  expect(await page.locator("#stage .choices button").count()).toBe(0);
  await click();
  await expect(page.locator("#stage .choices button")).toHaveCount(2);
  await page.locator("#stage .choices button").first().click();
  // @ウィンドウ表示 の前でも待ち、空のウィンドウを出す
  await expect.poll(st).toMatchObject({ gone: true, state: "click" });
  await click();
  await expect.poll(() => stageText(page)).toBe("おしまい。");
  // 途中から再生したとき（状態の再現）は待たない
  await page.evaluate(() => { player.start(player.prog, player.cfg, player.prog.nodes.findIndex(n => n.line === 8)).catch(() => {}); });
  await expect.poll(() => stageText(page)).toBe("「これからも、よろしくね」");
  expect((await st()).bg).toBe("告白CG_涙");
  // 入力補完に出る
  const ta = page.locator("#src-scenario"); await ta.focus(); await page.keyboard.press("Control+End");
  await page.keyboard.type("\n@ウィンドウ");
  expect(await page.$$eval(".ac:not([hidden]) .ac-item b", bs => bs.map(b => b.textContent))).toEqual(["ウィンドウ非表示", "ウィンドウ表示"]);
  await page.keyboard.press("Escape");
  await page.keyboard.type("\n@クリ");
  expect(await page.$$eval(".ac:not([hidden]) .ac-item b", bs => bs.map(b => b.textContent))).toEqual(["クリック待ち"]);
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
});

test("@効果音 ループ / @効果音停止：止めるまで繰り返し、名前ごとに止められる。途中からの再生で鳴らし直し、終わったら止まる", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await addAssets(page, [["rain.wav", wav(400), "audio/wav"], ["clock.wav", wav(300), "audio/wav"], ["chime.wav", wav(200), "audio/wav"]]);
  await setSources(page, `@効果音 雨音 ループ 音量=0.6
@効果音 時計 ループ=あり
@効果音 雨音 ループ
@効果音 チャイム
一つめ。
@暗転 0
@明転 0
二つめ。
@効果音停止 雨音
三つめ。
@効果音 雨音 ループ
四つめ。
@効果音停止 300
五つめ。`, `# 効果音\n- 雨音: rain.wav\n- 時計: clock.wav\n- チャイム: chime.wav`);
  await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
  await page.click("#playTop");
  const loops = () => page.evaluate(() => player.snapshot().seLoops);
  await expect.poll(() => stageText(page)).toBe("一つめ。");
  expect(await loops()).toEqual(["雨音", "時計"]); // 同じ名前は重ねない
  // 設定の音量がそのままかかる
  await page.evaluate(() => player.setSetting("se", 0.5));
  expect(await page.evaluate(() => player.seLoops.get("雨音").au.volume)).toBeCloseTo(0.5, 5); // 2回目の @効果音 雨音 ループ で音量は 1 に（重ねずに音量だけ変わる）×設定 0.5
  await advanceUntil(page, async () => (await stageText(page)) === "二つめ。");
  expect(await loops()).toEqual(["雨音", "時計"]); // 暗転では止まらない
  await advanceUntil(page, async () => (await stageText(page)) === "三つめ。");
  expect(await loops()).toEqual(["時計"]);
  await advanceUntil(page, async () => (await stageText(page)) === "四つめ。");
  expect(await loops()).toEqual(["時計", "雨音"]);
  await advanceUntil(page, async () => (await stageText(page)) === "五つめ。");
  expect(await loops()).toEqual([]);
  // 途中から再生：その位置でループ中のはずのものを鳴らし直す
  await page.evaluate(() => { player.start(player.prog, player.cfg, player.prog.nodes.findIndex(n => n.line === 10)).catch(() => {}); });
  await expect.poll(() => stageText(page)).toBe("三つめ。");
  expect(await loops()).toEqual(["時計"]);
  await page.evaluate(() => { player.start(player.prog, player.cfg, player.prog.nodes.findIndex(n => n.line === 12)).catch(() => {}); });
  await expect.poll(() => stageText(page)).toBe("四つめ。");
  expect((await loops()).sort()).toEqual(["時計", "雨音"].sort());
  // 最初からやり直すと止まる（タイトルへ戻るのと同じ）
  await page.evaluate(() => { player.start(player.prog, player.cfg, player.prog.nodes.findIndex(n => n.line === 5)).catch(() => {}); });
  await expect.poll(() => stageText(page)).toBe("一つめ。");
  expect(await loops()).toEqual(["雨音", "時計"]);
  await page.evaluate(() => player.reset());
  expect(await loops()).toEqual([]);
  // 入力補完に出る
  const ta = page.locator("#src-scenario"); await ta.focus(); await page.keyboard.press("Control+End");
  await page.keyboard.type("\n@効果音停");
  expect(await page.$$eval(".ac:not([hidden]) .ac-item b", bs => bs.map(b => b.textContent))).toEqual(["効果音停止"]);
  await page.keyboard.press("Escape");
  await page.keyboard.type("\n@効果音 雨音 ル");
  expect(await page.$$eval(".ac:not([hidden]) .ac-item b", bs => bs.map(b => b.textContent))).toContain("ループ");
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
});

test("プレビュー：▶ ラベルから。選んだラベルから再生し、ボタンでもう一度そこから始める", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await setSources(page, `冒頭。
@ジャンプ 二章
# 一章
一章の始まり。
# 二章
二章の始まり。
次の行。`, `# 背景`);
  await expect(page.locator("#playLabelSel option")).toHaveText(["一章", "二章"]);
  await page.selectOption("#playLabelSel", "二章");
  await expect.poll(() => stageText(page)).toBe("二章の始まり。");
  await clickStage(page);
  await expect.poll(() => stageText(page)).toBe("次の行。");
  await page.click("#playLabel");
  await expect.poll(() => stageText(page)).toBe("二章の始まり。");
  await page.selectOption("#playLabelSel", "一章");
  await expect.poll(() => stageText(page)).toBe("一章の始まり。");
  // ラベルがなければ選べない
  await setSources(page, `ラベルなし。`, `# 背景`);
  await page.click("#playTop");
  await expect(page.locator("#playLabel")).toBeDisabled();
  expect(errors).toEqual([]);
});

test("# UI の ルビの間隔・ルビの大きさ：本文からの距離と大きさが変わる（横書き・縦書き）", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  const measure = async (dir, extra) => {
    await setSources(page, "｜漢字《かんじ》のテスト。", `# 設定\n- 文字速度: 0\n# UI\n- 書字方向: ${dir}\n${extra}`);
    await expect(page.locator("#problems")).toContainText("問題は見つかりませんでした");
    await page.click("#playTop");
    await expect.poll(() => stageText(page)).toContain("テスト");
    return page.evaluate(v => {
      const rt = document.querySelector("#stage .msg rt"), base = document.querySelector("#stage .msg ruby").firstChild;
      const rg = document.createRange(); rg.selectNodeContents(rt); const a = rg.getBoundingClientRect();
      const rb = document.createRange(); rb.selectNodeContents(base); const b = rb.getBoundingClientRect();
      const fs = parseFloat(getComputedStyle(rt.parentElement).fontSize);
      return { gap: (v ? a.left - b.right : b.top - a.bottom) / fs, size: parseFloat(getComputedStyle(rt).fontSize) / fs };
    }, dir === "縦");
  };
  for (const dir of ["横", "縦"]) {
    const d0 = await measure(dir, "");
    const far = await measure(dir, "- ルビの間隔: 0.2");
    const near = await measure(dir, "- ルビの間隔: -0.1\n- ルビの大きさ: 0.4");
    expect(d0.size).toBeCloseTo(0.5, 2);
    expect(far.gap - d0.gap).toBeCloseTo(0.2, 1);
    expect(near.gap - d0.gap).toBeCloseTo(-0.1, 1);
    expect(near.size).toBeCloseTo(0.4, 2);
  }
  // 数でなければ注意を出す
  await setSources(page, "あ", "# UI\n- ルビの間隔: 広め");
  await expect(page.locator("#problems")).toContainText("「ルビの間隔」は数で書いてください");
  expect(errors).toEqual([]);
});

test("素材を外す：使っていない素材を1件ずつ・まとめて外せ、サンプルに戻すと素材も消える（開き直しても戻らない）", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await addAssets(page, [["road.png", png(8, 8, () => [120, 160, 200, 255])], ["old1.png", png(8, 8, () => [1, 2, 3, 255])],
    ["old2.png", png(8, 8, () => [4, 5, 6, 255])], ["old3.png", png(8, 8, () => [7, 8, 9, 255])]]);
  await setSources(page, "@背景 road.png\nはじまり。", "# 背景");
  await expect(page.locator("#assetCount")).toHaveText(/素材 4件/);
  await page.click("#tab-assets");
  await expect(page.locator("#ed-assets .rm-asset")).toHaveCount(3);
  // 1件だけ外す
  await page.locator("#ed-assets li", { hasText: "old1.png" }).locator(".rm-asset").click();
  await expect(page.locator("#assetCount")).toHaveText(/素材 3件/);
  await expect(page.locator("#ed-assets .rm-asset")).toHaveCount(2);
  // まとめて外す（2回押す）。使っている素材は残る
  await page.click("#removeUnused"); await expect(page.locator("#assetCount")).toHaveText(/素材 3件/);
  await page.click("#removeUnused");
  await expect(page.locator("#assetCount")).toHaveText(/素材 1件/);
  await expect(page.locator("#removeUnused")).toHaveCount(0);
  await expect.poll(() => page.evaluate(async () => (await loadBrowserAssets()).length)).toBe(1); // ブラウザの保存からも消えた
  // 開き直しても、外した素材は戻らない
  await page.reload(); await expect(page.locator("#stage .msg")).toBeAttached();
  await expect(page.locator("#assetCount")).toHaveText(/素材 1件/);
  expect(await page.evaluate(() => [...new Set([...assets.values()].map(a => a.path))])).toEqual(["road.png"]);
  // サンプルに戻すと素材も消える
  await page.click("#resetSample");
  await expect(page.locator("#resetSample")).toHaveText("もう一度押すと上書き（素材も消えます）");
  await page.click("#resetSample");
  await expect(page.locator("#assetCount")).toHaveText(/素材 0件/);
  await expect.poll(() => page.evaluate(async () => (await loadBrowserAssets()).length)).toBe(0);
  await page.reload(); await expect(page.locator("#stage .msg")).toBeAttached();
  await expect(page.locator("#assetCount")).toHaveText(/素材 0件/);
  expect(errors).toEqual([]);
});

test("画像を試しに表示：読み込んだ画像を立ち絵としてプレビューに出し、元の大きさと表示の倍率を出す", async ({ page }) => {
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await addAssets(page, [["tall.png", png(100, 400, () => [200, 60, 60, 255])], ["big.png", png(600, 1200, () => [60, 60, 200, 255])],
    ["room.png", png(64, 36, () => [90, 90, 90, 255])]]);
  await setSources(page, "@背景 部屋\n@キャラ あかね\nあかね「やあ」", "# キャラクター\n## あかね\n### 表情\n- 通常: tall.png\n# 背景\n- 部屋: room.png");
  await page.click("#playTop");
  await expect.poll(() => stageText(page)).toBe("「やあ」");
  await page.click("#tab-assets");
  await page.selectOption("#tvA", "big.png");
  await page.selectOption("#tvB", "tall.png"); await page.selectOption("#tvBpos", "left");
  await page.selectOption("#tvBg", "room.png");
  await page.click("#tvShow");
  await expect(page.locator("#stage .chara[data-test]")).toHaveCount(2);
  await expect(page.locator("#stage .chara.pos-center[data-test='big.png']")).toHaveCount(1);
  await expect(page.locator("#stage .chara.pos-left[data-test='tall.png']")).toHaveCount(1);
  await expect(page.locator("#stage .msg .name")).toHaveText("試し表示");
  // 1920×1080 の画面では高さ 972px：1200px の画像は 0.81倍、400px の画像は引き伸ばし
  await expect(page.locator("#tvInfo")).toContainText("big.png：元 600×1200px → 1920×1080 の画面で 486×972px（0.81倍）");
  await expect(page.locator("#tvInfo")).toContainText("元の画像より大きく引き伸ばしています");
  // 試し表示の間に選び直すと、すぐ出し直す。メッセージ枠を消せる
  await page.selectOption("#tvB", "");
  await page.uncheck("#tvMsg");
  await expect(page.locator("#stage .chara[data-test]")).toHaveCount(1);
  await expect(page.locator("#stage .msg")).toHaveClass(/gone/);
  // 再生に戻す
  await page.click("#tvBack");
  await expect.poll(() => stageText(page)).toBe("「やあ」");
  await expect(page.locator("#stage .chara[data-test]")).toHaveCount(0);
  // 一覧のファイル名を押しても出せる
  await page.locator("#ed-assets code.tvl", { hasText: "tall.png" }).first().click();
  await expect(page.locator("#stage .chara[data-test='tall.png']")).toHaveCount(1);
  expect(await page.inputValue("#tvA")).toBe("tall.png");
  expect(errors).toEqual([]);
});

test("音を試しに再生：BGM・効果音を鳴らし、音量を変えると鳴っている音にかかり、その音量の命令をコピーできる", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors = await openEditor(page);
  await page.uncheck("#autoPreview");
  await addAssets(page, [["daily.wav", wav(3000), "audio/wav"], ["chime.wav", wav(300), "audio/wav"], ["extra.wav", wav(300), "audio/wav"]]);
  await setSources(page, "@BGM 日常\n@効果音 チャイム\nはじまり。", "# BGM\n- 日常: daily.wav\n# 効果音\n- チャイム: chime.wav");
  await page.click("#tab-assets");
  await expect(page.locator("#stItem optgroup")).toHaveCount(3);
  await expect(page.locator("#stCmd")).toHaveText("@BGM 日常"); // 初期値の 0.8 なら 音量= は書かない
  await page.click("#stPlay");
  await expect(page.locator("#stPlay")).toHaveText("■ 止める");
  expect(await page.evaluate(() => ({ loop: ST.au.loop, vol: ST.au.volume, paused: ST.au.paused }))).toEqual({ loop: true, vol: 0.8, paused: false });
  // 音量を変えると、鳴っている音にすぐかかる
  await page.locator("#stVol").evaluate(el => { el.value = "0.35"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await expect(page.locator("#stVolN")).toHaveText("0.35");
  await expect(page.locator("#stCmd")).toHaveText("@BGM 日常 音量=0.35");
  expect(await page.evaluate(() => ST.au.volume)).toBeCloseTo(0.35, 5);
  await page.click("#stCopy");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("@BGM 日常 音量=0.35");
  await page.click("#stPlay");
  await expect(page.locator("#stPlay")).toHaveText("▶ 鳴らす");
  expect(await page.evaluate(() => ST.au)).toBe(null);
  // 効果音は1回だけ鳴らし、終わったらボタンが戻る
  await page.selectOption("#stItem", "se:チャイム");
  await expect(page.locator("#stCmd")).toHaveText("@効果音 チャイム");
  await page.click("#stPlay");
  expect(await page.evaluate(() => ST.au.loop)).toBe(false);
  await expect(page.locator("#stPlay")).toHaveText("▶ 鳴らす", { timeout: 5000 });
  // 登録していないファイルは、ファイル名で書く。鳴らし方を選べる
  await page.selectOption("#stItem", "file:extra.wav");
  await page.selectOption("#stAs", "bgm");
  await expect(page.locator("#stCmd")).toHaveText("@BGM extra.wav");
  // 一覧の音のファイル名を押しても鳴らせる
  await page.locator("#ed-assets code.tvl[data-snd]", { hasText: "chime.wav" }).first().click();
  await expect(page.locator("#stItem")).toHaveValue("se:チャイム");
  await page.evaluate(() => stStop());
  expect(errors).toEqual([]);
});
