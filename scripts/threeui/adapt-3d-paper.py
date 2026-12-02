"""Generate the Newsstand reader from the verified ThreeUI Original HTML."""
import argparse
import base64
import hashlib
from pathlib import Path
import re
import sys

SOURCE_SHA = "8ec1b71c0dbcafbadf908100ae2a08045d0a1087c00a09d28245ef19366c7353"
ROOT = Path(__file__).resolve().parents[2]


def replace(source, old, new):
    if source.count(old) != 1:
        raise ValueError(f"Expected one occurrence of {old[:72]!r}")
    return source.replace(old, new, 1)


def replace_between(source, start, end, new):
    before, rest = source.split(start, 1)
    _, after = rest.split(end, 1)
    return before + new + end + after


def adapt(bundle):
    original = bundle.split("### `src/shaders/3d-paper/sources/3d-paper.html`\n", 1)[1]
    out = original.split("```html\n", 1)[1].split("\n```", 1)[0] + "\n"
    if hashlib.sha256(out.encode()).hexdigest() != SOURCE_SHA:
        raise ValueError("ThreeUI Original HTML does not match the recorded SHA-256")

    out = '<!doctype html>\n<html lang="en">\n<head>\n' + out
    out = replace(out, "<title>3D Paper</title>", "<title>The XR Times | ImmXrsive</title>")
    out = replace_between(out, '<link rel="icon"', "<style>", "")
    out = replace(out, 'font-family:"Inter",-apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif;',
                  'font-family:"Mona Sans",Arial,sans-serif;')
    out = replace(out, 'font-family:"Inter Tight",sans-serif;', 'font-family:"Mona Sans",Arial,sans-serif;')
    out = replace(out, "</style>", """
[hidden]{display:none!important}
#bg,#dof,#gl,#grain,#grain2,#vig,#hint{visibility:hidden}
.scene-ready #bg,.scene-ready #dof,.scene-ready #gl,.scene-ready #grain,
.scene-ready #grain2,.scene-ready #vig,.scene-ready #hint{visibility:visible}
html:has(body:not(.scene-ready)),body:not(.scene-ready){touch-action:auto}
#hint{bottom:82px}
#reader{position:fixed;inset:0;display:grid;place-items:center;overflow:auto;
  padding:24px 18px 104px;touch-action:pan-y}
#article{width:min(100%,640px);padding:clamp(22px,5vw,48px);background:#f4f0e8;
  color:#241c25;box-shadow:0 22px 70px #0008;overflow-wrap:anywhere}
.scene-ready #reader{position:absolute;width:1px;height:1px;overflow:hidden;
  padding:0;clip-path:inset(50%);pointer-events:none}
.masthead{font:bold clamp(1.8rem,7vw,3.2rem)/1 "Mona Sans",Arial,sans-serif;
  border-bottom:4px solid #e31c79;padding-bottom:.26em}
.edition{display:flex;align-items:center;gap:12px;margin:14px 0 20px}
#category{background:#241c25;color:#ffb0d0;padding:4px 8px;font-size:.82rem;font-weight:700}
#headline{font:bold clamp(1.65rem,5vw,2.7rem)/1.04 "Mona Sans",Arial,sans-serif}
#excerpt{margin-top:16px;line-height:1.55}
#actions{position:fixed;z-index:7;bottom:max(18px,env(safe-area-inset-bottom));
  left:0;right:0;display:flex;flex-wrap:wrap;justify-content:center;gap:8px;padding:0 12px;
  pointer-events:none}
#actions button{pointer-events:auto;font:600 .9rem "Mona Sans",Arial,sans-serif;color:#f4f0e8;
  background:#201520;border:1px solid #ff6fae80;border-radius:999px;padding:10px 16px;
  min-height:44px;cursor:pointer}
#actions button:hover{border-color:#ff6fae;background:#3c1b31}
#actions button:focus-visible{outline:2px solid #ff6fae;outline-offset:3px}
</style>
</head>
<body>""")
    out = replace(out, '<div id="bg"><h1>NOCTURNE</h1></div>',
                  '<div id="bg" aria-hidden="true"><h1>THE XR TIMES</h1></div>')
    out = replace(out, '<canvas id="gl"></canvas>', '<canvas id="gl" aria-hidden="true"></canvas>')
    out = replace(out, '<script>/**', '''<main id="reader">
  <article id="article" aria-labelledby="headline">
    <p class="masthead">THE XR TIMES</p>
    <p class="edition"><span id="category"></span><time id="date"></time></p>
    <h1 id="headline"></h1>
    <p id="excerpt"></p>
  </article>
</main>
<nav id="actions" aria-label="Article actions">
  <button id="back" type="button" autofocus>Back to the world</button>
  <button id="read" type="button" hidden>Read the full story</button>
</nav>
<script>/**''')
    out = replace(out, 'const T = THREE;', r'''
const params = new URLSearchParams(location.search);
const article = {
  category: params.get('category') === 'event' ? 'EVENT' : 'NEWS',
  date: (params.get('date') || '').slice(0, 50),
  headline: (params.get('headline') || 'Newsstand').slice(0, 200),
  excerpt: (params.get('excerpt') || '').slice(0, 400),
};
for (const [key, value] of Object.entries(article)) document.getElementById(key).textContent = value;
const href = params.get('href') || '';
const channel = params.get('channel') || '';
const back = document.getElementById('back');
const read = document.getElementById('read');
const framed = window.parent !== window;
const send = (type, fields = {}) => window.parent.postMessage({type, channel, ...fields}, location.origin);
back.onclick = () => { if (framed) send('immxrsive:paper-close'); else location.assign('/world'); };
if (/^\/updates\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(href)) {
  read.hidden = false;
  read.onclick = () => { if (framed) send('immxrsive:paper-read', {href}); else location.assign(href); };
}
window.addEventListener('keydown', event => {
  if (!framed) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    back.click();
  }
  if (event.key === 'Tab') {
    event.preventDefault();
    const next = event.shiftKey ? (document.activeElement === read ? back : read)
      : (document.activeElement === back ? read : back);
    (read.hidden ? back : next).focus();
  }
});
window.addEventListener('message', event => {
  if (framed && event.source === window.parent && event.origin === location.origin &&
      event.data?.type === 'immxrsive:paper-focus') back.focus();
});
if (params.has('static') || !window.THREE) return;

let failed = false;
function showFallback() {
  failed = true;
  document.body.classList.remove('scene-ready');
}
window.addEventListener('error', showFallback);
window.addEventListener('unhandledrejection', showFallback);
const T = THREE;''')
    out = replace(out, "THE CERTIFICATE — printed on glass", "THE ARTICLE — printed on glass")
    out = replace_between(out, "function signature(", "function drawGlass(", "")
    out = replace_between(out, "  const M=74;", "\n}\n\nfunction makeCertTexture", """  const M=74;
  ctx.fillStyle='#ffffff'; ctx.font='bold 122px Georgia, serif';
  ctx.fillText('THE XR TIMES', M, 225, 1052);
  ctx.fillStyle='#E31C79'; ctx.fillRect(M, 257, 1052, 10);

  ctx.fillStyle='#FF6FAE'; ctx.font='bold 45px system-ui, sans-serif';
  ctx.fillText(article.category, M, 370);
  ctx.fillStyle='#f2f2f0'; ctx.font='500 42px system-ui, sans-serif';
  ctx.fillText(article.date, M+260, 370, 790);

  const headlineSize = article.headline.length > 100 ? 68 : 87;
  ctx.font=`bold ${headlineSize}px Georgia, serif`; ctx.fillStyle='#ffffff';
  const endY = wrapL(ctx, article.headline, M, 535, 1052, headlineSize + 10);
  ctx.fillStyle='rgba(255,255,255,.88)'; ctx.font='42px Georgia, serif';
  wrapL(ctx, article.excerpt, M, endY + 34, 1052, 57);
  ctx.fillStyle='rgba(255,255,255,.26)'; ctx.fillRect(M, 1500, 1052, 2);""")
    if out.count("ctx.fillText(line,x,yy)") != 2:
        raise ValueError("Expected two text-wrap calls")
    out = out.replace("ctx.fillText(line,x,yy)", "ctx.fillText(line,x,yy,maxW)")
    out = replace_between(out, "const renderer = new T.WebGLRenderer(", "renderer.outputEncoding =", """const attributes = {antialias:true, alpha:true, powerPreference:'high-performance', failIfMajorPerformanceCaveat:true};
const gl = canvas.getContext('webgl2', attributes) || canvas.getContext('webgl', attributes);
if (!gl) return;
const info = gl.getExtension('WEBGL_debug_renderer_info');
const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
if (/swiftshader|llvmpipe|softpipe|software|basic render driver|microsoft basic render/i.test(name)) {
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return;
}
canvas.addEventListener('webglcontextlost', showFallback);
const renderer = new T.WebGLRenderer({canvas, context:gl, ...attributes});
""")
    out = replace(out, "'rgba(255,170,120,A)'", "'rgba(255,111,174,A)'")
    out = replace(out, "function frame(){\n  requestAnimationFrame(frame);",
                  "function frame(){\n  if(failed) return;\n  requestAnimationFrame(frame);")
    out = replace(out, "let intro = 0;", "let intro = REDUCED ? 1 : 0;")
    out = replace(out, "  mat.opacity = 1;\n  frame();", """  if (renderer.info.programs.some(program => program.diagnostics?.runnable === false)) {
    showFallback();
    return;
  }
  document.body.classList.add('scene-ready');
  mat.opacity = 1;
  frame();""")
    out = replace_between(out, "if(document.fonts && document.fonts.ready){", "window.__sheet", "boot();\n\n")
    out = out.replace("makeCertTexture", "makeArticleTexture") + "</body>\n</html>\n"
    # Permit exactly the embedded scripts and stylesheet. Canvas grain uses data URLs.
    def hashes(tag):
        return " ".join("'sha256-" + base64.b64encode(hashlib.sha256(block.encode()).digest()).decode() + "'"
                        for block in re.findall(rf"<{tag}>(.*?)</{tag}>", out, re.S))
    policy = (f"default-src 'none'; script-src {hashes('script')}; style-src 'self' {hashes('style')}; font-src 'self'; "
              "img-src data:; base-uri 'none'; form-action 'none'")
    out = replace(out, "<head>\n", f'<head>\n<meta http-equiv="Content-Security-Policy" content="{policy}">\n<link rel="stylesheet" href="./fonts.css">\n')
    return replace(out, "<!doctype html>\n", f"""<!doctype html>
<!-- ThreeUI 3D Paper, Original, source SHA-256 {SOURCE_SHA}.
     Owner-confirmed free to use. Bundled three.js r149 retains its MIT notice. -->
""")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", type=Path, nargs="?", default=ROOT / "third_party/threeui/3d-paper-source.md")
    parser.add_argument("output", type=Path, nargs="?", default=ROOT / "public/world/news-paper.html")
    args = parser.parse_args()
    output = adapt(args.bundle.read_text(encoding="utf-8")).encode()
    if args.output == Path("-"):
        sys.stdout.buffer.write(output)
    else:
        args.output.write_bytes(output)


if __name__ == "__main__":
    main()
