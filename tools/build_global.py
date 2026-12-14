#!/usr/bin/env python3
"""Build the English world edition of HaniaFlight into global/dist/.

  global/dist/index.html   the whole game in English (window.HF_GLOBAL=true), no service worker, no outside links
  global/dist/vendor/      three.js
  global/dist/models/      the pilot figure
  global/dist/img/planes/  plane pictures

The Hebrew source in src/ stays the one source. Every Hebrew string, template and HTML text run is looked up
in global/en.json (Hebrew source text -> English) and replaced. A Hebrew text with no entry stops the build,
so a new Hebrew line in the game has to get its English line too.

The world edition is meant for game portals (CrazyGames and the like): English only, relative paths,
no links out of the game, no install prompts and no multiplayer.

Run:  python3 tools/build_global.py   (and  --zip  for a portal upload zip in global/)
"""
import os, re, sys, json, shutil, subprocess, zipfile

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
read = lambda p: open(os.path.join(root, p), encoding='utf8').read()
HEB = re.compile(r'[֐-׿]')


# ---------------------------------------------------------------- finding text in the sources
def js_literals(s):
    """(start, end, quote) of every string and template literal; skips comments and regex literals"""
    i, n, out, prev = 0, len(s), [], ''
    while i < n:
        c = s[i]
        if c == '/' and s[i + 1:i + 2] == '/':
            j = s.find('\n', i); i = n if j < 0 else j; continue
        if c == '/' and s[i + 1:i + 2] == '*':
            j = s.find('*/', i + 2); i = n if j < 0 else j + 2; continue
        if c == '/' and prev and prev in '(,=:[!&|?{};+-*%<>~^':
            j, cls = i + 1, False
            while j < n:
                if s[j] == '\\': j += 2; continue
                if s[j] == '[': cls = True
                elif s[j] == ']': cls = False
                elif s[j] == '/' and not cls: break
                elif s[j] == '\n': break
                j += 1
            i, prev = j + 1, 'a'; continue
        if c in '\'"':
            j = i + 1
            while j < n and s[j] != c:
                if s[j] == '\\': j += 1
                j += 1
            out.append((i + 1, j, c)); i, prev = j + 1, 'a'; continue
        if c == '`':
            j = i + 1
            while j < n and s[j] != '`':
                if s[j] == '\\': j += 2; continue
                if s[j] == '$' and s[j + 1] == '{':
                    j = skip_expr(s, j + 1) + 1; continue
                j += 1
            out.append((i + 1, j, '`')); i, prev = j + 1, 'a'; continue
        if not c.isspace(): prev = c if not (c.isalnum() or c in '_$') else 'a'
        i += 1
    return out


def skip_expr(s, k):
    """s[k] is the '{' of a ${...}; returns the index of its closing '}'"""
    d, n = 0, len(s)
    while k < n:
        ch = s[k]
        if ch == '{': d += 1
        elif ch == '}':
            d -= 1
            if d == 0: return k
        elif ch in '\'"':
            q = ch; k += 1
            while s[k] != q:
                if s[k] == '\\': k += 1
                k += 1
        elif ch == '`':
            k += 1; dd = 0
            while not (s[k] == '`' and dd == 0):
                if s[k] == '\\': k += 1
                elif s[k:k + 2] == '${': dd += 1
                elif s[k] == '}' and dd > 0: dd -= 1
                k += 1
        k += 1
    return k


INLINE = {'b', 'i', 'em', 'strong', 'kbd', 'a', 'br', 'span', 'small', 'code', 'u', 'sup', 'sub', 'bdi', 'bdo', 'abbr', 'mark', 'q', 's'}


def html_units(s):
    """(start, end, kind) of HTML text runs (with their inline tags) and attribute values that hold Hebrew"""
    out, i, n, run = [], 0, len(s), None

    def flush(end):
        nonlocal run
        if run is not None:
            seg = s[run:end]
            if HEB.search(seg):
                a = run + len(seg) - len(seg.lstrip()); b = end - (len(seg) - len(seg.rstrip()))
                out.append((a, b, 'h'))
        run = None
    while i < n:
        if s.startswith('<!--', i):
            flush(i); i = s.find('-->', i) + 3; continue
        if s[i] == '<':
            m = re.match(r'<(/?)([a-zA-Z0-9]+)([^>]*)>', s[i:])
            if not m:
                if run is None: run = i
                i += 1; continue
            tag = m.group(2).lower()
            if tag in ('style', 'script') and not m.group(1):
                flush(i); j = s.find('</' + tag, i); i = s.find('>', j) + 1; continue
            for am in re.finditer(r'(\w[\w-]*)="([^"]*)"', m.group(3)):
                if HEB.search(am.group(2)):
                    a = i + m.start(3) + am.start(2); out.append((a, a + len(am.group(2)), 'attr'))
            if tag in INLINE:
                if run is None: run = i
            else:
                flush(i)
            i += len(m.group(0)); continue
        if run is None and not s[i].isspace(): run = i
        i += 1
    flush(n)
    return out


# ---------------------------------------------------------------- replacing text
EN = json.load(open(os.path.join(root, 'global/en.json'), encoding='utf8'))
missing = []


def esc_quote(t, q):
    """escape every q in t that is not escaped already"""
    out, i = [], 0
    while i < len(t):
        if t[i] == '\\':
            out.append(t[i:i + 2]); i += 2; continue
        out.append('\\' + q if t[i] == q else t[i]); i += 1
    return ''.join(out)


def esc_template(t):
    """escape backticks outside ${...} in a template body"""
    out, i = [], 0
    while i < len(t):
        if t[i] == '\\':
            out.append(t[i:i + 2]); i += 2; continue
        if t.startswith('${', i):
            j = skip_expr(t, i + 1); out.append(t[i:j + 1]); i = j + 1; continue
        out.append('\\`' if t[i] == '`' else t[i]); i += 1
    return ''.join(out)


def en(src, where):
    if src in EN: return EN[src]
    missing.append((where, src)); return src


def tr_js(s, where):
    spans = [(a, b, q) for a, b, q in js_literals(s) if HEB.search(s[a:b])]
    for a, b, q in reversed(spans):
        t = en(s[a:b], where)
        t = esc_template(t) if q == '`' else esc_quote(t, q)
        s = s[:a] + t + s[b:]
    return s


def tr_html(s, where):
    spans = [(a, b, k) for a, b, k in html_units(s)]
    for m in re.finditer(r'<script[^>]*>(.*?)</script>', s, re.S):
        spans += [(m.start(1) + a, m.start(1) + b, q) for a, b, q in js_literals(m.group(1)) if HEB.search(m.group(1)[a:b])]
    for a, b, k in sorted(spans, reverse=True):
        t = en(s[a:b], where)
        if k == 'attr': t = t.replace('"', '&quot;')
        elif k in '\'"': t = esc_quote(t, k)
        elif k == '`': t = esc_template(t)
        s = s[:a] + t + s[b:]
    return s


# Hebrew regular expressions: what they become in English. They test or rewrite English text now.
NEVER = '/(?!)/g'
REGEX = {
    'src/core.js': [
        ('/^מגדל/', '/^(Hatzerim )?Tower/'),
        ('/הזנקה! רשאי להמריא( ממסלול 09)?/', '/scramble! cleared for takeoff( runway 09)?/i'),
        ('/רשאי להמריא( ממסלול 09)?/', '/cleared for takeoff( runway 09)?/i'),
        ('/פטיש אחת/g', '/Hammer One/g'),
    ],
    'src/game.js': [
        # voice commands, in the same order (the first match wins)
        ('/(שחרר|בטל) נעילה/', '/unlock|(release|cancel|drop) (the )?lock/i'),
        ('/שתיים.*(תקוף|תקיפה)/', '/two.*attack/i'),
        ('/שתיים.*(חופשי|ציד|כסה|כיסוי)/', '/two.*(free|hunt|cover)/i'),
        ('/שתיים.*(מבנה|חזור)/', '/two.*(formation|rejoin|return)/i'),
        ('/מגדל.*נחית|בקשה לנחיתה/', '/tower.*land|request(ing)? landing/i'),
        ('/מגדל.*המרא|בקשה להמראה/', '/tower.*take ?off|request(ing)? take ?off/i'),
        ('/כן נסע|גלגלים/', '/gear|wheels/i'),
        ('/מדפים/', '/flaps/i'),
        ('/נעל|נעילה|מטרה הבאה/', '/lock|next target/i'),
        ('/מאסטר|חמש|נצור/', '/master|arm|safe/i'),
        ('/נורים|פלרים/', '/flares?/i'),
        ('/מוץ/', '/chaff/i'),
        ('/מפה/', '/map/i'),
        ('/טייס אוטומטי/', '/auto ?pilot/i'),
        ('/דלת תדלוק/', '/refuel(l)?ing door|tanker door/i'),
        ('/התקרבות|מתדלק/', '/join|tanker/i'),
        ('/שיבוש/', '/jam(ming)?/i'),
        ('/(^|\\s)וו(\\s|$)|וו בלימה/', '/hook/i'),
        ('/התנעה|התנע/', '/relight|restart/i'),
        ('/משקפת/', '/night vision|goggles/i'),
        ('/השלך/', '/jettison/i'),
        ('/טיל מכ"?ם|אמרם|מכ"ם|מכם/', '/radar missile|amraam|radar/i'),
        ('/פייתון|טיל חום|תרמי/', '/heat|infrared|ir missile|sidewinder/i'),
        ('/תותח/', '/gun/i'),
        ('/פצצ|קרקע|דלילה|טיל ים|טילי ים/', '/bomb|ground|cruise|anti-ship/i'),
        ('/מבט|מצלמה/', '/view|camera/i'),
        ('/השהי|עצור משחק/', '/pause/i'),
        ('/ריסט|אתחול/', '/reset/i'),
        # how the speech voice reads abbreviations (English needs none of the Hebrew ones)
        ('/כטב"מי/g', NEVER), ('/כטב"מים/g', NEVER), ('/כטב"ם/g', NEVER), ('/נ"מ/g', NEVER),
        ('/מכ"ם/g', NEVER), ('/ק"מ/g', NEVER), ('/מיג-29/g', NEVER),
        ('/מסלול 09/g', '/runway 09/g'),
        # who is speaking: a different voice for each
        ('/^מגדל/', '/^(Hatzerim )?Tower/'),
        ('/^מדריך/', '/^Instructor/'),
        ('/^שתיים/', '/^Two/'),
        ('/^(ראש צוות|מכווין|צוות חימוש)/', '/^(Crew chief|Marshaller|Arming crew)/'),
        ('/^מוביל/', '/^Lead/'),
    ],
    'src/net.js': [
        ('/^בקר/', '/^Control/'),
        ('/לא עונה|לא ניתן להתחבר|נכשל/', "/isn't answering|Can't connect|failed/"),
    ],
}


def tr_regex(s, f):
    for a, b in REGEX.get(f, []):
        if a not in s: sys.exit(f'{f}: regex {a} not found')
        s = s.replace(a, b)
    return s


def src_js(f):
    return tr_js(tr_regex(read(f), f), f)


# ---------------------------------------------------------------- the page
PLANES = '''      <button id="pF15" data-opt="plane" data-val="F15I">F-15E Strike Eagle</button>
      <button id="pF16" data-opt="plane" data-val="F16I">F-16C Fighting Falcon</button>
      <button id="pF35" data-opt="plane" data-val="F35I">F-35A Lightning II</button>
      <button id="pF35C" data-opt="plane" data-val="F35C">F-35C Lightning II (carrier)</button>
      <button id="pF15C" data-opt="plane" data-val="F15C">F-15J Eagle</button>
      <button id="pM346" data-opt="plane" data-val="M346">M-346 Master (trainer)</button>
      <button id="pRAF" data-opt="plane" data-val="RAFALE">Rafale C</button>
      <button id="pTYP" data-opt="plane" data-val="TYPHOON">Typhoon FGR4</button>
      <button id="pGRI" data-opt="plane" data-val="GRIPEN">JAS 39 Gripen C</button>
'''


def cut(s, a, b, new=''):
    """replace from the line holding a through the line holding b (inclusive)"""
    i = s.index(a); i = s.rindex('\n', 0, i) + 1
    j = s.index(b, i); j = s.index('\n', j) + 1
    return s[:i] + new + s[j:]


def head_global():
    h = read('src/head.html')
    h = h.replace('<!--@MAINT_BTN@-->\n', '').replace('<!--@MAINT_UI@-->\n', '').replace('/*@MAINT_CSS@*/\n', '')
    h = re.sub(r'<link rel="stylesheet"[^>]*fonts\.googleapis[^>]*>\n', '', h)     # no outside fonts
    h = cut(h, '<button id="pF15"', '<button id="pM346"', PLANES)
    h = cut(h, '<div id="more360"', '<a href="https://hania360.com/?ref=flight"', '')
    h = h.replace('    </div>\n    </div>\n    <div class="tab" data-tab="camp"', '    </div>\n    <div class="tab" data-tab="camp"', 1)
    h = cut(h, '<button id="install"', '<a id="apk"', '')
    h = cut(h, '/* Private usage counts', "navigator.share=function(d){s('share')", '')
    h = h.replace('  <script>\n</script>\n', '')
    h = h.replace('<button id="mpBtn" class="mpbtn">', '<button id="mpBtn" class="mpbtn" hidden>')
    h = h.replace('<button id="mFly" data-opt="mission" data-val="flyover">', '<button id="mFly" data-opt="mission" data-val="flyover" hidden>')
    h = re.sub(r' <a href="https://hania360\.com/\?ref=flight-debrief"[^<]*</a>', '', h)
    for k in ('id="more360"', 'id="install"', 'id="apk"', 'sendBeacon', 'flight-debrief'):
        if k in h: sys.exit('head.html: could not remove ' + k)
    h = tr_html(h, 'src/head.html')
    h = h.replace('<div id="app" dir="rtl">', '<div id="app" dir="ltr">').replace('dir="rtl"', 'dir="ltr"').replace('direction:rtl', 'direction:ltr')
    return h


def build():
    head = head_global()
    core = src_js('src/core.js')
    game = src_js('src/game.js').replace('/*@HD@*/', read('src/hd.js')).replace('/*@VO@*/', read('src/vo.js')) \
        .replace('/*@NET@*/', src_js('src/net.js')).replace('/*@UFC@*/', src_js('src/ufc.js')).replace('/*@MAINT@*/', '')
    # dead paths in this edition (multiplayer and Hania points are off), cleared so no outside address is left
    for a, b in (("['mp.json','https://raw.githubusercontent.com/l2005l/HaniaFlight2026/main/mp.json']", '[]'),
                 ('https://pass.hania360.com/api/points/flight', ''), ('https://pass.hania360.com/?return=', '#')):
        if a not in game: sys.exit('could not clear ' + a)
        game = game.replace(a, b)
    if missing:
        for w, t in missing: print('no English for', w, repr(t[:80]))
        sys.exit(f'{len(missing)} Hebrew texts have no English entry in global/en.json')
    # the world edition keeps its own saves, apart from the Hebrew game on the same site
    store = lambda s: re.sub(r"(['\"`])haniaflight-", r'\1haniaflight-en-', s)
    core, game = store(core), store(game)
    head = re.sub(r"(['\"`])haniaflight-", r'\1haniaflight-en-', head)
    assert '</script' not in core and '</script' not in game
    i = head.index('<div id="app"')
    page = ('<!doctype html>\n<html lang="en" dir="ltr">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover,user-scalable=no">\n'
            '<style>body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>\n'
            '<link rel="icon" href="img/icon.png">\n'
            + head[:i] + '</head>\n<body>\n' + head[i:]
            + '<script>window.HF_GLOBAL=true;</script>\n<script src="vendor/three.min.js"></script>\n<script>\n'
            'requestAnimationFrame(function(){setTimeout(function(){\nwindow.RAAM=(function(){\n' + core + '\nreturn RAAM;})();\n'
            + game + '\n},30);});\n</script>\n</body>\n</html>\n')
    page = page.replace('__BUILD__', 'world')
    out = os.path.join(root, 'global/dist')
    if os.path.isdir(out): shutil.rmtree(out)
    os.makedirs(out + '/vendor'); os.makedirs(out + '/models'); os.makedirs(out + '/img/planes')
    open(out + '/index.html', 'w', encoding='utf8').write(page)
    for f in ('vendor/three.min.js', 'vendor/GLTFLoader.js', 'models/pilot.glb'):
        if os.path.exists(os.path.join(root, f)): shutil.copy(os.path.join(root, f), os.path.join(out, f))
    for f in os.listdir(os.path.join(root, 'img/planes')):
        shutil.copy(os.path.join(root, 'img/planes', f), os.path.join(out, 'img/planes', f))
    shutil.copy(os.path.join(root, 'icons/icon-192.png'), os.path.join(out, 'img/icon.png'))
    check(page)
    print('global/dist/index.html', len(page), 'bytes')
    return out


def check(page):
    """the script has to parse, and nobody should meet Hebrew or a link out of the game"""
    js = re.findall(r'<script>\n(.*?)</script>', page, re.S)[-1]
    tmp = os.path.join(root, 'global/.check.js')
    open(tmp, 'w', encoding='utf8').write(js)
    r = subprocess.run(['node', '--check', tmp], capture_output=True, text=True)
    os.remove(tmp)
    if r.returncode: sys.exit('the English script does not parse:\n' + r.stderr[:2000])
    # every element the script reaches with $('id') has to be on the page, apart from the ones this edition
    # leaves out on purpose (the code checks for those before it touches them)
    ids = set(re.findall(r'\bid="([^"]+)"', page)) | set(re.findall(r"\.id=['\"]([^'\"]+)['\"]", page))
    gone = sorted(set(re.findall(r"\$\('([A-Za-z0-9_-]+)'\)", js)) - ids - {'apk', 'install'})
    if gone: sys.exit('the script reaches elements that are not on the English page: ' + ', '.join(gone))
    # any Hebrew left (a code comment is harmless; anything else needs an entry in en.json)
    left = sorted(set(m.group(0).strip() for m in re.finditer(r'[^\n]{0,40}[֐-׿]+[^\n]{0,20}', page)))
    if left:
        print(len(left), 'places still hold Hebrew:')
        for t in left[:40]: print('   ', t)
    links = sorted(set(re.findall(r'https?://[a-z0-9.-]+', page)) - {'http://www.w3.org'})
    print('outside addresses left in the page:', ', '.join(links) or 'none')


if __name__ == '__main__':
    out = build()
    if '--zip' in sys.argv:
        z = os.path.join(root, 'global/haniaflight-world.zip')
        with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as f:
            for d, _, fs in os.walk(out):
                for n in fs: f.write(os.path.join(d, n), os.path.relpath(os.path.join(d, n), out))
        print(z, os.path.getsize(z), 'bytes')
