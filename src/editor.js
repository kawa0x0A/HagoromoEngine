// ---------- editor (textarea + highlighted overlay) ----------
function hlInline(t) {
  let out = "", last = 0, m;
  const re = /\[([^\[\]]+)\]|\{([^{}\s]+)\}|《[^《》]+》|[｜|]/g;
  while ((m = re.exec(t))) {
    if (m[1] != null) {
      const head = m[1].trim().split(/[\s\u3000]+/)[0].toLowerCase();
      if (!CMD[head]) continue;
    }
    const cls = m[1] != null ? "h-tag" : m[2] != null ? "h-var" : "h-ruby";
    out += esc(t.slice(last, m.index)) + `<span class="${cls}">${esc(m[0])}</span>`; last = re.lastIndex;
  }
  return out + esc(t.slice(last));
}
function hlCmdBody(t) {
  return t.split(/([\s　]+)/).map((tok, k) => {
    if (k === 0) return `<span class="h-cmd">${esc(tok)}</span>`;
    const m = tok.match(/^([^=＝]+)([=＝])(.*)$/);
    return m ? `<span class="h-key">${esc(m[1] + m[2])}</span>${esc(m[3])}` : esc(tok);
  }).join("");
}
// 1行ずつ色を付ける。state は「<!-- … --> の中か」で、次の行に引き継ぐ
function hlScenarioLine(line, inC) {
  const s = line.trimStart(), ind = esc(line.slice(0, line.length - s.length));
  let h;
  if (inC || s.startsWith("<!--")) { inC = !s.includes("-->"); h = `<span class="h-comment">${esc(line)}</span>`; }
  else if (!s) h = "";
  else if (s.startsWith("//")) h = `<span class="h-comment">${esc(line)}</span>`;
  else if (RE_LABEL.test(s)) h = ind + `<span class="h-label">${esc(s)}</span>`;
  else if (s[0] === "@" || s[0] === "＠") h = ind + `<span class="h-cmd">${esc(s[0])}</span>` + hlCmdBody(s.slice(1));
  else if (RE_CHOICE.test(s)) {
    const m = s.match(/^([-*+]\s+)(.*?)(\s*(?:→|->|=>|⇒)\s*)(.*)$/);
    h = ind + (m ? `<span class="h-arrow">${esc(m[1])}</span><span class="h-choice">${esc(m[2])}</span><span class="h-arrow">${esc(m[3])}</span><span class="h-label">${esc(m[4])}</span>`
      : `<span class="h-choice">${esc(s)}</span>`);
  } else {
    const m = s.match(RE_DIALOG);
    if (m) {
      const pre = s.slice(0, s.length - m[3].length);
      const fm = pre.match(/^(.*?)(\s*[（(].*[）)]\s*)?$/);
      h = ind + `<span class="h-speaker">${esc(fm[1])}</span>` + (fm[2] ? `<span class="h-face">${esc(fm[2])}</span>` : "") + hlInline(m[3]);
    } else h = ind + hlInline(s);
  }
  return { html: h, state: inC };
}
function hlConfigLine(line) {
  const s = line.trimStart(), ind = esc(line.slice(0, line.length - s.length));
  let h;
  if (!s) h = "";
  else if (s.startsWith("//") || s.startsWith("<!--")) h = `<span class="h-comment">${esc(line)}</span>`;
  else if (/^#{1,3}\s/.test(s)) h = ind + `<span class="h-head">${esc(s)}</span>`;
  else {
    const m = s.match(/^([-*+]\s+)([@＠].*)$/);
    const kv = s.match(/^([-*+]\s+)(.+?)(\s*[:：]\s*)(.*)$/);
    if (m) h = ind + esc(m[1]) + `<span class="h-cmd">${esc(m[2][0])}</span>` + hlCmdBody(m[2].slice(1));
    else if (kv) h = ind + `<span class="h-arrow">${esc(kv[1])}</span><span class="h-speaker">${esc(kv[2])}</span><span class="h-arrow">${esc(kv[3])}</span>${esc(kv[4])}`;
    else h = ind + esc(s);
  }
  return { html: h, state: false };
}
// 入力欄（textarea）の下に、色を付けた同じ文字を重ねる。書き換えた行だけを作り直す（長いシナリオでも重くしない）
class Editor {
  constructor(root, hlLine) {
    this.root = root; this.pre = root.querySelector("pre"); this.ta = root.querySelector("textarea"); this.hlLine = hlLine; this.cur = null;
    this.lines = []; this.states = []; // 行の文字と、行の始まりの状態
    this.ta.addEventListener("scroll", () => { this.pre.scrollTop = this.ta.scrollTop; });
    this.ta.addEventListener("input", () => this.render());
  }
  get value() { return this.ta.value; }
  set value(v) { this.ta.value = v; this.render(); }
  span(i, html) { const el = document.createElement("span"); el.className = "ln" + (i + 1 === this.cur ? " cur" : ""); el.innerHTML = html || " "; return el; }
  render() {
    const nl = this.ta.value.split("\n"), ol = this.lines, pre = this.pre;
    if (pre.children.length !== ol.length) { this.lines = []; this.states = []; pre.textContent = ""; return this.render(); }
    // 前後の変わっていない行を除いた範囲だけ作り直す
    const max = Math.min(nl.length, ol.length);
    let p = 0; while (p < max && nl[p] === ol[p]) p++;
    let q = 0; while (q < max - p && nl[nl.length - 1 - q] === ol[ol.length - 1 - q]) q++;
    let state = p ? this.states[p] : false;
    const spans = [], states = [];
    for (let i = p; i < nl.length - q; i++) { states.push(state); const r = this.hlLine(nl[i], state); state = r.state; spans.push(this.span(i, r.html)); }
    const tail = ol.length - q, kids = pre.children;
    for (let k = tail - 1; k >= p; k--) kids[k].remove();
    const before = kids[p] || null, frag = document.createDocumentFragment(); spans.forEach(x => frag.append(x));
    pre.insertBefore(frag, before);
    this.lines = nl; this.states.splice(p, tail - p, ...states);
    // 後ろの変わっていない行も、コメントの中かどうかが変わったなら、変わらなくなるところまで作り直す
    for (let i = nl.length - q; i < nl.length && this.states[i] !== state; i++) {
      this.states[i] = state; const r = this.hlLine(nl[i], state); state = r.state; pre.children[i].innerHTML = r.html || " ";
    }
    if (this.states.length > nl.length) this.states.length = nl.length;
    this.pre.scrollTop = this.ta.scrollTop;
  }
  // 再生中の行の印：その行の印だけを付け替える
  setCur(line) {
    if (this.cur === line) return;
    const kids = this.pre.children, old = this.cur;
    this.cur = line;
    if (old && kids[old - 1]) kids[old - 1].classList.remove("cur");
    if (line && kids[line - 1]) kids[line - 1].classList.add("cur");
  }
  caretLine() { return this.ta.value.slice(0, this.ta.selectionStart).split("\n").length; }
  goLine(line) {
    const lines = this.ta.value.split("\n");
    const pos = lines.slice(0, line - 1).reduce((a, l) => a + l.length + 1, 0);
    this.ta.focus(); this.ta.setSelectionRange(pos, pos);
    const el = this.pre.children[line - 1];
    if (el) this.ta.scrollTop = Math.max(0, el.offsetTop - this.ta.clientHeight / 3);
  }
}
