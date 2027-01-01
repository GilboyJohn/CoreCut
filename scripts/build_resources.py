#!/usr/bin/env python3
"""Build the static resource pages. No network, templates or package installs."""
import argparse
import json
import re
from dataclasses import dataclass
from html import escape as esc
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "website"
CONTENT = ROOT / "scripts" / "resources"
BASE = "https://corecut.org/"
REPO = "https://github.com/GilboyJohn/CoreCut"
PROFILE = BASE + "credits/"
GITHUB = "https://github.com/GilboyJohn"
NAME = "Gilbert John Maskarino"
PERSON = {"@type": "Person", "@id": PROFILE + "#gilbert-john-maskarino", "name": NAME, "url": PROFILE}
TOUCH = "https://gilboyjohn.github.io/CoreCut/"
HUBS = {
    "guides": ("Editing guides", "Learn CoreCut with short projects. Start with a first cut, then work on pictures, voices, captions and delivery."),
    "tools": ("Free video tools", "Plan an edit, check a file or make a short cut. The tools work locally in your browser and keep selected files on your device."),
    "docs": ("Developer documentation", "Control the desktop editor from another program. Start with the API contract, choose a local transport and try a small project."),
    "blog": ("Release notes and editing tips", "Follow the changes in CoreCut for Windows and CoreCut Mobile. Each article includes something to try in your own edit."),
    "sitemap": ("CoreCut sitemap", "Browse every guide, tool, developer reference and release article. Start here if you know the task but not the name of the feature."),
}
NAV = {"guides": "Guides", "tools": "Tools", "docs": "API", "blog": "Blog"}


def blog_artwork():
    covers = {}
    for line in (CONTENT / "blog-images.txt").read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        slug, alt, caption = line.split("|")
        key = "blog/" + slug
        if not re.fullmatch("[a-z0-9-]+", slug) or key in covers or not (alt.strip() and caption.strip()):
            raise ValueError(f"Check blog artwork for {key}")
        covers[key] = (alt, caption)
    return covers


BLOG_ART = blog_artwork()


@dataclass(frozen=True)
class Page:
    path: str
    group: str
    title: str
    lead: str
    parts: list
    more: str

    @property
    def section(self):
        return self.path.partition("/")[0]

    @property
    def url(self):
        return self.path + "/" if self.path else ""


def catalog():
    pages = {k: Page(k, "Explore", *v, [], "") for k, v in HUBS.items()}
    pages["credits"] = Page("credits", "Explore", NAME,
                            f"{NAME} maintains CoreCut, a free, open-source video editor for Windows, "
                            "Android and the web. Find his work on GitHub and meet the contributors.", [], "")
    for name in ("guides", "articles", "tools"):
        for line in (CONTENT / (name + ".txt")).read_text(encoding="utf-8").splitlines():
            if not line or line.startswith("#"):
                continue
            path, group, title, lead, *parts, more = line.split("|")
            if name != "articles":
                path = name + "/" + path
            if name == "tools":
                more = "guides/" + more
            if not re.fullmatch("[a-z0-9-]+(?:/[a-z0-9-]+)*", path) or path in pages:
                raise ValueError(path)
            pages[path] = Page(path, group, title, lead, parts, more)
    posts = {key for key in pages if key.startswith("blog/")}
    if posts != BLOG_ART.keys():
        raise ValueError(f"Update blog-images.txt for {sorted(posts ^ BLOG_ART.keys())}")
    for page in pages.values():
        if page.more and page.more not in pages:
            raise ValueError(f"Broken related link on {page.path}")
    return pages


def schema(value):
    data = json.dumps({"@context": "https://schema.org", **value}, ensure_ascii=False)
    return '<script type="application/ld+json">' + data.replace("<", "\\u003c") + "</script>"


def link(href, label):
    return f'<a href="{esc(href)}">{esc(label)}</a>'


def code(example):
    return '<pre tabindex="0"><code>' + esc(example) + '</code></pre>'


def rpc(method, params=None, i=1):
    call = dict(jsonrpc="2.0", id=i, method=method)
    if params:
        call["params"] = params
    return json.dumps(call, separators=(",", ":"))


def contract(kind):
    source = (ROOT / "src/crates/corecut-api/src/message.rs").read_text(encoding="utf-8")
    body = source.split(f"pub enum {kind} {{", 1)[1].split("\n}", 1)[0]
    names = re.findall(r'^    #\[serde\(rename = "([.\w]+)"\)\]', body, flags=re.M)
    groups = {}
    for name in sorted(names):
        groups.setdefault(name.partition(".")[0], []).append(name)
    if len(names) < 12:
        raise ValueError(f"Review API reference extraction for {kind}")
    items = "".join(f"<dt>{esc(group)}</dt><dd>" + " ".join(
        f"<code>{esc(n)}</code>" for n in entries) + "</dd>" for group, entries in groups.items())
    return f'<h2>{kind} index</h2><dl class="api-list">{items}</dl>'


def supplement(path, back):
    project = {"path": "C:/Edits/Trial"}
    examples = {
        "docs/api/overview": rpc("version"),
        "docs/api/types": r".\CoreCut.exe --schema > local-schema.json",
        "docs/api/edits": rpc("edit.apply", {**project, "command": {"op": "addTextClip", "start": 1.5}}) + "\n" + rpc("edit.undo", project, 2),
        "docs/transports/json-rpc": rpc("version") + "\n" + rpc("project.open", project, 2),
        "docs/transports/mcp": r'{"command":"C:/Apps/CoreCut/CoreCut.exe","args":["--mcp","headless"],"env":{"CORECUT_MCP_ROOTS":"C:/Edits/Trial"}}',
        "docs/recipes": "\n".join([rpc("project.open", project), rpc("project.get", project, 2),
                                  rpc("export.run", {**project, "output": "C:/Review/Trial.mp4"}, 3)]),
    }
    fallback = {
        "tools/video-info": 'ffprobe -v error -show_format -show_streams "sample.mp4"',
        "tools/convert-video": 'ffmpeg -n -i "sample.mp4" -c:v libvpx -b:v 2M -c:a libopus "review.webm"',
        "tools/compress-video": 'ffmpeg -n -i "sample.mp4" -vf "scale=480:-2" -c:v libvpx -b:v 500k -c:a libopus "small.webm"',
        "tools/trim-video": 'ffmpeg -n -ss 0.5 -i "sample.mp4" -t 1.2 -c:v libvpx -b:v 2M -c:a libopus "trim.webm"',
        "tools/video-to-gif": 'ffmpeg -n -i "sample.mp4" -t 2 -vf "fps=8,scale=360:-2" "loop.gif"',
        "tools/extract-audio": 'ffmpeg -n -i "sample.mp4" -vn -c:a pcm_s16le "audio.wav"',
    }
    if path in fallback:
        return ('<h2>Another way on a computer</h2><p>If your browser cannot read or encode the clip, '
                'run this example in a folder with a three-second video named sample.mp4. '
                'Use a local ' + link("https://ffmpeg.org/download.html", "FFmpeg build") +
                ' with the listed codecs. Choose an unused output name when saving a file.</p>' + code(fallback[path]))
    if path in examples:
        return '<h2>Example</h2>' + code(examples[path])
    if path in ("docs/api/methods", "docs/api/events"):
        return contract("Request" if path.endswith("methods") else "Event")
    if path == "privacy":
        return '<p>' + link(REPO + "/blob/main/mobile/PRIVACY.md", "CoreCut Mobile privacy policy") + " · " + link(REPO + "/blob/main/SECURITY.md", "Private security reporting") + "</p>"
    if path in ("guides/install", "guides/update"):
        return ("<p>" + link("https://apps.microsoft.com/detail/9npntb7nlzzc", "Get it from Microsoft Store")
                + " · " + link(REPO + "/releases/tag/v0.2.21", "Windows 0.2.21 release notes")
                + " · " + link(REPO + "/releases/download/v0.2.21/SHA256SUMS.txt",
                               "Windows 0.2.21 checksums") + "</p>")
    if path == "guides/report-a-problem":
        return "<p>" + link(REPO + "/issues", "Search and report issues") + "</p>"
    if path.startswith("blog/") and path != "blog/preview-performance":
        edition, version = path.split("/")[1].split("-", 1)
        tag = ("touch-" if edition == "touch" else "") + "v" + version.replace("-", ".")
        extra = " · " + link(REPO + "/tree/touch-v0.1.3/mobile#move-a-capcut-edit-into-touch", "Bay walk tutorial") if tag == "touch-v0.1.3" else ""
        if tag == "v0.2.19":
            extra = (" · " + link(REPO + "/blob/" + tag + "/README.md#what-carries-over",
                                  "Review desktop import compatibility")
                     + " · " + link(REPO + "/releases/download/" + tag + "/SHA256SUMS.txt",
                                    "Windows 0.2.19 checksums"))
        if tag == "v0.2.18":
            extra = (" · " + link(REPO + "/blob/" + tag + "/README.md#edit-from-the-timeline-toolbar",
                                  "See the timeline toolbar and screenshot")
                     + " · " + link(REPO + "/releases/download/" + tag + "/SHA256SUMS.txt",
                                    "Windows 0.2.18 checksums"))
        return "<p>" + link(REPO + "/releases/tag/" + tag, "Read the original " + tag + " release notes") + extra + "</p>"
    if path == "capcut-alternative":
        return f"""<h2>Try the four-second Harbor project</h2>
        <p>Download the {link(REPO + "/tree/main/examples/migration/Harbor", "Harbor draft sample")} into a new folder. In CoreCut for Windows, choose Import from CapCut and select that folder. You should see a 1280 × 720 project with an editable heading. The caption runs from second one through second three. Change the words, save and reopen the project to check that the title remains editable.</p>
        <h2>Check the import before you commit</h2>
        <ul class="bullets"><li>Compare the first and last frame, then check the total duration.</li>
        <li>Check a spoken word against a visible lip movement at the start and end.</li>
        <li>Review every masked or blurred interval in the exported file before sharing.</li></ul>
        <p>{link(REPO + "#moving-a-desktop-edit-from-capcut", "Desktop compatibility table")} · {link("https://www.capcut.com/tools/desktop-video-editor", "CapCut desktop features")}</p>
        <p class="caption">CoreCut is an independent project. CapCut does not sponsor this comparison.</p>"""
    if path == "best-open-source-video-editor":
        return f"""<h2>Three starting points</h2>
        <dl class="compare">
        <dt>{link(back + "#downloads", "CoreCut")}</dt><dd>Test a local Windows edit, draft conversion and scriptable timeline. Use CoreCut Mobile for a lighter browser workflow.</dd>
        <dt>{link("https://www.shotcut.org/features/", "Shotcut")}</dt><dd>Try native timeline editing without a separate import step and keyframed filter parameters.</dd>
        <dt>{link("https://www.openshot.org/features/", "OpenShot")}</dt><dd>Try an overlap transition and an animated title on a desktop timeline.</dd></dl>
        <p class="caption">This is a selection guide by the CoreCut project. Follow the product links to review features before deciding.</p>"""
    return ""


def blog_image(p, back, *, cover=False, lead=False, priority=False):
    stem = back + "assets/blog-" + p.path.split("/")[1]
    alt, caption = BLOG_ART[p.path]
    if cover:
        return f"""<figure class="post-cover">
        <a href="{stem}.jpg"><img src="{stem}.jpg" width="1200" height="630"
          srcset="{stem}-small.jpg 600w, {stem}.jpg 1200w"
          sizes="(max-width: 46rem) 93vw, 43rem" fetchpriority="high" alt="{esc(alt)}"></a>
        <figcaption>{esc(caption)}</figcaption></figure>"""
    loading = 'fetchpriority="high"' if priority else 'loading="lazy"'
    responsive = (f'srcset="{stem}-small.jpg 600w, {stem}.jpg 1200w" '
                  'sizes="(max-width: 59rem) 92vw, (max-width: 75rem) 44vw, 32rem" ') if lead else ""
    return (f'<img src="{stem}-small.jpg" width="600" height="315" '
            f'{responsive}{loading} decoding="async" alt="{esc(alt)}">')


def blog_directory(pages, back):
    groups = {}
    for post in pages.values():
        if post.path in BLOG_ART:
            groups.setdefault(post.group, []).append(post)
    result = ['<div class="blog-index">']
    for number, (heading, posts) in enumerate(groups.items()):
        style = ' class="standalone"' if len(posts) == 1 else ""
        result.append(f'<section{style}><h2>{esc(heading)}</h2><ul role="list">')
        for index, post in enumerate(posts):
            image = blog_image(post, back, lead=index == 0, priority=number == index == 0)
            title_id = "post-" + post.path.split("/")[1]
            summary = f"<p>{esc(post.lead)}</p>" if len(posts) == 1 else ""
            result.append(f'<li><a href="{back}{post.url}" aria-labelledby="{title_id}"><article>'
                          f'{image}<h3 id="{title_id}">{esc(post.title)}</h3>{summary}</article></a></li>')
        result.append('</ul></section>')
    return "\n".join([*result, "</div>"])


def directory(p, pages, back):
    if p.path == "blog":
        return blog_directory(pages, back)
    if p.path == "sitemap":
        links = [("", "Home"), ("#downloads", "Downloads"), ("#help", "Frequently asked questions"),
                 ("capcut-alternative/", "CapCut alternative"), ("best-open-source-video-editor/", "Choosing an open-source editor"),
                 ("credits/", "CoreCut maintainer and credits"), ("privacy/", "Privacy"),
                 ("sitemap.xml", "XML sitemap")]
        groups = {"CoreCut": links}
        for section in NAV:
            groups[HUBS[section][0]] = [(q.url, q.title) for q in pages.values() if q.section == section]
    else:
        groups = {}
        for q in pages.values():
            if q.section == p.path and q != p:
                groups.setdefault(q.group, []).append((q.url, q.title))
    result = '<div class="directory all-pages">' if p.path == "sitemap" else '<div class="directory">'
    for k, entries in groups.items():
        result += f'<section><h2>{esc(k)}</h2><ul>'
        for url, label in entries:
            result += f'<li>{link(back + url, label)}</li>\n'
        result += '</ul></section>\n'
    return result + '</div>'


def content(p, pages, back):
    if p.path == "credits":
        return f"""<div class="reader">
      <article>
        <h2>Work on CoreCut</h2>
        <p>Gilbert’s work on the Windows editor includes importing compatible CapCut drafts
        and sharing projects between computers. He also maintains CoreCut Mobile, where
        you can edit on a phone without creating an account.</p>
        <p>Browse {link(REPO + '/commits/main/?author=GilboyJohn', 'his commits')} to see individual changes
        or read the {link(back + 'blog/', 'CoreCut blog')} for editing tips and release notes.</p>
        <h2>Original editor and contributors</h2>
        <p>CoreCut grew out of {link('https://github.com/jub0t/Concat', 'Concat')}, created by Jareer Abdullah
        and contributors. Gilbert maintains CoreCut independently. The original authors do not maintain
        or endorse this edition.</p>
        <p>See the {link(REPO + '/blob/main/NOTICE.md', 'source and attribution notices')} and
        {link(REPO + '/blob/main/LICENSE', 'AGPL license')} for details.</p>
      </article>
      <aside class="related">
        <h2>On GitHub</h2>
        {link(REPO, 'CoreCut repository')}
        {link(REPO + '/releases', 'Download a release')}
        {link(REPO + '/graphs/contributors', 'See all contributors')}
        {link(REPO + '/blob/main/CONTRIBUTING.md', 'Contribute to CoreCut')}
        {link(REPO + '/issues', 'Report an issue')}
      </aside>
    </div>"""
    if p.path in HUBS:
        return directory(p, pages, back)
    if p.section == "guides":
        body = '<ol class="steps">' + "".join(f"<li>{esc(line)}</li>" for line in p.parts[:3]) + "</ol>"
        body += '<h2>Check the result</h2><p>' + esc(p.parts[3]) + '</p>'
    elif p.section == "tools":
        body = f"""<section class="workbench" data-tool="{p.path.split('/')[-1]}" aria-label="Interactive tool">
        <noscript>Enable JavaScript to use this tool. Processing takes place on your device.</noscript></section>
        <h2>How to use it</h2><p>{esc(p.parts[0])}</p><h2>Limits</h2><p>{esc(p.parts[1])}</p>"""
    else:
        body = ""
        for part in p.parts:
            title, detail = part.split("~", 1)
            body += f"<h2>{esc(title)}</h2><p>{esc(detail)}</p>\n"
    if p.path in BLOG_ART:
        body = blog_image(p, back, cover=True) + body
    if p.path == "capcut-alternative":
        body = f"""<figure class="sample"><a href="{back}assets/windows-home.png">
        <img src="{back}assets/windows-home.png" width="1440" height="900" alt="Windows Home with Import latest draft and the Harbor project in the Library."></a>
        <figcaption>Choose Import latest draft on Windows Home to create a separate edit.</figcaption></figure>""" + body
    body += supplement(p.path, back)
    more = pages[p.more]
    secondary = {
        "blog": (REPO + "/releases", "All releases"),
        "tools": (back + "tools/", "All tools"),
        "docs": (REPO + "/tree/main/src/crates/corecut-api/src", "API source"),
    }.get(p.section, (TOUCH, "Try CoreCut Mobile"))
    return f"""<div class="reader"><article>{body}</article>
    <aside class="related"><h2>Continue</h2>
    {link(back + "#downloads", "Download CoreCut")}
    {link(back + more.url, more.title)}
    {link(*secondary)}
    {link(back + "sitemap/", "Browse all resources")}
    </aside></div>"""

def render(p, pages):
    back = "../" * p.url.count("/")
    url = BASE + p.url
    title = p.title + (" | CoreCut" if "CoreCut" not in p.title else "")
    if p.path == "credits":
        title = f"{NAME} | CoreCut Maintainer and Credits"
    crumbs = [("CoreCut", "")]
    if p.section in NAV and p.path != p.section:
        crumbs.append((NAV[p.section], p.section + "/"))
    brief = {"capcut-alternative": "CapCut alternative", "best-open-source-video-editor": "Editor comparison",
             "blog": "Blog", "guides": "Guides", "tools": "Tools", "docs": "Developers", "sitemap": "Sitemap",
             "credits": "Credits"}
    crumb = brief.get(p.path, p.title)
    crumbs.append((crumb, p.url))
    trail = schema({"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i, "name": label, "item": BASE + href}
        for i, (label, href) in enumerate(crumbs, 1)]})
    kind = "CollectionPage" if p.path in HUBS else {
        "credits": "ProfilePage", "tools": "WebApplication", "blog": "BlogPosting", "guides": "TechArticle", "docs": "TechArticle"
    }.get(p.section, "WebPage" if p.path == "privacy" else "Article")
    info = {"@type": kind, "name": p.title, "url": url, "description": p.lead, "inLanguage": "en"}
    if kind == "ProfilePage":
        info["mainEntity"] = {**PERSON, "alternateName": "GilboyJohn", "jobTitle": "CoreCut maintainer",
                              "sameAs": [GITHUB]}
    else:
        info["maintainer"] = PERSON
    if kind in ("TechArticle", "BlogPosting", "Article"):
        info.update(headline=p.title, author={"@type": "Organization", "name": "CoreCut", "url": BASE},
                    mainEntityOfPage=url)
    if kind == "WebApplication":
        info.update(applicationCategory="MultimediaApplication", operatingSystem="Web browser",
                    offers={"@type": "Offer", "price": "0", "priceCurrency": "USD"})
    image = BASE + "assets/windows-editor.png"
    if p.path == "capcut-alternative":
        image = BASE + "assets/windows-home.png"
    if p.path == "guides/phone":
        image = BASE + "assets/touch-editor.png"
    image_meta, blog_css = "", ""
    if p.section == "blog":
        slug = p.path.partition("/")[2] or "index"
        image = BASE + f"assets/blog-{slug}.jpg"
        if p.path in BLOG_ART:
            alt = BLOG_ART[p.path][0]
            info["thumbnailUrl"] = BASE + f"assets/blog-{slug}-small.jpg"
        else:
            alt = "CoreCut release notes and editing tips with four sample scenes and a timeline."
            info["mainEntity"] = {"@type": "ItemList", "itemListElement": [
                {"@type": "ListItem", "position": i, "name": post.title, "url": BASE + post.url,
                 "image": BASE + f"assets/blog-{post.path.split('/')[1]}-small.jpg"}
                for i, post in enumerate((q for q in pages.values() if q.path in BLOG_ART), 1)]}
        image_meta = f"""
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="{esc(alt)}">
  <meta name="twitter:image:alt" content="{esc(alt)}">"""
        blog_css = f'\n  <link rel="stylesheet" href="{back}blog.css">'
    if kind == "ProfilePage":
        image = BASE + "assets/corecut_logo_256.png"
        image_meta = '\n  <meta property="og:image:alt" content="CoreCut project logo">'
    info["image"] = image
    nav = ""
    for key, label in NAV.items():
        current = ' aria-current="page"' if key == p.path else ""
        nav += f'<li><a href="{back}{key}/"{current}>{label}</a></li>'
    heading = "<h1>"
    intro = esc(p.lead)
    if kind == "ProfilePage":
        heading = '<h1 id="gilbert-john-maskarino">'
        intro = (f'{link(GITHUB, "@GilboyJohn")} maintains CoreCut, the free, open-source '
                 'video editor for Windows, Android and the web.')
    signature = f'Maintained by {link(back + "credits/", NAME)}'
    prominent = p.path == "blog" or "headline" in info
    byline = f'\n    <p class="byline">{signature}</p>' if prominent else ""
    if prominent or kind == "ProfilePage":
        signature = link(REPO + "/blob/main/NOTICE.md", "Source and attribution")
    og_type = "profile" if kind == "ProfilePage" else "article" if "headline" in info else "website"
    ancestors = "".join(link(back + href, label) + '<span aria-hidden="true"> / </span>' for label, href in crumbs[:-1])
    loading = "" if p.path == "credits" else (
        f'\n  <link rel="stylesheet" href="{back}loading.css">'
        f'\n  <script src="{back}loading.js" defer></script>'
    )
    script = '<script type="module" src="' + back + 'tools.js"></script>' if kind == "WebApplication" else ""
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' blob:; font-src 'self'; style-src 'self'; script-src 'self'; media-src blob:; base-uri 'none'; form-action 'none'; object-src 'none'">
  <meta name="referrer" content="no-referrer">
  <title>{esc(title)}</title>
  <meta name="description" content="{esc(p.lead)}">
  <link rel="canonical" href="{url}">
  <meta name="theme-color" content="#0c141b">
  <meta property="og:type" content="{og_type}">
  <meta property="og:site_name" content="CoreCut">
  <meta property="og:title" content="{esc(title)}">
  <meta property="og:description" content="{esc(p.lead)}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="{image}">{image_meta}
  <meta name="twitter:title" content="{esc(title)}">
  <meta name="twitter:description" content="{esc(p.lead)}">
  <meta name="twitter:image" content="{image}">
  <link rel="apple-touch-icon" href="{back}assets/corecut_logo_256.png">
  <meta name="twitter:card" content="{'summary' if kind == 'ProfilePage' else 'summary_large_image'}">
  <link rel="icon" href="{back}assets/corecut_logo_256.png">
  <link rel="stylesheet" href="{back}style.css">
  <link rel="stylesheet" href="{back}resources.css">{blog_css}{loading}
  {schema(info)}
  {trail}
{script}
</head>
<body class="resource">
  <header>
    <a class="skip" href="#main">Skip to content</a>
    <div class="wrap topbar">
      <a class="brand" href="{back}"><img src="{back}assets/corecut-symbol.svg" alt="" width="44" height="44">CoreCut</a>
      <nav aria-label="Main"><ul>{nav}</ul></nav>
      <a class="button compact" href="{back}#downloads">Downloads</a>
    </div>
  </header>
  <main id="main" tabindex="-1" class="wrap">
    <div class="trail">{ancestors}<span aria-current="page">{esc(crumb)}</span></div>
    {heading}{esc(p.title)}</h1>{byline}
    <p class="lede">{intro}</p>
    {content(p, pages, back)}{walkthrough(p, back)}
  </main>
  <footer>
    <div class="wrap">
      <a class="brand" href="{back}"><img src="{back}assets/corecut-symbol.svg" alt="" width="44" height="44">CoreCut</a>
      <ul class="foot-links">
        <li>{link(back + 'capcut-alternative/', 'CapCut alternative')}</li>
        <li>{link(back + 'best-open-source-video-editor/', 'Compare editors')}</li>
        <li>{link(back + 'privacy/', 'Privacy')}</li>
        <li>{link(back + 'sitemap/', 'Sitemap')}</li>
        <li>{link(REPO, 'GitHub')}</li>
      </ul>
      <p>{signature}</p>
    </div>
  </footer>
</body>
</html>
"""


def walkthrough(p, back):
    if p.path == "credits":
        return ""
    # The links leave animations opt-in and avoid loading full GIFs on article lists.
    if any(word in p.path for word in ("phone", "mobile", "touch", "android", "web-app")):
        name, ext, label = "touch-editor", "png", "Select a clip and open its editing controls on mobile"
    elif any(word in p.path for word in ("sharing", "sync", "transfer", "remote")):
        name, ext, label = "sharing", "png", "Open Share &amp; sync and choose a transfer mode"
    elif any(word in p.path for word in ("install", "download", "start", "library", "import")):
        name, ext, label = "home", "jpg", "Find the project library and start a Windows edit"
    else:
        name, ext, label = "editor", "jpg", "Explore effects, color controls and the timeline on Windows"
    width, height = {"touch-editor": (390, 844), "sharing": (1312, 920),
                     "home": (1400, 900), "editor": (1400, 900)}[name]
    return f'''
    <aside class="howto" aria-label="Editor walkthrough">
      <a href="{back}assets/{name}.gif">
        <img src="{back}assets/{name}.{ext}" width="{width}" height="{height}" loading="lazy" decoding="async" alt="">
        <span><strong>{label}</strong>Open the animated walkthrough (GIF) ↗</span>
      </a>
    </aside>'''


def build(check):
    pages = catalog()
    output = {p.url + "index.html": render(p, pages) for p in pages.values()}
    urls = [BASE] + sorted(urljoin(BASE, p.url) for p in pages.values())
    output["sitemap.xml"] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "".join(
        f"  <url><loc>{esc(url)}</loc></url>\n" for url in urls) + "</urlset>\n"
    for name, data in output.items():
        path = SITE / name
        if check:
            if not path.is_file() or path.read_text(encoding="utf-8") != data:
                raise SystemExit(f"Rebuild {name} with python -I -B scripts/build_resources.py")
        else:
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_text(data, encoding="utf-8", newline="\n")
    print(f"{'Verified' if check else 'Built'} {len(pages)} resources and {len(urls)} sitemap URLs")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    build(parser.parse_args().check)
