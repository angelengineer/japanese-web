#!/usr/bin/env python3
"""Build gramatica/index.html and the navigation inside each grammar ficha.

    python3 scripts/build_gramatica.py          # rebuild index + ficha navigation
    python3 scripts/build_gramatica.py --list   # title and JLPT level of every ficha
    python3 scripts/build_gramatica.py --grep といっても 確かに   # which fichas mention it

The study order lives in gramatica/bloques.json: thematic blocks, each with its
fichas in the order they are meant to be studied. Every gramatica/NN-*.html must
appear there exactly once; the build fails otherwise.

The fichas are hand-written pages. Their shared look lives in css/tokens.css
(the site palette, light and dark) and css/ficha.css (layout and the common
components); a ficha's own <style> holds only its figure-specific rules. This
script maintains three generated regions in each ficha, delimited by HTML
comments so a rebuild replaces them in place: <!--gen-head--> (title, fonts and
the shared stylesheets, before the ficha's own <style> so that one wins),
<!--gen-top--> (back to the index) after <body>, and <!--gen-bottom-->
(previous / next ficha) before <footer>. Edit everything else by hand.
Stdlib only. Files are rewritten only when their content changes.
"""
import argparse
import hashlib
import html
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DIR = ROOT / "gramatica"
BLOCKS = DIR / "bloques.json"
INDEX = DIR / "index.html"

FONTS = ("https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700"
         "&family=Noto+Serif+JP:wght@500;700&display=swap")
ASSETS = ["css/tokens.css", "css/style.css", "css/ficha.css", "css/library.css",
          "js/site.js", "js/grammar.js", "css/fuji.svg", "css/mark.svg"]


def asset_version():
    """Cache-busting stamp: GitHub Pages lets browsers keep CSS for 10 minutes."""
    h = hashlib.sha1()
    for name in ASSETS:
        h.update((ROOT / name).read_bytes())
    return h.hexdigest()[:10]


def log(msg):
    print(msg, file=sys.stderr)


def text(pattern, src, readings=False):
    """Plain text of the first match; furigana dropped unless `readings`."""
    m = re.search(pattern, src, re.S)
    if not m:
        return ""
    s = m.group(1) if readings else re.sub(r"<rt>.*?</rt>", "", m.group(1))
    return html.unescape(re.sub(r"<[^>]+>", "", s)).strip()


def meta(path):
    src = path.read_text()
    return {
        "name": path.name,
        "title": text(r"<h1[^>]*>(.*?)</h1>", src),
        "title_rt": text(r"<h1[^>]*>(.*?)</h1>", src, readings=True),
        "sub": text(r'class="sub">(.*?)</div>', src),
        "rom": text(r'class="rom">(.*?)</div>', src),
        "cat": text(r'class="cat">(.*?)</span>', src),
        "level": text(r'class="tag">(.*?)</span>', src).replace("JLPT ", ""),
    }


def load():
    blocks = json.loads(BLOCKS.read_text())
    listed = [n for b in blocks for n in b["fichas"]]
    on_disk = {p.name for p in DIR.glob("[0-9][0-9]-*.html")}
    dupes = {n for n in listed if listed.count(n) > 1}
    missing = [n for n in listed if n not in on_disk]
    unlisted = sorted(on_disk - set(listed))
    if dupes or missing or unlisted:
        for n in sorted(dupes):
            log(f"listed twice in bloques.json: {n}")
        for n in missing:
            log(f"in bloques.json but no such file: {n}")
        for n in unlisted:
            log(f"not in any block of bloques.json: {n}")
        sys.exit(1)
    fichas = {n: meta(DIR / n) for n in listed}
    return blocks, fichas


def region(src, tag, content, anchor, before=True):
    """Replace <!--tag-->...<!--/tag--> or insert it next to `anchor`."""
    block = f"<!--{tag}-->{content}<!--/{tag}-->"
    pat = re.compile(rf"<!--{tag}-->.*?<!--/{tag}-->", re.S)
    if pat.search(src):
        return pat.sub(lambda _: block, src, count=1)
    m = re.search(anchor, src)
    if not m:
        sys.exit(f"anchor {anchor!r} not found while inserting {tag}")
    i = m.start() if before else m.end()
    sep = "\n"
    return src[:i] + (block + sep if before else sep + block) + src[i:]


def esc(s):
    # The fichas are pure ASCII outside Japanese text; keep it that way.
    return html.escape(s, quote=True).encode("ascii", "xmlcharrefreplace").decode()


def jp(s):
    return html.escape(s, quote=True)


def write(path, content):
    if path.exists() and path.read_text() == content:
        return False
    path.write_text(content)
    return True


def build_ficha(f, block, prev, nxt, v):
    path = DIR / f["name"]
    src = path.read_text()
    head = (f"\n<title>{jp(f['title'])} &middot; Gram&aacute;tica</title>\n"
            f'<link rel="preconnect" href="https://fonts.googleapis.com">\n'
            f'<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
            f'<link href="{FONTS}" rel="stylesheet">\n'
            f'<link rel="stylesheet" href="../css/tokens.css?v={v}">\n'
            f'<link rel="stylesheet" href="../css/ficha.css?v={v}">\n'
            f'<link rel="icon" href="../css/mark.svg">\n'
            f'<script src="../js/site.js?v={v}"></script>\n'
            f'<script defer src="../js/grammar.js?v={v}"></script>\n')
    top = (f'<nav class="gnav" id="top"><a href="index.html#{block["id"]}">&larr; Gram&aacute;tica</a>'
           f'<span>{block["id"]} &middot; {esc(block["title"])}</span>'
           f'<button hidden class="save" data-sheet="{f["name"]}"></button></nav>')
    links = []
    if prev:
        links.append(f'<a class="prev" href="{prev["name"]}"><small>&larr; Anterior</small>'
                     f'<span class="jp">{jp(prev["title"])}</span></a>')
    if nxt:
        links.append(f'<a class="next" href="{nxt["name"]}"><small>Siguiente &rarr;</small>'
                     f'<span class="jp">{jp(nxt["title"])}</span></a>')
    bottom = (f'<nav class="gpn">{"".join(links)}</nav>'
              '<a class="to-top" href="#top">Volver arriba &uarr;</a>')
    src = region(src, "gen-head", head, r"<style>|</head>")
    src = region(src, "gen-top", top, r"<body[^>]*>", before=False)
    src = region(src, "gen-bottom", bottom, r"<footer>")
    return write(path, src)


def level_range(label):
    """Include N4 in sheets marked N5 – N3."""
    numbers = [int(x) for x in re.findall(r"N(\d)", label)]
    return [f"N{i}" for i in range(max(numbers), min(numbers) - 1, -1)]


def keywords(name):
    """Include patterns inside grouped sheets (e.g. 〜だらけ in 62)."""
    src = (DIR / name).read_text()
    matches = re.findall(r'<(?:span class="(?:hi|term jp|gloss)"|h2)>(.*?)</(?:span|h2)>', src, re.S)
    terms = [text(r"(.*)", m).strip("〜") for m in matches]
    return " ".join(dict.fromkeys(t for t in terms if 2 <= len(t) <= 50))


def build_index(blocks, fichas, v):
    levels = sorted({lv for f in fichas.values() for lv in level_range(f["level"])}, reverse=True)
    filters = "".join(f'<button data-level="{lv}" aria-pressed="false">{lv}</button>' for lv in levels)
    topics, sections = [], []
    for b in blocks:
        bid = b["id"]
        topics.append(f'<a href="#{bid}"><b>{bid}</b>{jp(b["title"])}<small>{len(b["fichas"])}</small></a>')
        items = []
        for n in b["fichas"]:
            f = fichas[n]
            q = " ".join([n[:-5].replace("-", " "), f["title_rt"], f["rom"], f["cat"],
                          b["title"], keywords(n)])
            items.append(
                f'<li data-q="{jp(q)}" data-levels="{" ".join(level_range(f["level"]))}">'
                f'<a href="{n}"><span class="num">{n[:2]}</span>'
                f'<span><strong lang="ja">{jp(f["title"])}</strong>'
                f'<span class="sub">{jp(f["sub"])}</span></span>'
                f'<span class="lv">{jp(f["level"])}</span></a>'
                f'<button hidden class="save" data-sheet="{n}"></button></li>')
        warn = f'<p>{b["warning"]}</p>' if b.get("warning") else ""
        sections.append(
            f'<section class="block" id="{bid}">\n'
            f'<h2><b>{bid}</b> {jp(b["title"])}</h2>\n'
            f'<details><summary>{jp(b["desc"])}</summary><p>{b["intro"]}</p>{warn}</details>\n'
            f'<ol>\n' + "\n".join(items) + "\n</ol>\n</section>")
    page = TEMPLATE.format(fonts=FONTS, v=v, count=len(fichas), nblocks=len(blocks),
                           filters=filters, topics="\n".join(topics), sections="\n\n".join(sections))
    return write(INDEX, page)


TEMPLATE = """<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Gramática japonesa · Nihongo</title>
<meta name="description" content="Fichas de gramática japonesa en español de N5 a N3 y una selección de N2. Busca por tema, forma o nivel.">
<!-- GENERATED by scripts/build_gramatica.py from bloques.json; do not edit. -->
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="{fonts}" rel="stylesheet">
<link rel="icon" href="../css/mark.svg">
<link rel="stylesheet" href="../css/tokens.css?v={v}">
<link rel="stylesheet" href="../css/style.css?v={v}">
<link rel="stylesheet" href="../css/library.css?v={v}">
<script src="../js/site.js?v={v}"></script>
<script defer src="../js/grammar.js?v={v}"></script>
</head>
<body>
<div class="mast"><div>
    <a class="brand" href="../index.html"><img src="../css/mark.svg" width="36" height="36" alt="">Nihongo</a>
    <nav class="switch" aria-label="Sección"><a href="../index.html">Verbos</a><a href="../adjetivos.html">Adjetivos</a><a href="../gramatica/index.html" aria-current="page">Gramática</a></nav>
    <button type="button" id="theme" aria-label="Cambiar tema"><svg aria-hidden="true" viewBox="0 0 24 24">
      <path class="moon" d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z"/>
      <path class="sun" d="M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4"/>
    </svg></button>
  </div></div>
<header class="hero">
  <div><h1>Gramática <span lang="ja">文法</span></h1>
  <p>{count} fichas en {nblocks} bloques de estudio.</p></div>
</header>
<main class="library">
  <aside>
    <a hidden id="resume"></a>
    <details open id="topics">
      <summary>Temas</summary>
      <nav aria-label="Bloques de estudio">{topics}</nav>
    </details>
  </aside>
  <div>
    <div class="tools" hidden>
      <input id="q" type="search" placeholder="Busca en español, japonés o romaji" aria-label="Buscar ficha" autocomplete="off">
      <div class="filters" role="group" aria-label="Nivel JLPT">
        <button data-level="" aria-pressed="true">Todos</button>{filters}
        <button id="saved" aria-pressed="false">Guardadas</button>
      </div>
      <div class="summary"><span id="count" role="status"></span><button hidden id="clear">Quitar filtros</button></div>
    </div>
    <p id="none" hidden></p>
    {sections}
  </div>
</main>
<footer><a href="#top">Volver arriba ↑</a></footer>
</body>
</html>
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--list", action="store_true", help="print every ficha with its level and title")
    ap.add_argument("--grep", nargs="+", metavar="PATTERN",
                    help="search the fichas' plain text (ruby readings and tags stripped, "
                         "so 確かに matches <ruby>確<rt>たし</rt></ruby>かに); regex allowed")
    args = ap.parse_args()
    blocks, fichas = load()

    if args.grep:
        # Plain text per ficha: drop furigana, tags and entities so a search on
        # the written form works whatever markup the ficha uses.
        for pat in args.grep:
            rx = re.compile(pat)
            hits = 0
            for b in blocks:
                for n in b["fichas"]:
                    src = (DIR / n).read_text(encoding="utf-8")
                    src = re.sub(r"<!--gen-(\w+)-->.*?<!--/gen-\1-->", "", src, flags=re.S)
                    plain = re.sub(r"<rt>.*?</rt>", "", src, flags=re.S)
                    plain = re.sub(r"</?(?:ruby|rb|span|b|i|em|strong|s|u|small)\b[^>]*>", "", plain)
                    plain = html.unescape(re.sub(r"<[^>]+>", " ", plain))
                    plain = re.sub(r"\s+", " ", plain)
                    found = [m.start() for m in rx.finditer(plain)]
                    if found:
                        hits += 1
                        s = found[0]
                        print(f"{pat}  {b['id']} {n:30} x{len(found):<3} …{plain[max(0, s - 25):s + 45]}…")
            if not hits:
                print(f"{pat}  — no ficha")
        return

    if args.list:
        for b in blocks:
            for n in b["fichas"]:
                f = fichas[n]
                print(f"{b['id']}  {n:30} {f['level']:9} {f['title']}  — {f['sub']}")
        return

    v = asset_version()
    order = [(b, fichas[n]) for b in blocks for n in b["fichas"]]
    changed = 0
    for i, (b, f) in enumerate(order):
        prev = order[i - 1][1] if i > 0 else None
        nxt = order[i + 1][1] if i + 1 < len(order) else None
        changed += build_ficha(f, b, prev, nxt, v)
    idx = build_index(blocks, fichas, v)
    log(f"{len(order)} fichas in {len(blocks)} blocks; {changed} fichas updated"
        f"{', index rebuilt' if idx else ''}")


if __name__ == "__main__":
    main()
