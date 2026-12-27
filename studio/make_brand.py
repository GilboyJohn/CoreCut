# SPDX-License-Identifier: AGPL-3.0-or-later
"""Render the CoreCut desktop mark, splash and README lockup.

Run python -B studio/make_brand.py with resvg-py 0.5.0. The lettering is
drawn here, so a rebuild needs neither installed fonts nor network access.
"""
import struct
from pathlib import Path

import resvg_py

ROOT = Path(__file__).resolve().parents[1]
UI = ROOT / "src/crates/corecut/ui/assets"
ICONS = ROOT / "assets/icons"
BRAND = ROOT / "assets/brand"

INK = "#0c141b"
WHITE = "#f5f8fb"
CYAN = "#27e0e8"

# The 45-degree cut at the lower right leaves a one-pixel gap at 16 px.
MARK = f"""<g id="symbol">
  <path fill="{WHITE}" d="M220 40H88L40 88V168L88 216H116L156 176H104L84 156V100L104 80H180Z"/>
  <path fill="{WHITE}" d="M116 96L171.43 128L116 160Z"/>
  <path fill="{CYAN}" d="M220 136L140 216H196L220 192Z"/>
</g>"""

# Custom outlines with a 100-unit cap height. The two Cs have the same
# angled terminals as the open side of the symbol.
CAP = ("M87 0H44C17 0 0 18 0 50S17 100 44 100H87L67 80H46"
       "C31 80 23 70 23 50S31 20 46 20H67Z")
O = ("M37 24C14 24 0 39 0 63S14 102 37 102S74 87 74 63S60 24 37 24Z"
     "M37 42C47 42 52 49 52 63S47 84 37 84S22 77 22 63S27 42 37 42Z")
R = "M0 26H21V38Q27 25 44 25H48V46H41Q22 46 22 66V100H0Z"
E = ("M73 69H22Q24 85 39 85Q49 85 53 78H73Q67 102 38 102"
     "C14 102 0 88 0 63S15 24 37 24S73 38 73 61Z"
     "M22 55H52Q50 41 37 41Q24 41 22 55Z")
U = ("M0 26H22V68Q22 83 34 83Q48 83 48 66V26H70V100H49V91"
     "Q42 102 27 102Q0 102 0 73Z")
T = "M11 10H33V26H50V43H33V73Q33 82 42 82H50V100H36Q11 100 11 76V43H0V26H11Z"
LETTERS = ((0, CAP), (86, O), (169, R), (222, E), (304, CAP), (397, U), (475, T))
WORD = f'<g id="wordmark" fill="{WHITE}" fill-rule="evenodd">\n' + "".join(
    f'  <path transform="translate({x} 0)" d="{d}"/>\n' for x, d in LETTERS
) + "</g>"


def svg(width, height, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
            f'width="{width}" height="{height}" role="img" aria-labelledby="title">\n'
            f'<title id="title">CoreCut</title>\n{body}\n</svg>\n')


def png(scene, width):
    return resvg_py.svg_to_bytes(svg_string=scene, width=width, skip_system_fonts=True)


def windows_icon(images):
    """Pack each native-size PNG into a Windows icon directory."""
    header = struct.pack("<HHH", 0, 1, len(images))
    offset = len(header) + 16 * len(images)
    for size, image in images.items():
        side = size if size < 256 else 0
        header += struct.pack("<BBBBHHII", side, side, 0, 0, 1, 32, len(image), offset)
        offset += len(image)
    return header + b"".join(images.values())


def main():
    for folder in (UI, ICONS, BRAND):
        folder.mkdir(parents=True, exist_ok=True)
    tile = svg(256, 256, f'<rect width="256" height="256" rx="54" fill="{INK}"/>\n{MARK}')
    (UI / "studio-mark.svg").write_bytes(tile.encode())
    (BRAND / "corecut-symbol.svg").write_bytes(svg(256, 256, MARK).encode())
    icons = {n: png(tile, n) for n in (16, 24, 32, 48, 64, 96, 128, 256)}
    (ICONS / "corecut.ico").write_bytes(windows_icon(icons))
    for size in (16, 32, 64, 128, 256, 512):
        image = icons[size] if size in icons else png(tile, size)
        (ICONS / f"corecut_logo_{size}.png").write_bytes(image)

    lockup = svg(790, 256, f"""<rect width="790" height="256" rx="38" fill="{INK}"/>
<g transform="translate(24 32) scale(.75)">{MARK}</g>
<g transform="translate(217 77)">{WORD}</g>""")
    (BRAND / "corecut.svg").write_bytes(lockup.encode())
    (BRAND / "corecut.png").write_bytes(png(lockup, 1580))

    splash = svg(440, 266, f"""<rect width="440" height="266" fill="{INK}"/>
<g transform="translate(156 38) scale(.5)">{MARK}</g>
<g transform="translate(141.25 169) scale(.3)">{WORD}</g>""")
    (UI / "startup.png").write_bytes(png(splash, 440))


if __name__ == "__main__":
    main()
