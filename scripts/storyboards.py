# SPDX-License-Identifier: AGPL-3.0-or-later
"""Rebuild the original storyboard series. Keep all personal layouts external."""
import json
from pathlib import Path
import sys

CATALOG = Path(__file__).resolve().parents[1] / "src/crates/corecut-host/src/templates/catalog.json"
# Title, topic and shot order on the bundled six-frame contact sheet.
STORIES = [
    ("Street rehearsal", "Dance", "0304"), ("Opening night", "Events", "403140"),
    ("Field notes", "Nature", "21532"), ("A table for two", "Food", "535"),
    ("Walk the coast", "Travel", "12541"), ("On the road", "Travel", "312051"),
    ("How it works", "Tutorial", "5323"), ("Meet the team", "People", "3040350"),
    ("Morning ritual", "Lifestyle", "1523"), ("After hours", "Music", "43041"),
    ("Finish line", "Sport", "0321040"), ("One small change", "Before and after", "23"),
    ("In the workshop", "Craft", "35235"), ("Family album", "People", "302415"),
    ("First look", "Product", "5354"), ("Behind the lens", "Film", "4302135"),
    ("Market day", "Food", "534203"), ("A year together", "Events", "31504123"),
    ("Packing list", "Tutorial", "535152"), ("Still life", "Art", "525"),
    ("The last train", "Film", "14203124"),
]
# Each cut has its own frame, shot duration, transition, camera move and type position.
CUTS = [
    ("Original", "9:16", 1.5, "Cut", 110, 70),
    ("Cinema", "2:1", 3.5, "Fade", 108, 78),
    ("Sunset", "16:9", 2.8, "Iris", 116, 64),
    ("Mono", "1:1", 2.2, "Wipe", 101, 32),
    ("Paper", "4:5", 3, "Slide", 111, 26),
    ("Vivid", "9:16", 1, "Push in", 129, 47),
    ("Marine", "3:4", 2.4, "Rise", 108, 74),
    ("Velvet", "4:5", 3.2, "Fade", 114, 40),
    ("Archive", "16:9", 3, "Blinds", 107, 80),
    ("Linen", "1:1", 2.5, "Fade", 102, 27),
    ("Carbon", "2:1", 1.4, "Slide", 118, 50),
    ("Citrus", "9:16", 1.8, "Wipe", 122, 28),
    ("Dusk", "16:9", 4, "Fade", 110, 76),
    ("Quartz", "3:4", 2, "Blinds", 105, 26),
    ("Porcelain", "4:5", 3.6, "Iris", 115, 31),
    ("Cobalt", "9:16", 1.2, "Slide", 121, 62),
    ("Sand", "2:1", 2.6, "Wipe", 111, 20),
    ("Lush", "1:1", 2.4, "Rise", 117, 72),
    ("Silver", "3:4", 3.3, "Fade", 113, 29),
    ("Ink", "4:5", 1.6, "Cut", 108, 62),
    ("Rose", "9:16", 2.7, "Iris", 114, 34),
    ("Mist", "16:9", 3.8, "Rise", 105, 40),
    ("Amber", "3:4", 1.9, "Push in", 120, 67),
    ("Newsprint", "1:1", 1.3, "Blinds", 105, 38),
]


def recipes():
    for i, (scene, category, order) in enumerate(STORIES):
        for j, (look, ratio, beat, transition, zoom, y) in enumerate(CUTS):
            # Offset the first shot to suit the opening frame. Keep titles editable.
            start = j % len(order)
            yield dict(name=f"{scene} · {look}", category=category,
                       art=list(map(int, order[start:] + order[:start])),
                       seconds=round(beat + i / 30, 3), transition=transition,
                       zoom=zoom, look=look, ratio=ratio, title=scene.upper(), y=y,
                       font="serif" if j in {1, 4, 7, 8, 9, 14, 18, 20} else "sans-serif")


if __name__ == "__main__":
    catalog = json.loads(CATALOG.read_text(encoding="utf8"))
    cards = catalog["templates"]
    assert len(cards) in (32, 536) and all(t.get("grid") for t in cards[-8:])
    generated = list(recipes())
    assert len({(x["seconds"], x["look"], x["ratio"], x["transition"])
                for x in generated}) == 504
    if "--check" in sys.argv:
        assert cards[24:-8] == generated, "Refresh the storyboards"
    else:
        lines = CATALOG.read_text(encoding="utf8").splitlines()
        start = next(i for i, line in enumerate(lines) if '"name":"Split screen' in line)
        if len(cards) > 32:
            del lines[start-504:start]
            start -= 504
        lines[start:start] = ["    " + json.dumps(x, ensure_ascii=False, separators=(",", ":")) + ","
                              for x in generated]
        updated = "\n".join(lines) + "\n"
        assert json.loads(updated)["templates"] == cards[:24] + generated + cards[-8:]
        CATALOG.write_text(updated, encoding="utf8", newline="\n")
