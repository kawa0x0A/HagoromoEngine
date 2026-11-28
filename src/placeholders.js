/*#if placeholders*/
// ---------- placeholders ----------
function hue(s) { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h % 360; }
const xml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
const svgUri = svg => "data:image/svg+xml," + encodeURIComponent(svg);
function phBg(name) {
  const h = hue(name);
  return svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${h},42%,74%)"/><stop offset="1" stop-color="hsl(${(h + 35) % 360},32%,40%)"/></linearGradient></defs>
<rect width="1600" height="900" fill="url(#g)"/>
<path d="M0 640 L260 560 L520 610 L820 515 L1100 600 L1360 540 L1600 590 V900 H0Z" fill="hsl(${h},28%,28%)" opacity=".35"/>
<text x="800" y="400" text-anchor="middle" font-family="sans-serif" font-size="72" font-weight="bold" fill="#fff" opacity=".9">${xml(name)}</text>
<text x="800" y="460" text-anchor="middle" font-family="sans-serif" font-size="28" fill="#fff" opacity=".65">背景（仮の画像）</text></svg>`);
}
function phChara(name, face, color) {
  const c = /^#[0-9a-f]{3,8}$/i.test(color || "") ? color : `hsl(${hue(name)},55%,62%)`;
  return svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 1000">
<path d="M70 1000 C70 720 140 590 250 590 C360 590 430 720 430 1000Z" fill="${c}" opacity=".92"/>
<rect x="215" y="500" width="70" height="110" rx="30" fill="${c}" opacity=".8"/>
<circle cx="250" cy="390" r="145" fill="${c}"/>
<circle cx="250" cy="390" r="145" fill="#fff" opacity=".18"/>
<text x="250" y="408" text-anchor="middle" font-family="sans-serif" font-size="56" font-weight="bold" fill="#fff">${xml(face || "")}</text>
<text x="250" y="800" text-anchor="middle" font-family="sans-serif" font-size="58" font-weight="bold" fill="#fff" opacity=".95">${xml(name)}</text></svg>`);
}
function phLayer(name) {
  const h = hue(name);
  return svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" width="320" height="180">
<rect x="2" y="2" width="316" height="176" rx="14" fill="hsl(${h},55%,60%)" opacity=".85" stroke="#fff" stroke-width="3" stroke-dasharray="10 6"/>
<text x="160" y="100" text-anchor="middle" font-family="sans-serif" font-size="30" font-weight="bold" fill="#fff">${xml(name)}</text></svg>`);
}
/*#else*/
// 素材がすべて揃っているゲームでは、仮画像を作る仕組みを入れない
const BLANK_IMG = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const phBg = () => BLANK_IMG, phChara = () => BLANK_IMG, phLayer = () => BLANK_IMG;
/*#end*/
