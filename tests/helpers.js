// テストの共通処理
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const JSZip = require("jszip");
const { expect } = require("@playwright/test");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(__dirname, ".out");

// エディタを開く。外部サイトから読む部品は node_modules の同じ版に差し替え、Web フォントは読まない
async function openEditor(page) {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/jszip.min.js", r => r.fulfill({ path: path.join(ROOT, "node_modules/jszip/dist/jszip.min.js"), contentType: "text/javascript" }));
  await page.route("**/terser@*/dist/bundle.min.js", r => r.fulfill({ path: path.join(ROOT, "node_modules/terser/dist/bundle.min.js"), contentType: "text/javascript" }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  // MP3 への変換に使う lamejs：LAMEJS_PATH があればそのファイルを使う（ネットにつながらない環境向け）。なければ CDN から読む
  if (process.env.LAMEJS_PATH) await page.route("**/lamejs@*/lame.min.js", r => r.fulfill({ path: process.env.LAMEJS_PATH, contentType: "text/javascript" }));
  await page.goto("/index.html");
  await expect(page.locator("#stage .msg")).toBeAttached();
  await page.waitForTimeout(300);
  return errors;
}

// シナリオと設定を書き換える（編集したのと同じイベントを出す）
async function setSources(page, scenario, config) {
  await page.evaluate(([sc, cf]) => {
    for (const [id, v] of [["#src-scenario", sc], ["#src-config", cf]]) {
      if (v == null) continue;
      const t = document.querySelector(id); t.value = v; t.dispatchEvent(new Event("input"));
    }
  }, [scenario, config]);
  await page.waitForTimeout(700);
}

// PNG を作る（px(x, y) が [r, g, b, a] を返す）
function png(w, h, px) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1) + 1 + x * 4; const c = px(x, y); raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = c[3]; }
  const crcTable = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
// 枠付きの画像（UI の 9 分割表示の確認に使う）
const framePng = (inside, border, bw = 6, size = 64) => png(size, size, (x, y) => (x < bw || y < bw || x >= size - bw || y >= size - bw) ? border : inside);
// 大きさだけ指定したダミー画像（読み込み時間・容量の確認に使う）
const dummyPng = (extraBytes = 0) => Buffer.concat([png(2, 2, () => [200, 80, 80, 255]), Buffer.alloc(extraBytes)]);

// 長さを指定した WAV（ボイスの確認に使う。小さな音のサイン波）
function wav(ms, rate = 8000, ch = 1) {
  const n = Math.round(rate * ms / 1000), bytes = n * 2 * ch, b = Buffer.alloc(44 + bytes);
  b.write("RIFF", 0); b.writeUInt32LE(36 + bytes, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2 * ch, 28); b.writeUInt16LE(2 * ch, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(bytes, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) b.writeInt16LE(Math.round(Math.sin(i / 4) * 800), 44 + (i * ch + c) * 2);
  return b;
}
// テスト用の動画（tests/media）。Playwright の Chromium は H.264 を再生できないため、再生は WebM、MP4 は中身の解析だけに使う
const media = name => fs.readFileSync(path.join(__dirname, "media", name));

async function addAssets(page, files) {
  await page.setInputFiles("#assetFiles", files.map(([name, buffer, mimeType = "image/png"]) => ({ name, buffer, mimeType })));
  await page.waitForTimeout(500);
}

// 書き出した zip を受け取り、テスト用サーバーから開ける場所に展開する
async function exportGame(page, name) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#exportBtn")]);
  const file = await dl.path();
  const buf = fs.readFileSync(file);
  const zip = await JSZip.loadAsync(buf);
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [p, e] of Object.entries(zip.files)) {
    if (e.dir) continue;
    const dest = path.join(dir, p); fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, await e.async("nodebuffer"));
  }
  return { zipPath: file, zip, dir, url: `/tests/.out/${name}/index.html`, notice: await page.textContent("#notice") };
}
// 書き出した index.html から、埋め込まれたゲームのデータを読む
function gameData(dir) {
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  return JSON.parse(html.match(/window\.HAGOROMO_DATA = (\{[\s\S]*?\});<\/script>/)[1]);
}

// 見えている文章（まだ打っていない文字は、場所だけ取って見えなくしてあるので数えない）
const stageText = (page, sel = "#stage .msg .text") => page.$eval(sel, t => { const c = t.cloneNode(true); c.querySelectorAll(".unrev").forEach(x => x.remove()); return c.textContent; });
async function clickStage(page, scope = "#stage") { await page.click(`${scope} .msg`, { force: true }); await page.waitForTimeout(200); }
// 条件を満たすまでメッセージ枠をクリックして進める
async function advanceUntil(page, pred, { max = 30, scope = "#stage" } = {}) {
  for (let k = 0; k < max; k++) { if (await pred()) return true; await clickStage(page, scope); }
  return pred();
}
// 画面定義のボタンを押す（文言か aria-label で探す）
const pressScreen = (page, text, scope = "#stage") => page.evaluate(([t, s]) => {
  const b = [...document.querySelectorAll(`${s} .screen button`)].find(x => !x.closest("[hidden]") && (x.textContent || x.getAttribute("aria-label")) === t);
  if (!b) throw new Error("button not found: " + t); b.click();
}, [text, scope]);
// 画面の（見えている）ボタン。「もし」を満たさない部品は、隠したまま置いてある
const screenButtons = (page, scope = "#stage") => page.$$eval(`${scope} .screen button`, bs => bs.filter(x => !x.closest("[hidden]")).map(x => x.textContent || x.getAttribute("aria-label")));
const debugState = async page => (await page.innerText("#dbgState")).replace(/\s+/g, " ");

module.exports = { ROOT, OUT, openEditor, setSources, png, wav, media, framePng, dummyPng, addAssets, exportGame, gameData,
  stageText, clickStage, advanceUntil, pressScreen, screenButtons, debugState };
