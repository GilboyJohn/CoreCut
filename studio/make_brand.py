# SPDX-License-Identifier: AGPL-3.0-or-later
"""Rebuild the CoreCut desktop icon, launcher, splash and nameplate.

Use python -B studio/make_brand.py with resvg-py 0.5.0.
The lettering is drawn here. Rebuilding needs no installed font or network.
"""
from pathlib import Path
from math import sin, cos, radians
import struct
import resvg_py

INK, WHITE, CYAN = "#0c141b", "#f5f8fb", "#27e0e8"
C = "M136.569 23.431A80 80 0 1 0 136.569 136.569A18 18 0 0 0 111.113 111.113A44 44 0 1 1 111.113 48.887A18 18 0 0 0 136.569 23.431Z"
PLAY = "M137.5 64.123L157.5 75.67A5 5 0 0 1 157.5 84.33L137.5 95.877A5 5 0 0 1 130 91.547V68.453A5 5 0 0 1 137.5 64.123Z"

def f(n):
    return '%g' % n

def arc(center, outer, inner, angle):
    def pair(r,y):
        return '%.3f %.3f' % (center+r*cos(radians(angle)), center+y*r*sin(radians(angle)))
    cap=f((outer-inner)/2)
    return (f'M{pair(outer,-1)}A{outer} {outer} 0 1 0 {pair(outer,1)}'
            f'A{cap} {cap} 0 0 0 {pair(inner,1)}A{inner} {inner} 0 1 1 {pair(inner,-1)}'
            f'A{cap} {cap} 0 0 0 {pair(outer,-1)}Z')

# The small version widens the opening in the C below 25 pixels.
MICRO_C = arc(80,80,42,53)
MICRO_PLAY = "M131.5 60.659L157.5 75.67A5 5 0 0 1 157.5 84.33L131.5 99.341A5 5 0 0 1 124 95.011V64.989A5 5 0 0 1 131.5 60.659Z"
# The rounded capital letters and lowercase outlines use a 100-unit cap height.
CAP=arc(50,50,29,40)
O="M38 24C16 24 0 40 0 62S16 100 38 100S76 84 76 62S60 24 38 24ZM38 42C48 42 55.5 50 55.5 62S48 82 38 82S20.5 74 20.5 62S28 42 38 42Z"
R=("M0 35A10 10 0 0 1 20 35V38C24 28 31 24 39 24C45 24 48 28 48 34"
   "C48 40 44 44 37 44C26 44 20.5 51 20.5 64V89A10.25 10.25 0 0 1 0 89Z")
E=("M20.5 68C22 77.5 29 83 39 83C45 83 49.5 81.5 55.5 77.5"
   "C59.5 75 64 75.5 66.5 79C69 82.5 68.5 87 65 90C59 96 50 100 38 100"
   "C15 100 0 84.5 0 62C0 41 15 24 37 24C59 24 72.5 40 72.5 59"
   "C72.5 64 69 68 63.5 68ZM20.5 55H53C51.5 46 46 40 37 40C28 40 22 46 20.5 55Z")
U=("M0 35A10.25 10.25 0 0 1 20.5 35V65C20.5 76 25 81 34 81C42 81 48.5 75.5 48.5 65V35"
   "A10.25 10.25 0 0 1 69 35V89A10 10 0 0 1 49 89V87C44 95 36 100 26 100C9 100 0 89 0 71Z")
T=("M11 26V17A10.25 10.25 0 0 1 31.5 17V26H43A8.5 8.5 0 0 1 43 43H31.5V72"
   "C31.5 78 34 81 39 81H43C48.5 81 51.5 84 51.5 89C51.5 96 45 99.5 35 99.5"
   "C19 99.5 11 91.5 11 75V43H8.5A8.5 8.5 0 0 1 8.5 26Z")
LETTERS=[(0,CAP),(96,O),(180,R),(227,E),(309,CAP),(406,U),(482,T)]
WW=533.5

def symbol(primary=WHITE,accent=CYAN,micro=False):
    return (f'<path fill="{primary}" d="{MICRO_C if micro else C}"/>'
            f'<path fill="{accent}" d="{MICRO_PLAY if micro else PLAY}"/>')

def word(color):
    return f'<g fill="{color}" fill-rule="evenodd">'+''.join(f'<path transform="translate({x} 0)" d="{d}"/>' for x,d in LETTERS)+'</g>'

def place(art,x,y,k=1):
    return f'<g transform="translate({f(x)} {f(y)}) scale({f(k)})">{art}</g>'

def rect(w,h,fill,r=0,x=0,y=0):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}"/>'

def tile(micro=False):
    return rect(240,240,INK,64)+place(symbol(micro=micro),40,40)

def svg(w,h,body,name="CoreCut",vw=None,vh=None):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {vw or w} {vh or h}" role="img" aria-labelledby="title">\n'
            f'<title id="title">{name}</title>\n{body}\n</svg>\n')

def png(scene,w=None):
    return resvg_py.svg_to_bytes(svg_string=scene, width=w,skip_system_fonts=True)

def sign(p=WHITE,q=CYAN):
    return place(symbol(p,q),2,2,0.875)+place(word(p),173,22)
def splash():
    return svg(440,266,rect(440,266,INK)+place(symbol(),172,54,.6)+place(word(WHITE),(440-WW*.327)/2,178,.327))
def nameplate():
    return svg(790,256,rect(790,256,INK,46)+place(sign(),41,56))

def windows_icon(icons):
    header=struct.pack("<HHH",0,1,len(icons))
    offset=6+len(icons)*16
    for n,data in icons.items():
        header+=struct.pack("<BBBBHHII",n%256,n%256,0,0,1,32,len(data),offset)
        offset+=len(data)
    return header+b"".join(icons.values())

def desktop_outputs():
    normal=svg(256,256,tile(),vw=240,vh=240)
    raster=svg(240,240,tile())
    compact=svg(240,240,tile(micro=True))
    glyph=svg(256,256,place(symbol(),40,40),vw=240,vh=240)
    images={size: png(compact if size<=24 else raster,size)
            for size in (16,20,24,32,40,48,64,80,96,128,256)}
    data={
      "assets/brand/corecut-symbol.svg":glyph.encode(),
      "assets/brand/corecut.svg": nameplate().encode(),
      "assets/brand/corecut.png": png(nameplate(),1580),
      "assets/icons/corecut.ico": windows_icon(images),
      "src/crates/corecut/ui/assets/studio-mark.svg": normal.encode(),
      "src/crates/corecut/ui/assets/startup.png": png(splash(),440)
    }
    for size in (16,32,64,128,256,512):
        data[f"assets/icons/corecut_logo_{size}.png"]=images[size] if size in images else png(raster,size)
    return data

def main():
    root=Path(__file__).resolve().parents[1]
    for rel,data in desktop_outputs().items():
        dest=root/rel
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_bytes(data)

if __name__=="__main__":
    main()
