"""Validate blog artwork in website/ or a built site passed as the first argument."""
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
import unittest


SITE = Path(__file__).resolve().parents[1] / "website"
BASE = "https://corecut.org/"


class BlogPage(HTMLParser):
    def __init__(self, folder):
        super().__init__()
        self.meta, self.pictures = {}, []
        self.link = None
        self.html = (folder / "index.html").read_text(encoding="utf-8")
        self.feed(self.html)
        self.close()
        self.schema = json.loads(re.search(
            r'<script type="application/ld\+json">(.*?)</script>', self.html, re.S)[1])

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "meta":
            key = attrs.get("property") or attrs.get("name")
            if key:
                self.meta[key] = attrs["content"]
        if tag == "a":
            self.link = attrs.get("href")
        if tag == "img" and "assets/blog-" in attrs["src"]:
            self.pictures.append((self.link, attrs))

    def handle_endtag(self, tag):
        if tag == "a":
            self.link = None


def jpeg_size(data):
    """Read the first baseline or progressive JPEG frame without an image dependency."""
    if data.startswith(b"\xff\xd8") and data.endswith(b"\xff\xd9"):
        pos = 2
        while pos + 9 <= len(data) and data[pos] == 255:
            if data[pos + 1] in (192, 193, 194):
                return int.from_bytes(data[pos+7:pos+9], "big"), int.from_bytes(data[pos+5:pos+7], "big")
            pos += 2 + int.from_bytes(data[pos+2:pos+4], "big")
    raise ValueError("Expected a JPEG frame")


class BlogImages(unittest.TestCase):
    def check_preview(self, page, cover):
        url = BASE + "assets/" + cover.name
        self.assertEqual(jpeg_size(cover.read_bytes()), (1200, 630))
        self.assertEqual(page.schema["image"], url)
        for key in ("og:image", "twitter:image"):
            self.assertEqual(page.meta[key], url)
            self.assertTrue(page.meta[key + ":alt"].strip())
        self.assertEqual(page.meta["og:image:alt"], page.meta["twitter:image:alt"])
        self.assertEqual(page.meta["og:image:type"], "image/jpeg")
        self.assertEqual(page.meta["og:image:width"], "1200")
        self.assertEqual(page.meta["og:image:height"], "630")

    def test_covers_thumbnails_and_previews(self):
        blog, assets = SITE / "blog", SITE / "assets"
        posts = sorted(page.parent for page in blog.glob("*/index.html"))
        self.assertTrue(posts)
        listing = BlogPage(blog)
        self.check_preview(listing, assets / "blog-index.jpg")
        cards = dict(listing.pictures)
        entries = listing.schema["mainEntity"]["itemListElement"]
        self.assertEqual(len(cards), len(posts))
        self.assertEqual(len(entries), len(posts))
        self.assertEqual(len(listing.pictures), len(posts))
        self.assertEqual(listing.pictures[0][1]["fetchpriority"], "high")
        previews = {item["url"]: item["image"] for item in entries}
        pictures = set()
        for folder in posts:
            with self.subTest(post=folder.name):
                post = BlogPage(folder)
                stem = "blog-" + folder.name
                cover, thumb = assets / (stem + ".jpg"), assets / (stem + "-small.jpg")
                self.check_preview(post, cover)
                self.assertEqual(jpeg_size(thumb.read_bytes()), (600, 315))
                pictures.update([cover.read_bytes(), thumb.read_bytes()])
                url = BASE + "assets/" + thumb.name
                self.assertEqual(previews[post.schema["url"]], url)
                self.assertEqual(post.schema["thumbnailUrl"], url)
                card = cards["../blog/" + folder.name + "/"]
                self.assertEqual(card["src"], "../assets/" + thumb.name)
                self.assertEqual((card["width"], card["height"]), ("600", "315"))
                (link, image), = post.pictures
                self.assertEqual(link, "../../assets/" + cover.name)
                self.assertEqual(image["src"], link)
                self.assertIn(thumb.name + " 600w", image["srcset"])
                self.assertIn(cover.name + " 1200w", image["srcset"])
                self.assertEqual((image["width"], image["height"]), ("1200", "630"))
                self.assertEqual(image["alt"], card["alt"])
                self.assertEqual(image["alt"], post.meta["og:image:alt"])
                self.assertRegex(post.html, r'<figcaption>\S[^<]+</figcaption>')
        self.assertEqual(len(pictures), 2 * len(posts), "Every post needs distinct artwork")


if __name__ == "__main__":
    if len(sys.argv) > 1 and not sys.argv[1].startswith("-"):
        SITE = Path(sys.argv.pop(1)).resolve()
    unittest.main()
