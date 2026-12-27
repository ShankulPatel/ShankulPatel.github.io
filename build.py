"""Builds the website from content/*.json.   Usage:  python build.py

Writes the HTML pages, sitemap.xml and robots.txt into this folder. Edit the
JSON files, not the generated HTML. Uses only the Python standard library.
"""
import hashlib
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def load(name):
    return json.loads((ROOT / "content" / name).read_text(encoding="utf-8"))


S, SIZES = load("site.json"), load("image-sizes.json")
C = S["contact"]
PAGES = [
    ("index.html", "Home"), ("about.html", "About"), ("research.html", "Research"),
    ("blogs.html", "Blogs & Reviews"),
]
BLANK = 'target="_blank" rel="noopener"'
esc = html.escape


def asset(path):
    """Add a content hash so browsers never mix old and new CSS or JS."""
    return f"{path}?v={hashlib.md5((ROOT / path).read_bytes()).hexdigest()[:8]}"


def img(name, alt, cls="", eager=False):
    w, h = SIZES[name]
    load_attr = 'fetchpriority="high"' if eager else 'loading="lazy"'
    c = f' class="{cls}"' if cls else ""
    return f'<img{c} src="assets/img/{name}.webp" width="{w}" height="{h}" alt="{esc(alt)}" {load_attr} decoding="async">'


def photo(name, alt):
    """An image that opens in the full-size viewer."""
    return f'<button class="photo" type="button" data-full="assets/img/{name}.webp" aria-label="Enlarge photo: {esc(alt)}">{img(name, alt)}</button>'


def copy_btn(bib):
    return f'<button class="link" type="button" data-copy="{esc(bib)}">Copy BibTeX</button>' if bib else ""


# ---------- sections ----------

def publications():
    out = []
    for p in S["publications"]:
        authors = ", ".join(f"<strong>{esc(a)}</strong>" if a == S["name"] else esc(a) for a in p["authors"])
        venue = f'<p class="venue"><em>{esc(p["venue"])}</em></p>' if p["venue"] else ""
        meta = "".join(f"<div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in [
            ("Area", esc(p["area"])), ("Type", esc(p["type"])), ("Affiliation", esc(p["affiliation"])), ("DOI", esc(p["doi"]))] if v)
        meta = f'<dl class="meta">{meta}</dl>' if meta else ""
        links = ""
        if p["doi"]:
            links += f'<a class="link" href="https://doi.org/{p["doi"]}" {BLANK}>Read paper</a>'
        if p["pdf"]:
            links += f'<a class="link" href="{p["pdf"]}" {BLANK}>PDF</a>'
        links += copy_btn(p["bibtex"])
        links = f'<p class="links">{links}</p>' if links else ""
        out.append(f'''<article class="pub rv" data-tags="{esc(p["status"])}">
<div class="pub-year">{p["year"]}<span class="status {p["status"].lower()}">{esc(p["status"])}</span></div>
<div><h3>{esc(p["title"])}</h3><p class="authors">{authors}</p>{venue}{meta}{links}</div></article>''')
    return "".join(out)


def filters(values, label):
    values = list(dict.fromkeys(values))
    if len(values) < 2:
        return ""
    b = "".join(f'<button type="button" data-filter="{esc(v)}" aria-pressed="false">{esc(v)}</button>' for v in values)
    return f'<div class="filters" role="group" aria-label="{label}"><button type="button" data-filter="" aria-pressed="true">All</button>{b}</div>'


def topics():
    left = "".join(f'<li><button type="button" data-topic="{t["id"]}" aria-pressed="false">{esc(t["name"])}</button></li>' for t in S["interests"])
    right = "".join(
        f'<li data-topics="{" ".join(l["topics"])}"><a href="{l["href"]}"><span>{esc(l["name"])}</span><small>{esc(l["kind"])}</small></a></li>'
        for l in S["links"])
    return f'<div class="map" id="map"><svg aria-hidden="true"></svg><ul class="map-topics">{left}</ul><ul class="map-items">{right}</ul></div>'


def project_rows():
    rows = "".join(
        f'<li><a href="research.html#projects" data-i="{i}"><small>{esc(p["kind"])}, {esc(p["years"])}</small><span>{esc(p["title"])}</span></a></li>'
        for i, p in enumerate(S["projects"]))
    pics = "".join(img(p["image"], p["alt"], "on" if i == 0 else "") for i, p in enumerate(S["projects"]))
    return f'<div class="showcase"><ul>{rows}</ul><div class="stage">{pics}</div></div>'


def projects_full():
    out = []
    for i, p in enumerate(S["projects"]):
        facts = "".join(f"<div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in p["facts"])
        desc = f'<p>{p["description"]}</p>' if p["description"] else ""
        out.append(f'''<details class="project rv"{" open" if i == 0 else ""}><summary><small>{esc(p["kind"])}, {esc(p["years"])}</small><h3>{esc(p["title"])}</h3></summary>
<div class="project-body">{photo(p["image"], p["alt"])}<div>{desc}<dl class="meta">{facts}</dl></div></div></details>''')
    return "".join(out)


def activities():
    out = []
    for a in S["activities"]:
        pics = "".join(photo(n, alt) for n, alt in a["images"])
        out.append(f'''<article class="event rv"><div class="event-text"><p class="when">{a["date"]}</p><h3>{esc(a["title"])}</h3><p class="where">{esc(a["place"])}</p><p>{a["text"]}</p></div>
<div class="mosaic n{len(a["images"])}">{pics}</div></article>''')
    return "".join(out)


def about_home():
    hl = "".join(f'<li class="rv">{"<strong>" + h["big"] + "</strong>" if h["big"] else ""}<div><h3>{h["title"]}</h3><p>{h["detail"]}</p></div></li>' for h in S["highlights"])
    return f'''<section class="band tint" id="about" aria-label="About {S["name"]}"><div class="wrap">
<div class="hello"><div class="hello-pic rv">{img("myPhoto", "Portrait of Shankul Patel")}</div><div class="rv"><p class="statement">{S["home_intro"]}</p><p class="links"><a class="link" href="about.html">More about me</a><a class="link" href="about.html#education">Education</a></p></div></div>
<ul class="highlights">{hl}</ul></div></section>'''


def gallery():
    figs = "".join(f"<figure>{photo(n, cap)}<figcaption>{esc(cap)}</figcaption></figure>" for n, cap in S["gallery"])
    return f'''<div class="strip-head wrap"><h2 id="gallery-title">Gallery</h2><div class="strip-nav"><button type="button" data-dir="-1" aria-label="Previous photos">←</button><button type="button" data-dir="1" aria-label="Next photos">→</button></div></div>
<div class="strip" tabindex="0" role="region" aria-label="Photo gallery">{figs}</div>'''


def education():
    out = []
    for e in S["education"]:
        school = f'<a href="{e["url"]}" {BLANK}>{esc(e["school"])}</a>' if e["url"] else esc(e["school"])
        notes = "".join(f"<p>{n}</p>" for n in e["notes"])
        stream = f'<p class="stream">{esc(e["stream"])}</p>' if e["stream"] else ""
        marks = f'<p class="marks"><span>Marks</span>{e["marks"]}</p>' if e["marks"] else ""
        out.append(f'<li class="rv"><p class="years">{e["years"]}</p><div><h3>{esc(e["degree"])}</h3>{stream}<p class="school">{school}</p>{notes}</div>{marks}</li>')
    return f'<ol class="timeline" id="timeline"><span class="rail" aria-hidden="true"><i></i></span>{"".join(out)}</ol>'


def contact_full():
    rows = [("Name", esc(S["name"])), ("Lab", esc(C["lab"])), ("Department", esc(C["department"])), ("Institute", esc(C["institute"])),
            ("Mobile", f'{C["mobile"]}, <a href="{C["whatsapp"]}" {BLANK}>WhatsApp</a>'),
            ("Institutional email", f'<a href="mailto:{C["email"]}">{C["email"]}</a>'),
            ("Personal email", f'<a href="mailto:{C["email_personal"]}">{C["email_personal"]}</a>'),
            ("LinkedIn", f'<a href="{C["linkedin"]}" {BLANK}>linkedin.com/in/sp2804</a>')]
    if C["show_github"]:
        rows.append(("GitHub", f'<a href="{C["github"]}" {BLANK}>{C["github"].split("//")[1]}</a>'))
    return '<dl class="contact">' + "".join(f"<div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in rows) + "</dl>"


def posts():
    out = []
    for p in S["posts"]:
        tags = "".join(f"<li>{esc(t)}</li>" for t in p["tags"] + [p["level"]])
        out.append(f'''<article class="post rv"><aside><p>{p["author"]}</p><p>{p["date"]}</p><p>{p["read"]}</p><ul class="tags">{tags}</ul></aside>
<div><h2><a href="{p["url"]}" {BLANK}>{esc(p["title"])}</a></h2><p class="paper">{esc(p["paper"])}</p><h3>{p["heading"]}</h3><p class="lede">{esc(p["body"])}</p><p class="links"><a class="link" href="{p["url"]}" {BLANK}>Read the paper on arXiv</a></p></div></article>''')
    return "".join(out)


def achievements():
    li = "".join(f'<li class="rv"><div><h3>{a["title"]}</h3><p>{a["detail"]}</p></div>{"<strong>" + a["mark"] + "</strong>" if a.get("mark") else ""}<span>{a["year"]}</span></li>' for a in S["achievements"])
    return f'<ul class="honours">{li}</ul>'


def skills():
    return '<div class="skills">' + "".join(
        f'<div class="rv"><h3>{esc(g["group"])}</h3><ul>{"".join(f"<li>{esc(i)}</li>" for i in g["items"])}</ul></div>' for g in S["skills"]) + "</div>"


def certificates():
    return "".join(f'''<article class="cert rv"><div><h3>{c["title"]}</h3><p>{c["from"]}, taught by {c["instructor"]}</p></div><p><span>Issued</span>{c["year"]}</p><p><span>Marks</span>{c["marks"]}</p><a class="btn" href="{c["file"]}" {BLANK}>View certificate</a></article>''' for c in S["certificates"])


# ---------- page shell ----------

def ld():
    person = {
        "@context": "https://schema.org", "@type": "Person", "@id": S["url"] + "#person", "name": S["name"], "alternateName": S["name_hi"],
        "url": S["url"], "image": S["url"] + "src/myPhoto.jpg", "jobTitle": S["role"], "email": "mailto:" + C["email"],
        "affiliation": {"@type": "CollegeOrUniversity", "name": C["institute"], "url": "https://www.iitr.ac.in/"},
        "alumniOf": {"@type": "CollegeOrUniversity", "name": "Jawaharlal Nehru University", "url": "https://www.jnu.ac.in/"},
        "knowsAbout": [t["name"] for t in S["interests"]], "sameAs": [C["linkedin"]]}
    papers = [{"@context": "https://schema.org", "@type": "ScholarlyArticle", "headline": p["title"], "datePublished": p["year"],
               "author": [{"@type": "Person", "name": a} for a in p["authors"]], "isPartOf": {"@type": "Periodical", "name": "Ad Hoc Networks"},
               "sameAs": "https://doi.org/" + p["doi"]} for p in S["publications"] if p["doi"]]
    return json.dumps([person, *papers], ensure_ascii=False).replace("</", "<\\/")


def page(file, title, desc, body, scripts=(), base=""):
    nav = "".join(f'<a href="{f}"{" aria-current=page" if f == file else ""}>{esc(n)}</a>' for f, n in PAGES)
    canon = S["url"] + ("" if file == "index.html" else file)
    js = "".join(f'<script src="{asset(s)}" defer></script>' for s in (*scripts, "assets/js/site.js", "assets/js/ambient.js"))
    robots = '<meta name="robots" content="noindex">' if file == "404.html" else f'<link rel="canonical" href="{canon}">'
    github = f'<a href="{C["github"]}" {BLANK}>GitHub</a>' if C["show_github"] else ""
    doc = f'''<!DOCTYPE html>
<!-- Generated by build.py from content/*.json. Edit those files, then run: python build.py -->
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
{base}<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<meta name="author" content="{S["name"]}">
{robots}
<meta name="theme-color" content="#070b18">
<meta property="og:type" content="{"profile" if file == "index.html" else "website"}">
<meta property="og:site_name" content="{S["name"]}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{canon}">
<meta property="og:image" content="{S["url"]}assets/img/social.jpg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="assets/fonts/newsreader.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="assets/fonts/geist.woff2" as="font" type="font/woff2" crossorigin>
<script>(function(d){{d.classList.add('js');try{{var t=localStorage.getItem('theme');if(!t&&localStorage.getItem('darkMode')==='disabled')t='light';if(t)d.dataset.theme=t}}catch(e){{}}}})(document.documentElement)</script>
<link rel="stylesheet" href="{asset("assets/css/site.css")}">
{js}
{'<script type="application/ld+json">' + ld() + "</script>" if file == "index.html" else ""}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="progress" aria-hidden="true"></div>
<header class="top"><a class="brand" href="index.html">{S["name"]}</a>
<nav id="nav" aria-label="Main">{nav}</nav>
<button class="theme" type="button" aria-label="Switch colour theme"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z"/></svg></button>
<button class="menu" type="button" aria-expanded="false" aria-controls="nav">Menu</button></header>
<main id="main">
{body}
</main>
<footer class="foot"><div class="wrap">
<div class="foot-main"><div><h2>Get in touch</h2><a class="mail" href="mailto:{C["email"]}">{C["email"].replace("@", "<wbr>@")}</a></div>
{img("iitrlogo", "Indian Institute of Technology Roorkee seal", "seal")}</div>
<div class="foot-row"><p>{esc(C["lab"])}, {esc(C["department"])}<br>{esc(C["institute"])}</p>
<p class="foot-links"><a href="{C["linkedin"]}" {BLANK}>LinkedIn</a>{github}<a href="{C["whatsapp"]}" {BLANK}>WhatsApp</a><a href="mailto:{C["email_personal"]}">Personal email</a><a href="{S["resume"]}" download="Shankul_Patel_Resume.pdf">Résumé</a></p></div>
<p class="legal">Website copyright © 2025–2026. Developed and maintained by {S["name"]}. Last update: {S["updated"]}.</p>
</div></footer>
</body>
</html>
'''
    (ROOT / file).write_text(doc, encoding="utf-8", newline="\n")


def head(title, text):
    return f'<header class="page-head wrap"><h1>{title}</h1><p>{text}</p></header>'


def section(id_, title, inner, cls=""):
    return f'<section class="band {cls}" id="{id_}" aria-labelledby="{id_}-t"><div class="wrap"><h2 class="rv" id="{id_}-t">{title}</h2>{inner}</div></section>'


def main():
    resume = f'<a class="btn" href="{S["resume"]}" download="Shankul_Patel_Resume.pdf">Download résumé</a>'
    latest = S["posts"][0]

    page("index.html", f'{S["name"]}, {S["role"]} at {S["institute"]}',
         "Shankul Patel is a PhD scholar in AI at IIT Roorkee working on deep learning, multimodal learning, NLP, large language models and computer vision.",
         f'''<section class="hero" id="hero"><canvas id="field" aria-hidden="true"></canvas>
<div class="wrap hero-in"><div class="hero-text"><p class="clock" data-ambient-clock></p><h1>{S["name"]}</h1><p class="deva" lang="hi">{S["name_hi"]}</p>
<p class="role">{S["role"]}, <a href="https://www.iitr.ac.in/" {BLANK}>{S["institute"]}</a> <span>({S["pronouns"]})</span></p><p class="intro">{esc(S["intro"])}</p>
<p class="actions"><a class="btn solid" href="research.html">Research</a><a class="btn" href="research.html#publications">Publications</a>{resume}</p>
<p class="profiles"><a href="{C["linkedin"]}" {BLANK}>LinkedIn</a><a href="mailto:{C["email"]}">Email</a></p></div>
<div class="caption" id="caption"><div class="tokens" role="group" aria-label="Caption words. Choose one to see the patches it relates to"></div>
<div class="caption-foot"><button type="button" id="next-photo">Next photo</button><button type="button" id="pause" aria-pressed="false">Pause</button><small>Each word picks out image patches, as in cross-attention. Regions are hand-placed for illustration.</small></div></div></div></section>'''
         + about_home()
         + section("interests", "Research interests", f'<p class="sub rv">Each topic connects to related work on this site. Choose one to follow its links.</p>{topics()}')
         + section("publications", "Publications", publications() + '<p class="more"><a class="link" href="research.html#publications">All research</a></p>', "tint")
         + section("projects", "Projects", project_rows())
         + section("activities", "Activities and participation", activities(), "tint")
         + f'<section class="band gallery" aria-labelledby="gallery-title">{gallery()}</section>'
         + f'''<section class="band latest"><div class="wrap"><a href="blogs.html" class="latest-post rv"><small>Blogs &amp; Reviews, {latest["date"]}</small><h2>{esc(latest["title"])}</h2><p>{esc(latest["paper"])}</p></a></div></section>''',
         ("assets/js/patches.js", "assets/js/hero.js"))

    page("about.html", f'About {S["name"]}', "Biography, skills, education, achievements, certificates and contact details of Shankul Patel, PhD scholar at IIT Roorkee.",
         f'''<section class="bio wrap"><div class="portrait">{img("myPhoto", "Portrait of Shankul Patel", eager=True)}</div><div><h1>About</h1>{"".join(f"<p>{b}</p>" for b in S["bio"])}<p class="actions">{resume}<a class="btn" href="#contact">Contact</a></p></div></section>
<nav class="subnav" aria-label="On this page"><div class="wrap"><a href="#education">Education</a><a href="#achievements">Achievements</a><a href="#skills">Skills</a><a href="#certificates">Certificates</a><a href="#publications">Publications</a><a href="#contact">Contact</a></div></nav>'''
         + section("education", "Education", education(), "tint")
         + section("achievements", "Achievements", achievements())
         + section("skills", "Skills", skills(), "tint")
         + section("certificates", "Certificates", certificates())
         + section("publications", "Research publications", publications(), "tint")
         + section("contact", "Correspondence", contact_full()))

    page("research.html", f'Research, {S["name"]}', "Publications, projects and talks by Shankul Patel.",
         head("Research", 'Publications, projects and talks.')
         + section("publications", "Publications", filters([p["status"] for p in S["publications"]], "Filter by status") + publications(), "tint")
         + section("projects", "Projects and talks", projects_full()))

    page("blogs.html", f'Blogs and reviews, {S["name"]}', "Blogs and paper reviews on AI research by Shankul Patel.",
         head("Blogs &amp; reviews", "Notes on papers and ideas in AI.") + f'<div class="wrap posts">{posts()}</div>')
    page("404.html", "Page not found", "This page does not exist.",
         head("Page not found", 'This address does not match a page here. <a href="index.html">Go to the homepage</a>.'), base='<base href="/">\n')

    urls = "".join(f'<url><loc>{S["url"]}{"" if f == "index.html" else f}</loc></url>' for f, _ in PAGES)
    (ROOT / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n', encoding="utf-8", newline="\n")
    (ROOT / "robots.txt").write_text(f'User-agent: *\nAllow: /\nSitemap: {S["url"]}sitemap.xml\n', encoding="utf-8", newline="\n")
    print(f"Built {len(PAGES) + 1} pages.")


if __name__ == "__main__":
    main()
