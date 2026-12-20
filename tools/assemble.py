# src/ の部品を連結して、リポジトリ直下の index.html を作る
# 使い方: python3 tools/assemble.py
import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
B=os.path.join(ROOT,'src')
b=lambda f:open(os.path.join(B,f),encoding='utf-8').read()
def jsafe(t): return t.replace("<!--", "\\x3C!--").replace("<script>", "\\x3Cscript>")
import re
# /*#if 機能*/ … /*#else*/ … /*#end*/ を「全機能を入れた状態」に変換する（エディタ自身が動かす分）
def all_on(src):
    out, stack, last = [], [], 0
    for m in re.finditer(r'/\*#(if\s+[\w|]+|else|end)\*/', src):
        if all(stack): out.append(src[last:m.start()])
        t = m.group(1)
        if t.startswith('if'): stack.append(True)
        elif t == 'else': stack[-1] = not stack[-1]
        else: stack.pop()
        last = m.end()
    assert not stack, 'unclosed #if'
    out.append(src[last:])
    return ''.join(out)
for f in ['player.js','boot.js','player-shell.css','parse.js','placeholders.js']:
    assert '</script' not in b(f), f
engine = jsafe(b('parse.js') + '\n' + b('placeholders.js') + '\n' + b('player.js'))
editor = jsafe('\n'.join(b(f) for f in ['validate.js','editor.js','samples.js','wiring.js','files.js','assist.js','outline.js','proof.js','convert.js','build.js','voice.js','parts.js','testview.js','link.js','media.js','debug.js','release.js','project.js']))
out=f'''{b('head.html')}<style id="hagoromo-stage-css">{all_on(b('stage.css'))}</style>
<script type="text/plain" id="hagoromo-stage-css-src">{b('stage.css')}</script>

{b('markup.html')}

<script id="hagoromo-engine">
"use strict";
{all_on(engine)}
</script>
<script type="text/plain" id="hagoromo-engine-src">
"use strict";
/* Hagoromo engine: parser, asset planner, loader, player. Exported games get this with unused features removed. */
{engine}
</script>
<script type="text/plain" id="hagoromo-player-css">{b('player-shell.css')}</script>
<script type="text/plain" id="hagoromo-boot">{b('boot.js')}</script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"></script>
<script>
"use strict";
/* Hagoromo editor */
{editor}
showTab("scenario");
play(1, false);
</script>
'''
open(os.path.join(ROOT,'index.html'),'w',encoding='utf-8').write(out)
print(len(out))
