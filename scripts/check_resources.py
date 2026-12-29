#!/usr/bin/env python3
"""Check generated resource pages, URL coverage, internal links and metadata."""
import json
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "website"
HOME = "https://corecut.org/"
CREDITS = HOME + "credits/"
NAME = "Gilbert John Maskarino"
PERSON_ID = CREDITS + "#gilbert-john-maskarino"
GITHUB = "https://github.com/GilboyJohn"


class HTML(HTMLParser):
    def __init__(self, url):
        super().__init__()
        self.url = url
        self.ids = set()
        self.links = []
        self.tags = {}
        self.current = None
        self.named_links = set()
        self.anchor = None

    def add(self, tag, content):
        self.tags.setdefault(tag, []).append(content)

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if tag in ("title", "h1") or (tag == "script" and attrs.get("type") == "application/ld+json"):
            self.current = tag
            self.chunks = []
        if tag == "a" and attrs.get("href"):
            self.anchor = urljoin(self.url, attrs["href"])
            self.label = []
        if tag == "img":
            for axis in ("width", "height"):
                value = attrs.get(axis) or ""
                require(value.isdecimal() and int(value) > 0,
                        f"{self.url} missing {axis} on {attrs.get('src')}")
        if tag == "meta":
            self.add(attrs.get("name") or attrs.get("property"), attrs.get("content"))
        if tag == "link" and attrs.get("rel") == "canonical":
            self.add("canonical", attrs["href"])
        if "id" in attrs:
            require(attrs["id"] not in self.ids, f"{self.url} duplicate id {attrs['id']}")
            self.ids.add(attrs["id"])
        for key in ("src", "href"):
            if key in attrs:
                self.links.append((tag, attrs[key]))

    def handle_data(self, data):
        if self.anchor:
            self.label.append(data)
        if self.current:
            self.chunks.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self.anchor:
            self.named_links.add((self.anchor, "".join(self.label).strip()))
            self.anchor = None
        if self.current == tag:
            # The homepage splits one heading across inline emphasis and text.
            self.add(tag, "".join(self.chunks).strip())
            self.current = None

    def one(self, key):
        values = self.tags.get(key, [])
        require(len(values) == 1 and values[0], f"{self.url} missing or repeated {key}")
        return values[0]


def require(condition, issue):
    if not condition:
        raise SystemExit(issue)


def check_credits(page, data):
    """A named, crawlable credit should agree with the visible profile and article attribution."""
    if page.url != CREDITS:
        require((CREDITS, NAME) in page.named_links, f"{page.url} missing maintainer link")
    if page.url == HOME:
        graph = data[0]["@graph"]
        for kind in ("WebSite", "SoftwareApplication"):
            require(any(item.get("@type") == kind and item.get("maintainer", {}).get("@id") == PERSON_ID
                        for item in graph), f"Missing maintainer for {kind}")
        people = [item for item in graph if item.get("@type") == "Person"]
        require(len(people) == 1, "Unexpected homepage maintainer count")
        person = people[0]
    else:
        item = next(record for record in data if record.get("url") == page.url)
        if page.url == CREDITS:
            require(item["@type"] == "ProfilePage" and page.one("h1") == NAME and NAME in page.one("title")
                    and PERSON_ID.split("#")[1] in page.ids, "Incomplete maintainer profile")
            require((GITHUB, "@GilboyJohn") in page.named_links, "Missing public profile link")
            person = item.get("mainEntity", {})
        else:
            person = item.get("maintainer", {})
            if item["@type"] in ("BlogPosting", "Article", "TechArticle"):
                author = item.get("author", {})
                require(author.get("@type") == "Organization" and author.get("name") == "CoreCut",
                        f"{page.url} changed the editorial byline")
    require(person.get("@id") == PERSON_ID and person.get("@type") == "Person"
            and person.get("name") == NAME and person.get("url") == CREDITS,
            f"{page.url} inconsistent maintainer identity")
    if page.url in (HOME, CREDITS):
        require(GITHUB in person.get("sameAs", []) and person.get("alternateName") == "GilboyJohn",
                f"{page.url} incorrect GitHub identity")


def main():
    subprocess.run([sys.executable, "-I", "-B", str(ROOT / "scripts/build_resources.py"), "--check"], check=True)
    pages = {}
    for path in SITE.rglob("index.html"):
        url = urljoin(HOME, str(path.parent.relative_to(SITE).as_posix()) + "/")
        page = pages[url] = HTML(url)
        page.feed(path.read_text(encoding="utf-8"))
        for field in ("canonical", "og:url"):
            require(page.one(field) == url, f"{url} incorrect {field}")
        for field in ("h1", "title", "description", "og:title", "og:description", "twitter:card"):
            page.one(field)
        page.links.append(("image", page.one("og:image")))
        data = [json.loads(text) for text in page.tags.get("script", [])]
        require(data and all(item["@context"] == "https://schema.org" for item in data), f"{url} metadata")
        if url != HOME:
            require(any(item.get("@type") == "BreadcrumbList" and item["itemListElement"][-1]["item"] == url
                        for item in data), f"{url} breadcrumb")
            require(any(item.get("url") == url and item.get("name") == page.one("h1")
                        for item in data), f"{url} page identity")
        check_credits(page, data)
    for field in ("h1", "title", "description"):
        require(len({item.one(field) for item in pages.values()}) == len(pages), f"Duplicate {field}")
    urls = [loc.text for loc in ElementTree.parse(SITE / "sitemap.xml").iterfind(
        "{http://www.sitemaps.org/schemas/sitemap/0.9}url/{http://www.sitemaps.org/schemas/sitemap/0.9}loc")]
    require(set(urls) == set(pages) and len(urls) == len(pages), "Incomplete or duplicate sitemap")
    require("Sitemap: " + HOME + "sitemap.xml" in (SITE / "robots.txt").read_text(), "Missing sitemap pointer")
    edges = {u: set() for u in pages}
    for url, page in pages.items():
        for tag, raw in page.links:
            ref = urlsplit(urljoin(url, raw))
            require(ref.scheme == "https", f"Unexpected URL on {url}: {raw}")
            if ref.netloc != "corecut.org":
                continue
            target = HOME + ref.path.lstrip("/")
            if url == HOME and tag == 'a' and target in (HOME + "touch/", HOME + "touch-source-0.1.15.zip"):
                continue  # The hosted editor and matching source ship independently.
            if target in pages:
                if tag == "a":
                    edges[url].add(target)
                require(not ref.fragment or ref.fragment in pages[target].ids, f"Broken anchor {url} {raw}")
            else:
                asset = (SITE / ref.path.lstrip("/")).resolve()
                require(asset.is_relative_to(SITE) and asset.is_file(), f"Broken link {url} {raw}")
    seen = {HOME}
    for _ in range(3):
        seen |= {v for u in seen for v in edges[u]}
    require(seen == set(pages), "Some pages are over three clicks away from Home")
    require(edges[HOME + "sitemap/"] >= set(pages) - {HOME + "sitemap/"}, "Missing HTML sitemap links")
    print(f"Metadata, assets, anchors and reachability OK for {len(pages)} pages")


if __name__ == "__main__":
    main()
