# Hagoromo Engine のアイコン（brand/icon.svg）を作るスクリプト
# 使い方: python3 brand/make_icon.py
# 夜空・月の輪・霞雲・きらめきの中を、半透明の羽衣が流れる。羽衣は中心線と幅から形を計算する。
import math, os

def bez(p, t):
    a, b, c, d = p; mt = 1 - t
    return tuple(mt**3*a[i] + 3*mt*mt*t*b[i] + 3*mt*t*t*c[i] + t**3*d[i] for i in range(2))

def ribbon(segs, width, cuts=(), steps=36):
    """中心線（3次ベジェの列）と幅の関数 width(u)（u は長さの割合 0〜1）から、布の輪郭を作る。
    cuts（長さの割合）で区切った部分ごとの輪郭（表地・裏地を交互に塗るため）と、ひだの線も返す"""
    pts = []
    for k, s in enumerate(segs):
        for j in range(0 if k == 0 else 1, steps + 1):
            pts.append(bez(s, j / steps))
    L = [0.0]
    for i in range(1, len(pts)):
        L.append(L[-1] + math.dist(pts[i], pts[i - 1]))
    tot = L[-1]
    left, right = [], []
    for i, p in enumerate(pts):
        a = pts[max(0, i - 1)]; b = pts[min(len(pts) - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]; n = math.hypot(dx, dy) or 1
        nx, ny = -dy / n, dx / n; w = width(L[i] / tot) / 2
        left.append((p[0] + nx * w, p[1] + ny * w)); right.append((p[0] - nx * w, p[1] - ny * w))
    path = lambda ps: "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in ps)
    outline = path(left + right[::-1]) + " Z"
    idx = lambda u: min(range(len(L)), key=lambda i: abs(L[i] / tot - u))
    bounds = [0] + [idx(c) for c in cuts] + [len(pts) - 1]
    pieces = [path(left[a:b + 2] + right[a:b + 2][::-1]) + " Z" for a, b in zip(bounds, bounds[1:])]
    folds = []
    for f in (0.3, 0.62, 0.82):  # 布の中のひだ：中心線と縁のあいだの線
        folds.append(path([(p[0] * (1 - f) + l[0] * f, p[1] * (1 - f) + l[1] * f) for p, l in zip(pts, left)]))
        folds.append(path([(p[0] * (1 - f) + r[0] * f, p[1] * (1 - f) + r[1] * f) for p, r in zip(pts, right)]))
    return outline, path(left), path(right), pieces, folds

def twist_width(base, tip, twists, tip_len=0.12):
    """裾は細く、ねじれる所で一度細くなる幅"""
    def w(u):
        e = min(u, 1 - u)
        t = math.sin(math.pi / 2 * min(1, e / tip_len)) ** 1.2
        v = tip + (base - tip) * t
        for c, depth, spread in twists:
            v *= 1 - depth * math.exp(-((u - c) / spread) ** 2)
        return v
    return w

# 羽衣1：右上から流れ込み、左下で大きく翻って右下へ抜ける
main_segs = [
    ((506, 48), (450, 70), (400, 150), (340, 236)),
    ((340, 236), (286, 312), (196, 300), (136, 352)),
    ((136, 352), (70, 410), (120, 478), (226, 452)),
    ((226, 452), (320, 428), (400, 392), (520, 420)),
]
MAIN_TW = [(0.30, 0.78, 0.035), (0.62, 0.8, 0.03)]
main, main_l, main_r, main_pcs, main_folds = ribbon(main_segs, twist_width(52, 10, MAIN_TW), cuts=[c for c, _, _ in MAIN_TW])
# 羽衣2：左から中央を横切る薄い帯（羽衣1と交差して重なりを作る）
sub_segs = [
    ((-20, 318), (90, 270), (190, 332), (300, 300)),
    ((300, 300), (380, 276), (430, 250), (530, 268)),
]
SUB_TW = [(0.55, 0.75, 0.04)]
sub, sub_l, sub_r, sub_pcs, sub_folds = ribbon(sub_segs, twist_width(32, 6, SUB_TW, 0.18), cuts=[c for c, _, _ in SUB_TW])

def sparkle(cx, cy, r, w):
    return (f"M{cx} {cy-r} L{cx+w} {cy-w} L{cx+r} {cy} L{cx+w} {cy+w} "
            f"L{cx} {cy+r} L{cx-w} {cy+w} L{cx-r} {cy} L{cx-w} {cy-w} Z")

def petal(x, y, s, rot):
    return (f'<path d="M0 0 C4 -6 12 -6 15 0 C10 5 4 5 0 0 Z" '
            f'transform="translate({x} {y}) rotate({rot}) scale({s})" fill="#f2d9ee" opacity=".9"/>')

def cloud(x, y, flip=False):
    """霞雲：段違いの角丸の帯を重ね、帯の中に細い切れ込みを入れる"""
    bars = [(0, 0, 150), (40, 25, 134), (-14, 50, 118)]
    out = []
    for dx, dy, w in bars:
        bx = (x - dx - w) if flip else (x + dx)
        out.append(f'<rect x="{bx}" y="{y + dy}" width="{w}" height="24" rx="12" fill="url(#kasumi)"/>')
    for dx, dy, w in bars[:2]:  # 切れ込み
        bx = (x - dx - w) if flip else (x + dx)
        sx = bx + (18 if flip else w * 0.35)
        out.append(f'<rect x="{sx:.0f}" y="{y + dy + 10}" width="{w * 0.55:.0f}" height="5" rx="2.5" fill="#262c86" opacity=".85"/>')
    return "".join(out)

stars = [(96, 120, 2.2), (170, 70, 1.6), (300, 92, 1.8), (430, 168, 1.5), (60, 250, 1.6),
         (452, 330, 1.8), (210, 400, 1.5), (360, 470, 1.4), (300, 208, 1.4)]
dots = "".join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#ffffff" opacity=".85"/>' for x, y, r in stars)

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <title>Hagoromo Engine</title>
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#151a5c"/>
      <stop offset=".55" stop-color="#232a86"/>
      <stop offset="1" stop-color="#2d2f8f"/>
    </linearGradient>
    <radialGradient id="violet" cx=".05" cy="1" r=".75">
      <stop offset="0" stop-color="#9a6be0" stop-opacity=".75"/>
      <stop offset="1" stop-color="#9a6be0" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="silk" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".85"/>
      <stop offset=".45" stop-color="#c9c2ff" stop-opacity=".62"/>
      <stop offset="1" stop-color="#7f9bf0" stop-opacity=".55"/>
    </linearGradient>
    <linearGradient id="silk2" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#b9a6ff" stop-opacity=".55"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity=".7"/>
    </linearGradient>
    <linearGradient id="back" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8f86f0" stop-opacity=".6"/>
      <stop offset="1" stop-color="#5b74e0" stop-opacity=".55"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe9b8"/>
      <stop offset="1" stop-color="#e7b77a"/>
    </linearGradient>
    <linearGradient id="kasumi" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#cfc8f4"/>
      <stop offset="1" stop-color="#fbf1e4"/>
    </linearGradient>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>
    <clipPath id="tile"><rect width="512" height="512" rx="112"/></clipPath>
  </defs>
  <g clip-path="url(#tile)">
    <rect width="512" height="512" fill="url(#sky)"/>
    <rect width="512" height="512" fill="url(#violet)"/>
    {dots}
    <!-- 月の輪 -->
    <circle cx="300" cy="268" r="162" fill="none" stroke="url(#gold)" stroke-width="10" opacity=".25" filter="url(#soft)"/>
    <circle cx="300" cy="268" r="162" fill="none" stroke="url(#gold)" stroke-width="3" opacity=".9"/>
    <!-- 羽衣：ぼかした光を下に敷き、表地と裏地を交互に塗った半透明の布を重ねる -->
    <g filter="url(#glow)" opacity=".5"><path d="{main}" fill="#d9d4ff"/><path d="{sub}" fill="#d9d4ff"/></g>
    {"".join(f'<path d="{p}" fill="url(#{"silk2" if k % 2 == 0 else "back"})"/>' for k, p in enumerate(sub_pcs))}
    {"".join(f'<path d="{f}" fill="none" stroke="#ffffff" stroke-width="1" opacity=".28"/>' for f in sub_folds)}
    <path d="{sub_l}" fill="none" stroke="#ffffff" stroke-width="1.5" opacity=".6"/>
    {"".join(f'<path d="{p}" fill="url(#{"silk" if k % 2 == 0 else "back"})"/>' for k, p in enumerate(main_pcs))}
    {"".join(f'<path d="{f}" fill="none" stroke="#ffffff" stroke-width="1.2" opacity=".3"/>' for f in main_folds)}
    <path d="{main_l}" fill="none" stroke="#ffffff" stroke-width="2.2" opacity=".85"/>
    <path d="{main_r}" fill="none" stroke="#ffffff" stroke-width="1.2" opacity=".45"/>
    <!-- 霞雲（羽衣より手前） -->
    <g opacity=".92">{cloud(-30, 150)}</g>
    <g opacity=".9">{cloud(542, 402, flip=True)}</g>
    <!-- きらめき -->
    <g fill="#fff6dc">
      <path d="{sparkle(206, 140, 30, 4)}" filter="url(#soft)" opacity=".7"/>
      <path d="{sparkle(206, 140, 26, 3)}"/>
      <path d="{sparkle(398, 432, 18, 2.5)}"/>
    </g>
    <circle cx="206" cy="140" r="5" fill="#ffffff"/>
    {petal(250, 300, 1.1, -30)}{petal(110, 200, 0.9, 20)}{petal(392, 338, 1.0, -60)}{petal(150, 470, 0.9, 10)}
  </g>
</svg>
'''
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "icon.svg"), "w", encoding="utf-8").write(svg)
print("brand/icon.svg を書き出しました")
