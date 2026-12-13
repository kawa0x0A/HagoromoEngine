// 端末をつなぐ（パソコンとスマホで作品を送り合う）
const { test, expect, devices } = require("@playwright/test");
const { openEditor, setSources, addAssets, png } = require("./helpers");

// 同じ機械の中の2つのブラウザでつなぐので、ローカルの IP を隠す仕組み（mDNS）を切る
test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns"] } });

// QR コードを読み戻す（テスト用の小さな読み取り。型番 1〜6・誤り訂正 M）
function qrDecode(mod) {
  const size = mod.length, v = (size - 17) / 4;
  const fmt = [...Array(15)].map((_, i) => i <= 5 ? mod[i][8] : i === 6 ? mod[7][8] : i === 7 ? mod[8][8] : i === 8 ? mod[8][7] : mod[8][14 - i]);
  const f = fmt.reduce((s, b, i) => s | ((b ? 1 : 0) << i), 0) ^ 0x5412, ecl = f >>> 13, mask = (f >>> 10) & 7;
  const al = v * 4 + 10; // 型番 2〜6 の位置合わせの模様は右下の1つだけ
  const isFn = (x, y) => (x < 9 && y < 9) || (x >= size - 8 && y < 9) || (x < 9 && y >= size - 8) || x === 6 || y === 6 ||
    (v >= 2 && Math.abs(x - al) <= 2 && Math.abs(y - al) <= 2);
  const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
      if (!isFn(x, y)) bits.push(mod[y][x] !== MASK[mask](x, y));
    }
  }
  const cw = []; for (let i = 0; i + 8 <= bits.length; i += 8) cw.push(bits.slice(i, i + 8).reduce((s, b) => (s << 1) | (b ? 1 : 0), 0));
  const ECC = [-1, 10, 16, 26, 18, 24, 16], BLK = [-1, 1, 1, 1, 2, 2, 4];
  let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; }
  const raw = Math.floor(r / 8), nb = BLK[v], el = ECC[v], nShort = nb - raw % nb, shortLen = Math.floor(raw / nb);
  const lens = [...Array(nb)].map((_, i) => shortLen - el + (i < nShort ? 0 : 1)), blocks = lens.map(() => []);
  let k = 0;
  for (let i = 0; i < Math.max(...lens); i++) for (let j = 0; j < nb; j++) if (i < lens[j]) blocks[j].push(cw[k++]);
  const data = blocks.flat(), db = data.flatMap(b => [...Array(8)].map((_, i) => (b >>> (7 - i)) & 1));
  const read = (o, n) => db.slice(o, o + n).reduce((s, b) => (s << 1) | b, 0);
  const mode = read(0, 4), len = read(4, 8), out = [];
  for (let i = 0; i < len; i++) out.push(read(12 + i * 8, 8));
  return { ecl, mode, text: Buffer.from(out).toString("utf8") };
}

test("QR コード：誤り訂正と形式情報が規格の値と合い、作った QR コードを読み戻せる", async ({ page }) => {
  const errors = await openEditor(page);
  const r = await page.evaluate(() => ({
    // 規格の例（型番1-M「01234567」）のデータから作る誤り訂正の符号
    ecc: qrRsRemainder([0x10, 0x20, 0x0c, 0x56, 0x61, 0x80, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11], qrRsDivisor(10)),
    fmt0: qrFormatBits(0).toString(2).padStart(15, "0"),
    mods: ["https://kawa0x0a.github.io/HagoromoEngine/#link=ABC234", "http://localhost:4173/index.html#link=XYZ789", "A"].map(t => qrEncode(t)),
  }));
  expect(r.ecc.map(b => b.toString(16).padStart(2, "0")).join(" ")).toBe("a5 24 d4 c1 ed 36 c7 87 2c 55");
  expect(r.fmt0).toBe("101010000010010");
  const texts = ["https://kawa0x0a.github.io/HagoromoEngine/#link=ABC234", "http://localhost:4173/index.html#link=XYZ789", "A"];
  r.mods.forEach((m, i) => {
    const d = qrDecode(m);
    expect(d).toEqual({ ecl: 0, mode: 4, text: texts[i] });
  });
  expect(r.mods[0].length).toBe(33); // 型番4
  expect(errors).toEqual([]);
});

test("端末をつなぐ：コードでつなぎ、作品を送り合い、届いていない素材だけを送る。受け取る前に戻せる", async ({ browser }) => {
  const pcCtx = await browser.newContext({ baseURL: "http://localhost:4173", viewport: { width: 1360, height: 860 } });
  const { defaultBrowserType, ...iphone } = devices["iPhone 13"];
  const spCtx = await browser.newContext({ ...iphone, baseURL: "http://localhost:4173" });
  const pc = await pcCtx.newPage(), sp = await spCtx.newPage();
  // 合図の中継をテストの中で行う（ntfy.sh の代わり。送った本人にも届く）
  const sent = [];
  for (const p of [pc, sp]) {
    await p.exposeFunction("__sigOut", async (topic, s) => { sent.push(JSON.parse(s).t); for (const q of [pc, sp]) await q.evaluate(([t, m]) => window.__sigIn(t, m), [topic, s]).catch(() => {}); });
    await p.addInitScript(() => {
      const subs = [];
      window.__sigIn = (t, s) => subs.filter(x => x.t === t).forEach(x => x.cb(JSON.parse(s)));
      window.HAGOROMO_SIGNAL = { iceServers: [], listen: (t, cb) => { const e = { t, cb }; subs.push(e); return Promise.resolve(() => subs.splice(subs.indexOf(e), 1)); },
        send: (t, o) => window.__sigOut(t, JSON.stringify(o)) };
    });
  }
  const pcErr = await openEditor(pc), spErr = await openEditor(sp);
  await pc.uncheck("#autoPreview"); await sp.uncheck("#autoPreview");
  await addAssets(pc, [["akane.png", png(40, 80, () => [200, 60, 60, 255])], ["road.png", png(64, 36, () => [90, 120, 160, 255])]]);
  const longText = "長い文。".repeat(6000); // 分けて送る大きさ
  await setSources(pc, `@背景 通学路\nあかね「おはよう」\n${longText}`, "# 背景\n- 通学路: road.png\n# キャラクター\n## あかね\n### 表情\n- 通常: akane.png");
  // パソコンでコードを出す
  await pc.click("#linkBtn"); await pc.click("#linkHostBtn");
  await expect(pc.locator("#linkQr canvas")).toHaveCount(1);
  const code = (await pc.locator(".lk-code").textContent()).replace(/\s/g, "");
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  // スマホでコードを入れてつなぐ
  await sp.click("#linkBtn"); await sp.fill("#linkCodeIn", code.toLowerCase()); await sp.click("#linkJoinBtn");
  await expect(pc.locator(".lk-ok")).toHaveText("スマホとつながっています。", { timeout: 20000 });
  await expect(sp.locator(".lk-ok")).toHaveText("パソコンとつながっています。");
  await expect(pc.locator("#linkBtn")).toHaveText("スマホとつながっています");
  // パソコン → スマホ：シナリオ・config.md・素材が届く
  await pc.click("#linkPushBtn");
  await expect(sp.locator("#notice")).toContainText("パソコンから受け取りました：シナリオ 1ファイル・素材 2件（新しく届いた素材 2件）", { timeout: 20000 });
  await expect(pc.locator("#notice")).toContainText("スマホへ送りました");
  await expect(sp.locator("#assetCount")).toHaveText(/素材 2件/);
  expect(await sp.inputValue("#src-scenario")).toBe(await pc.inputValue("#src-scenario"));
  expect(await sp.inputValue("#src-config")).toContain("akane.png");
  await expect.poll(() => sp.evaluate(() => document.querySelector("#stage .bgimg") && document.querySelector("#stage .bgimg").style.backgroundImage)).toContain("blob:");
  // スマホでシナリオを直して送り返す：素材は送り直さない
  await setSources(sp, "@背景 通学路\nあかね「スマホで書いた」");
  await sp.click("#linkPushBtn");
  await expect(pc.locator("#notice")).toContainText("スマホから受け取りました：シナリオ 1ファイル・素材 2件（新しく届いた素材 0件）", { timeout: 20000 });
  expect(await pc.inputValue("#src-scenario")).toBe("@背景 通学路\nあかね「スマホで書いた」");
  await expect(pc.locator("#assetCount")).toHaveText(/素材 2件/);
  // 受け取る前に戻す
  await pc.click("#linkUndoBtn");
  await expect(pc.locator("#notice")).toContainText("受け取る前の内容に戻しました");
  expect(await pc.inputValue("#src-scenario")).toContain("あかね「おはよう」");
  // スマホから受け取る（パソコンで頼むと、スマホが送ってくる）
  await pc.click("#linkPullBtn");
  await expect(pc.locator("#notice")).toContainText("スマホから受け取りました", { timeout: 20000 });
  expect(await pc.inputValue("#src-scenario")).toBe("@背景 通学路\nあかね「スマホで書いた」");
  // 切ると、相手にも切れたことが出る
  await pc.click("#linkCut");
  await expect(pc.locator("#linkBtn")).toHaveText("端末とつなぐ");
  await expect(sp.locator("#linkBody")).toContainText("接続が切れました", { timeout: 15000 });
  // スマホで開き直しても、受け取った素材は残っている
  await sp.reload(); await expect(sp.locator("#stage .msg")).toBeAttached();
  await expect(sp.locator("#assetCount")).toHaveText(/素材 2件/);
  expect(sent.filter(t => t === "offer").length).toBe(1);
  expect(pcErr).toEqual([]); expect(spErr).toEqual([]);
  await pcCtx.close(); await spCtx.close();
});

test("端末をつなぐ：QR コードの URL（#link=コード）で開くと、そのままつなぎにいく", async ({ page }) => {
  const sent = [];
  await page.exposeFunction("__sigOut", async (t, s) => { sent.push(JSON.parse(s)); });
  await page.addInitScript(() => { window.HAGOROMO_SIGNAL = { iceServers: [], listen: () => Promise.resolve(() => {}), send: (t, o) => window.__sigOut(t, JSON.stringify(o)) }; });
  await page.route("**/jszip.min.js", r => r.abort());
  await page.goto("/index.html#link=ABC234");
  await expect(page.locator("#linkPanel")).toBeVisible();
  await expect(page.locator("#linkBody")).toContainText("つないでいます…（コード ABC234）");
  await expect.poll(() => sent.map(m => m.t)).toEqual(["hello"]);
  expect(await page.evaluate(() => location.hash)).toBe(""); // コードは URL から消す
});
