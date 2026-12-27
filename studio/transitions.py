"""Write the original Studio transitions for CoreCut's format 2 catalogue.

Run with Python 3.10+ and an absolute path to the directory of effects.
Each package is self-contained. No installed CoreCut files are required to
generate the packages. Use corecut-cli check on the result to run the probes.
"""

import argparse
import json
from pathlib import Path
from textwrap import dedent, indent
from typing import NamedTuple


class Knob(NamedTuple):
    key: str
    label: str
    low: int
    default: int
    high: int
    unit: str = "%"


class Cut(NamedTuple):
    slug: str
    name: str
    category: str
    description: str
    knobs: tuple[Knob, ...]
    body: str
    card: float = 0.5

    @property
    def package_id(self) -> str:
        return "studio.t-" + self.slug


# Distances in xy are fractions of the frame diagonal, so lens and particle
# shapes remain round on widescreen, portrait and square projects alike.
# The two shots are sampled in CoreCut's scene-linear, straight-alpha space.
HELPERS = {
    "fold_uv": """
fn fold_uv(v: vec2<f32>) -> vec2<f32> {
    return 1.0 - abs(fract(v * 0.5) * 2.0 - 1.0);
}
""",
    "rotate_xy": """
fn rotate_xy(v: vec2<f32>, a: f32) -> vec2<f32> {
    let c = cos(a);
    let s = sin(a);
    return vec2<f32>(v.x * c - v.y * s, v.x * s + v.y * c);
}
""",
    "light_on": """
fn light_on(c: vec4<f32>, glow: vec3<f32>) -> vec4<f32> {
    return vec4<f32>(c.rgb + glow, c.a);
}
""",
    "shade": """
fn shade(c: vec4<f32>, brightness: f32) -> vec4<f32> {
    return vec4<f32>(c.rgb * brightness, c.a);
}
""",
    "falloff": """
fn falloff(v: f32) -> f32 {
    return exp(-v * v);
}
""",
}


def shader(cut: Cut) -> str:
    params = ", ".join(f"{k.key}: f32" for k in cut.knobs)
    helpers = "".join(v for k, v in HELPERS.items() if k + "(" in cut.body)
    body = indent(dedent(cut.body).strip(), "    ")
    return f"""// {cut.name}
struct Params {{ {params} }}
{helpers}
fn transition(uv: vec2<f32>, progress: f32) -> vec4<f32> {{
    if (progress <= 0.0) {{ return from_at(uv); }}
    if (progress >= 1.0) {{ return to_at(uv); }}
    let t = smoothstep(0.0, 1.0, progress);
    let bell = 4.0 * t * (1.0 - t);
    let px = 1.0 / max(length(frame.size), 1.0);
    let axis = frame.size * px;
    let xy = (uv - 0.5) * axis;
{body}
}}
"""


CUTS = (
    Cut("broken-sync", "Broken Sync", "Glitch",
        "Horizontal strips slip out of sync while red and blue drift in opposite directions.",
        (Knob("jump", "Displacement", 0, 54, 100),
         Knob("bands", "Scan bands", 4, 22, 84, ""),
         Knob("prism", "Color split", 0, 43, 100)), """
        let row = floor(uv.y * params.bands);
        let phase = floor(progress * 9.0);
        let n = hash(vec2<f32>(row, phase), 6.0) - 0.5;
        let shift = n * (abs(n) + 0.1) * params.jump * 0.009 * bell;
        let d = vec2<f32>(shift, 0.0);
        let s = vec2<f32>(bell * params.prism * 0.00032, 0.0);
        let m = smoothstep(0.22, 0.78, t + n * bell * 0.45);
        let a = uv + d;
        let b = uv - d;
        let c = mix(from_at(fold_uv(a)), to_at(fold_uv(b)), m);
        let r = mix(from_at(fold_uv(a + s)).r, to_at(fold_uv(b + s)).r, m);
        let blue = mix(from_at(fold_uv(a - s)).b, to_at(fold_uv(b - s)).b, m);
        return vec4<f32>(r, c.g, blue, c.a);
        """),
    Cut("pixel-bloom", "Pixel Bloom", "Geometric",
        "Tiny square windows grow in a diagonal wave and soften into circles.",
        (Knob("cells", "Cells across", 5, 18, 64, ""),
         Knob("rounding", "Roundness", 0, 85, 100)), """
        let grid = uv * frame.size / frame.size.x * params.cells;
        let local = abs(fract(grid) - 0.5);
        let d = mix(max(local.x, local.y), length(local), params.rounding * 0.01);
        let id = floor(grid);
        let along = dot((id + 0.5) * frame.size.x / frame.size / params.cells, vec2<f32>(0.5));
        let radius = smoothstep(0.0, 1.0, 2.0 * t - clamp(along, 0.0, 1.0)) * 0.82;
        let edge = clamp(params.cells / frame.size.x, 0.006, 0.08);
        let mask = 1.0 - smoothstep(radius, radius + edge, d + edge);
        return mix(from_at(uv), to_at(uv), mask);
        """),
    Cut("pocket-fall", "Pocket Fall", "Zoom",
        "The outgoing shot tilts and shrinks toward a point low in the next scene.",
        (Knob("tilt", "Tilt", -70, 24, 70, "°"),
         Knob("drop", "Drop", 0, 65, 100)), """
        let size = max(0.001, 1.0 - t);
        let offset = vec2<f32>(0.0, t * params.drop * 0.004 * axis.y);
        let local = rotate_xy(xy - offset, t * radians(params.tilt));
        let edge = abs(local) - 0.5 * axis * size;
        let d = max(edge.x, edge.y);
        let keep = (1.0 - smoothstep(-px, px, d)) * smoothstep(0.0, 0.075, size);
        let under = shade(to_at(uv), 1.0 - 0.52 * bell * exp(-max(d, 0.0) * 52.0));
        return mix(under, from_at(0.5 + local / (axis * size)), keep);
        """),
    Cut("wake", "Offshore Wake", "Distort",
        "A magnifying wave travels out from a movable point, leaving a bright rim.",
        (Knob("origin", "Horizontal origin", 0, 32, 100),
         Knob("bend", "Refraction", 0, 55, 100),
         Knob("crest", "Rim light", 0, 35, 100)), """
        let ox = params.origin * 0.01;
        let v = (uv - vec2<f32>(ox, 0.5)) * axis;
        let reach = length(axis * vec2<f32>(max(ox, 1.0 - ox), 0.5));
        let delta = length(v) - mix(-0.05, reach + 0.05, t);
        let wave = falloff(delta * 21.0) * sin(delta * 91.0);
        let d = v / max(length(v), 0.001) * wave * params.bend * 0.00045 / axis;
        let c = mix(to_at(fold_uv(uv - d * bell)), from_at(fold_uv(uv + d * bell)),
                    smoothstep(-0.025, 0.025, delta));
        return light_on(c, vec3<f32>(0.4, 0.82, 1.0) * falloff(delta * 100.0) * bell * params.crest * 0.01);
        """),
    Cut("cross-fold", "Cross Fold", "Split",
        "Four pleated corners retract from a cross rising through the frame.",
        (Knob("folds", "Pleats", 2, 5, 14, ""),
         Knob("depth", "Fold depth", 0, 68, 100)), """
        let a = abs(uv - 0.5) * 2.0;
        let s = max(1.0 - t, 0.002);
        let f = (a - t) / s;
        let waves = sin(f * params.folds * 6.2831853);
        let facing = cos(f * params.folds * 6.2831853);
        let depth = bell * params.depth * 0.01;
        let coord = f + waves * depth * 0.12 / params.folds;
        let front = from_at(0.5 + sign(uv - 0.5) * coord * 0.5);
        let coverage = smoothstep(-0.003, 0.003, min(a.x, a.y) - t);
        let light = 1.0 - depth * (2.0 - facing.x - facing.y) * 0.19;
        return mix(to_at(uv), shade(front, light), coverage);
        """, 0.42),
    Cut("glass-sun", "Glass Sun", "Light",
        "A warm lens glint arcs past the camera with blue reflections inside the lens.",
        (Knob("gain", "Brightness", 0, 62, 100),
         Knob("altitude", "Height", 0, 59, 100)), """
        let sun = vec2<f32>(t * 1.32 - 0.66, 0.5 - 0.01 * params.altitude + 0.08 * (1.0 - bell)) * axis;
        let d = xy - sun;
        let glint = 2.2 * falloff(length(d) * 36.0) + 0.5 * exp(-length(d) * 9.0);
        let streak = falloff(d.y * 185.0) * falloff(d.x * 3.5);
        let halo = falloff((length(xy + sun * 1.2) - 0.113) * 110.0);
        let ghost = falloff(length(xy + sun * 2.1) * 17.0);
        let glow = vec3<f32>(1.0, 0.61, 0.27) * glint + vec3<f32>(0.21, 0.52, 1.0) * (0.7 * streak + 0.16 * halo + 0.32 * ghost);
        return light_on(mix(from_at(uv), to_at(uv), t), glow * params.gain * 0.021 * bell);
        """),
    Cut("sherbet", "Sherbet", "Light",
        "Out-of-focus rose and apricot highlights drift across a soft dissolve.",
        (Knob("radius", "Disc size", 10, 60, 100),
         Knob("glow", "Glow", 0, 49, 100)), """
        var light = vec3<f32>(0.0);
        for (var i = 0; i < 8; i++) {
            let n = f32(i);
            let p = vec2<f32>(fract(n * 0.382 + 0.17) - 0.5, cos(n * 3.9) * 0.44 + (0.5 - t) * 0.8);
            let r = (0.045 + params.radius * 0.0014) * (0.65 + 0.35 * cos(n * 5.0));
            let pos = length(xy - p * axis) / r;
            let disc = 1.0 - smoothstep(0.75, 1.12, pos);
            let rim = falloff((pos - 0.92) * 15.0);
            let color = mix(vec3<f32>(1.0, 0.12, 0.42), vec3<f32>(1.0, 0.63, 0.14), fract(n * 0.41));
            light += color * (disc + rim * 0.75);
        }
        return light_on(mix(from_at(uv), to_at(uv), t), light * bell * params.glow * 0.009);
        """),
    Cut("beam", "Beam Sweep", "Light",
        "An angled shaft of light parts the two shots with a fine double exposure.",
        (Knob("angle", "Angle", -75, 25, 75, "°"),
         Knob("width", "Beam width", 1, 40, 100),
         Knob("glow", "Brightness", 0, 60, 100)), """
        let v = rotate_xy(xy, radians(params.angle));
        let a = radians(params.angle);
        let reach = dot(axis, abs(vec2<f32>(cos(a), sin(a)))) * 0.5 + 0.1;
        let d = v.x - (t * 2.0 - 1.0) * reach;
        let w = 0.004 + params.width * 0.00072;
        let c = mix(to_at(uv), from_at(uv), smoothstep(-w, w, d));
        let line = falloff(d / w) + 0.5 * falloff((d - 1.65 * w) * 6.0 / w);
        return light_on(c, vec3<f32>(0.58, 0.87, 1.0) * line * bell * params.glow * 0.022);
        """),
    Cut("fuse", "Firework Fuse", "Overlay",
        "A glowing fuse races around a ring, then opens into a shower of golden sparks.",
        (Knob("rays", "Sparks", 8, 37, 80, ""),
         Knob("launch", "Burst time", 24, 39, 65),
         Knob("glow", "Glow", 0, 80, 100)), """
        let t0 = params.launch * 0.01;
        let lead = clamp(progress / t0, 0.0, 1.0);
        let age = clamp((progress - t0) / (1.0 - t0), 0.0, 1.0);
        let wave = 1.0 - (1.0 - age) * (1.0 - age);
        let v = xy - vec2<f32>(0.0, age * age * 0.08);
        let angle = fract(atan2(v.x, -v.y + 0.00001) / 6.2831853 + 1.0);
        let radial = length(v);
        let ring = min(axis.x, axis.y) * 0.21;
        let f = falloff((radial - ring) * 180.0) * (1.0 - smoothstep(lead, lead + 0.008, angle));
        let u = angle * params.rays;
        let r = mix(ring, 0.55, wave) * (1.0 - wave * 0.45 * hash(vec2<f32>(floor(u), 0.0), 4.0));
        let spark = falloff((radial - r) * 56.0) * falloff((fract(u) - 0.5) * 8.0);
        let light = f * (1.0 - smoothstep(0.0, 0.16, age)) + spark * smoothstep(0.0, 0.08, age);
        let c = mix(from_at(uv), to_at(uv), smoothstep(-0.03, 0.03, wave * 0.72 - radial - 0.04));
        return light_on(c, vec3<f32>(1.0, 0.54, 0.11) * light * bell * params.glow * 0.04);
        """, 0.52),
    Cut("silk", "Silk Curtains", "Overlay",
        "Sheer bands of colored light drift upward, revealing the next shot between folds.",
        (Knob("ribbons", "Ribbons", 2, 6, 16, ""),
         Knob("sway", "Sway", 0, 65, 100),
         Knob("glow", "Brightness", 0, 38, 100)), """
        let x = uv.x + 0.001 * params.sway * sin(uv.y * 4.7 - t * 4.0);
        let phase = x * params.ribbons * 6.2831853;
        let crest = sin(phase + cos(phase * 0.31) * 2.0) * 0.5 + 0.5;
        let d = uv.y + t * 1.56 - 1.28 + 0.15 * crest;
        let wave = vec2<f32>(0.0, crest * 0.07 * bell);
        let c = mix(from_at(fold_uv(uv + wave)), to_at(fold_uv(uv - wave)), smoothstep(-0.1, 0.1, d));
        let color = mix(vec3<f32>(0.09, 0.9, 0.69), vec3<f32>(0.5, 0.17, 1.0), x);
        return light_on(c, color * crest * crest * falloff(d * 4.5) * params.glow * bell * 0.02);
        """),
    Cut("elastic", "Elastic Pull", "Motion",
        "The next shot pulls the seam sideways, stretching both images as it goes.",
        (Knob("bend", "Curve", -100, 54, 100),
         Knob("tension", "Stretch", 0, 73, 100)), """
        let line = clamp(t + params.bend * 0.0021 * bell * cos((uv.y - 0.5) * 4.6), 0.0, 1.0);
        let d = uv.x - line;
        let tension = 1.0 + bell * params.tension * 0.028;
        let a = pow(clamp(d / max(1.0 - line, 0.001), 0.0, 1.0), tension);
        let b = 1.0 - pow(clamp(-d / max(line, 0.001), 0.0, 1.0), tension);
        return mix(to_at(vec2<f32>(b, uv.y)), from_at(vec2<f32>(a, uv.y)), smoothstep(-0.003, 0.003, d));
        """),
    Cut("focus", "Focus Pull", "Camera",
        "A shallow lens goes soft and briefly breathes in before finding focus again.",
        (Knob("blur", "Defocus", 0, 60, 100),
         Knob("zoom", "Lens breathing", 0, 13, 40)), """
        let center = 0.5 + (uv - 0.5) / (1.0 + bell * params.zoom * 0.01);
        let radius = params.blur * 0.00023 * bell * bell;
        let m = smoothstep(0.34, 0.66, t);
        var c = mix(from_at(center), to_at(center), m);
        for (var i = 1; i <= 12; i++) {
            let a = f32(i) * 2.399963;
            let q = center + vec2<f32>(cos(a), sin(a)) * radius * sqrt(f32(i) / 12.0) / axis;
            c += mix(from_at(fold_uv(q)), to_at(fold_uv(q)), m);
        }
        return c / 13.0;
        """),
    Cut("bank", "Camera Bank", "Camera",
        "The camera banks into the next scene, tilting the horizon and swinging sideways.",
        (Knob("roll", "Roll", -50, 22, 50, "°"),
         Knob("swing", "Pan", -100, 69, 100)), """
        let m = smoothstep(0.39, 0.61, t);
        let a = radians(params.roll) * bell;
        let scale = 1.0 + bell * 0.54;
        let v = rotate_xy(xy, a) / (axis * scale);
        let x = vec2<f32>(0.003 * params.swing, 0.0);
        let first = fold_uv(0.5 + v + x * t);
        let second = fold_uv(0.5 + v - x * (1.0 - t));
        return mix(from_at(first), to_at(second), m);
        """),
    Cut("hinge", "Hinged Split", "Split",
        "Two halves swing away from a vertical hinge line with a foreshortened edge.",
        (Knob("pivot", "Split position", 15, 50, 85),
         Knob("depth", "Perspective", 0, 57, 100)), """
        let split_x = params.pivot * 0.01;
        let left_side = uv.x < split_x;
        let side = select(1.0 - uv.x, uv.x, left_side);
        let width = select(1.0 - split_x, split_x, left_side);
        let a = t * 1.5707963;
        let open = max(cos(a), 0.001);
        let k = sin(a) * params.depth * 0.008;
        let u = side / width;
        let v = u / max(open - u * k, 0.001);
        let x = select(1.0 - v * width, v * width, left_side);
        let y = (uv.y - 0.5) * (1.0 + k * v);
        let edge = max(v - 1.0, abs(y) - 0.5);
        let panel = from_at(vec2<f32>(x, y + 0.5));
        return mix(shade(panel, 0.32 + open * 0.68), to_at(uv), smoothstep(-0.005, 0.005, edge));
        """),
    Cut("rebound", "Rebound", "Motion",
        "The next frame drops in, compresses on impact and settles with a small bounce.",
        (Knob("bounce", "Bounce", 0, 68, 100),
         Knob("squash", "Compression", 0, 50, 100)), """
        let drop = min(progress / 0.53, 1.0);
        let age = max(progress - 0.53, 0.0) / 0.47;
        let rebound = abs(sin(age * 6.2831853)) * (1.0 - age) * (1.0 - age);
        let edge = drop * drop - rebound * params.bounce * 0.0038;
        let h = 1.0 - falloff((progress - 0.53) * 18.0) * params.squash * 0.0018;
        let local = (uv.y - edge) / h + 1.0;
        let d = max(local - 1.0, -local);
        let layer = to_at(vec2<f32>(uv.x, local));
        let under = shade(from_at(uv), 1.0 - 0.44 * exp(-max(d, 0.0) * 35.0) * bell);
        return mix(layer, under, smoothstep(-0.002, 0.002, d));
        """, 0.41),
    Cut("paper-fan", "Paper Fan", "Geometric",
        "Fan blades open together with a shaded pleat at each leading edge.",
        (Knob("blades", "Blades", 3, 8, 24, ""),
         Knob("twist", "Curve", -100, 31, 100)), """
        let angle = atan2(xy.y, xy.x + 0.00001) / 6.2831853;
        let turn = length(xy) * params.twist * 0.0035;
        let u = fract((angle + turn) * params.blades);
        let aa = clamp(params.blades * px / max(6.28 * length(xy), 0.01), 0.005, 0.09);
        let edge = u - mix(-0.1, 1.1, t);
        let glow = 1.0 + 0.32 * exp(-abs(edge) * 10.0) * bell;
        let v = 0.5 + rotate_xy(xy, 0.28 * (1.0 - t)) / axis;
        let c = shade(to_at(fold_uv(v)), glow);
        return mix(c, from_at(uv), smoothstep(-aa, aa, edge));
        """),
    Cut("diamonds", "Diamond Relay", "Geometric",
        "Diamond tiles turn over in staggered rows with a dark crease at the fold.",
        (Knob("count", "Tiles across", 3, 9, 30, ""),
         Knob("delay", "Stagger", 0, 66, 100)), """
        let q = rotate_xy(xy, 0.78539816) * params.count / axis.x;
        let id = floor(q);
        let v = fract(q) - 0.5;
        let h = hash(id, 2.0);
        let lag = params.delay * 0.006;
        let u = smoothstep(h * lag, h * lag + 1.0 - lag, t);
        let face = cos(u * 3.14159265);
        let w = max(abs(face), 0.001);
        let offset = select(-1.0, 1.0, fract((id.x + id.y) * 0.5) < 0.5) * abs(v.x);
        let d = rotate_xy(vec2<f32>(v.x / w - v.x, 0.0), -0.78539816) * axis.x / params.count;
        let at = fold_uv(uv + d / axis);
        let panel = select(to_at(at), from_at(at), face > 0.0);
        let bg = mix(from_at(uv), to_at(uv), t);
        let reveal = smoothstep(-0.008, 0.008, w * 0.5 - abs(v.x));
        return mix(shade(bg, 1.0 - bell * 0.82), shade(panel, 0.4 + w * 0.6 + offset * bell * 0.3), reveal);
        """),
    Cut("chevron", "Chevron Trail", "Geometric",
        "A pointed wipe leads two delayed cutouts of the arriving picture.",
        (Knob("point", "Tip depth", 0, 75, 100),
         Knob("gap", "Trail spacing", 8, 50, 100)), """
        let point = params.point * 0.0038;
        let w = params.gap * 0.001;
        let d = uv.x + abs(uv.y - 0.5) * 2.0 * point - mix(-0.02, 1.03 + point + 4.0 * w, t);
        let j = smoothstep(-0.003, 0.003, d + 4.0 * w);
        let k = smoothstep(-0.003, 0.003, d + 2.0 * w);
        let l = smoothstep(-0.003, 0.003, d + w);
        let m = smoothstep(-0.003, 0.003, d);
        let cut = (1.0 - j) + (j - k) * 0.74 + (l - m) * 0.42;
        let echo = vec2<f32>(w * (j + k), 0.0);
        return mix(from_at(uv), to_at(fold_uv(uv - echo)), cut);
        """),
    Cut("ink", "Ink Spread", "Overlay",
        "Uneven pools run into one another as the incoming picture soaks through.",
        (Knob("scale", "Grain size", 1, 54, 100),
         Knob("feather", "Soft edge", 1, 13, 100)), """
        var point = xy * (14.0 - params.scale * 0.11);
        var stain = 0.0;
        var gain = 0.5;
        for (var i = 0; i < 4; i++) {
            let id = floor(point);
            let f = smoothstep(vec2<f32>(0.0), vec2<f32>(1.0), fract(point));
            let lo = mix(hash(id, 1.0), hash(id + vec2<f32>(1.0, 0.0), 1.0), f.x);
            let hi = mix(hash(id + vec2<f32>(0.0, 1.0), 1.0), hash(id + 1.0, 1.0), f.x);
            stain += mix(lo, hi, f.y) * gain;
            gain *= 0.5;
            point = rotate_xy(point, 0.68) * 2.12;
        }
        let w = params.feather * 0.001;
        let d = stain * 0.78 + 0.22 * uv.y - mix(-0.12, 1.06, t);
        let c = mix(to_at(uv), from_at(uv), smoothstep(-w, w, d));
        return shade(c, 1.0 - 0.32 * falloff(d / (w + 0.004)) * bell);
        """),
    Cut("film-gate", "Film Gate", "Retro",
        "A strip of film advances one frame, exposing its sprocket holes and gate bars.",
        (Knob("border", "Gate width", 2, 6, 14),
         Knob("wobble", "Gate weave", 0, 38, 100)), """
        let w = params.border * 0.01 * bell;
        let x = uv.x + sin(progress * 21.0) * bell * params.wobble * 0.00016;
        let y = uv.y + t;
        let at = vec2<f32>((x - w) / max(1.0 - 2.0 * w, 0.1), fract(y));
        let inside = select(from_at(at), to_at(at), y >= 1.0);
        let border = min(x, 1.0 - x);
        let film = max(w - border, 0.022 * bell - abs(y - 1.0));
        let hole = abs(fract(y * 11.0) - 0.5);
        let punch = (1.0 - smoothstep(0.18, 0.21, hole)) * (1.0 - smoothstep(0.18, 0.22, abs(border / max(w, 0.0001) - 0.5)));
        let strip = vec4<f32>(vec3<f32>(0.007) + punch * vec3<f32>(0.91, 0.75, 0.45), inside.a);
        return mix(inside, strip, smoothstep(-0.002, 0.002, film) * smoothstep(0.0, 0.08, bell));
        """),
    Cut("phosphor", "Phosphor Switch", "Retro",
        "The picture collapses into a glowing television line before the next signal expands.",
        (Knob("afterglow", "Afterglow", 0, 66, 100),
         Knob("curve", "Screen curve", 0, 51, 100)), """
        let h = 1.0 - smoothstep(0.08, 0.97, bell);
        let v = (uv - 0.5) * (1.0 + dot(xy, xy) * bell * params.curve * 0.009);
        let at = 0.5 + v / vec2<f32>(1.0, max(h, 0.003));
        let signal = select(from_at(at), to_at(at), t >= 0.5);
        let visible = 1.0 - smoothstep(0.495, 0.505, max(abs(at.x - 0.5), abs(at.y - 0.5)));
        let scan = 1.0 - 0.14 * bell * (1.0 + cos(uv.y * frame.size.y * 2.094));
        let c = shade(signal, scan * visible);
        let line = falloff(v.y * 140.0) * falloff(v.x * 3.2) * smoothstep(0.7, 1.0, bell);
        return light_on(c, vec3<f32>(0.53, 0.93, 1.0) * line * params.afterglow * 0.032);
        """, 0.32),
    Cut("tear", "Torn Paper", "Overlay",
        "A rough paper edge tears downward with a narrow fiber fringe and shadow.",
        (Knob("rough", "Roughness", 0, 64, 100),
         Knob("width", "Paper edge", 0, 39, 100)), """
        let x = uv.x * 30.0;
        let i = floor(x);
        let a = hash(vec2<f32>(i, 0.0), 3.0);
        let b = hash(vec2<f32>(i + 1.0, 0.0), 3.0);
        let fiber = hash(vec2<f32>(floor(uv.x * 270.0), 0.0), 2.0);
        let n = mix(a, b, fract(x)) - 0.5 + (fiber - 0.5) * 0.24;
        let d = uv.y - mix(-0.2, 1.2, t) + (uv.x - 0.5) * 0.18 + n * params.rough * 0.0009;
        let c = mix(to_at(uv), from_at(uv), smoothstep(-0.002, 0.002, d));
        let shadow = 1.0 - 0.62 * falloff((d + 0.009) * 57.0);
        let edge = 1.0 - smoothstep(-0.002, 0.002, abs(d) - params.width * 0.00021 * (0.7 + fiber));
        let paper = vec4<f32>(vec3<f32>(1.0, 0.97, 0.88) * (0.79 + 0.2 * fiber), c.a);
        return mix(shade(c, shadow), paper, edge * bell);
        """),
    Cut("weave", "Basket Weave", "Split",
        "Alternating horizontal and vertical ribbons thread the next scene through the frame.",
        (Knob("bands", "Bands", 4, 12, 40, ""),
         Knob("depth", "Weave shadow", 0, 51, 100)), """
        let grid = uv * params.bands;
        let id = floor(grid);
        let v = fract(grid);
        let over = fract((id.x + id.y) * 0.5) < 0.5;
        let motion = select(uv.x, uv.y, over);
        let u = select(v.x, v.y, over);
        let d = select(motion, 1.0 - motion, over) - mix(-0.06, 1.06, t);
        let edge = min(u, 1.0 - u);
        let shade_factor = 1.0 - exp(-edge * 13.0) * params.depth * bell * 0.009;
        let c = mix(to_at(uv), from_at(uv), smoothstep(-0.015, 0.015, d));
        return shade(c, shade_factor);
        """),
    Cut("prism-tunnel", "Prism Tunnel", "Distort",
        "Mirrored sectors spiral toward a central opening and unwind into the next scene.",
        (Knob("sectors", "Mirrors", 3, 7, 16, ""),
         Knob("turn", "Rotation", -160, 68, 160, "°")), """
        let n = params.sectors;
        let sector = 6.2831853 / n;
        let angle = atan2(xy.y, xy.x + 0.00001) + radians(params.turn) * t;
        let spoke = abs(fract(angle / sector) - 0.5) * sector;
        let r = length(xy);
        let kaleido = vec2<f32>(cos(spoke), sin(spoke)) * r * (1.0 + 0.5 * bell);
        let local = mix(xy, kaleido, bell * bell);
        let at = fold_uv(0.5 + local / axis);
        let d = r - mix(-0.14, 0.64, t);
        return mix(to_at(at), from_at(at), smoothstep(-0.065, 0.065, d));
        """, 0.42),
    Cut("instant", "Instant Photo", "Camera",
        "An incoming photo slides onto the scene at an angle and expands beyond its border.",
        (Knob("angle", "Landing angle", -55, -13, 55, "°"),
         Knob("width", "Mat width", 0, 38, 100)), """
        let move_in = smoothstep(0.0, 0.56, progress);
        let rise = smoothstep(0.54, 1.0, progress);
        let center = vec2<f32>(0.0, (1.0 - move_in) * 1.42);
        let a = radians(params.angle) * (1.0 - rise);
        let v = rotate_xy(xy - center, a) / (0.52 + 0.48 * rise);
        let at = 0.5 + v / axis;
        let edge = abs(v) - 0.5 * axis;
        let d = max(edge.x, edge.y);
        let w = params.width * 0.00056 * (1.0 - rise);
        let mat = max(edge.x - w, max(-v.y - 0.5 * axis.y - w, v.y - 0.5 * axis.y - w * 2.8));
        let border = mix(to_at(at), vec4<f32>(0.98, 0.95, 0.89, 1.0), smoothstep(-px, px, d));
        let under = shade(from_at(uv), 1.0 - 0.56 * exp(-max(mat, 0.0) * 42.0));
        return mix(border, under, smoothstep(-px, px, mat));
        """, 0.57),
    Cut("brush", "Dry Brush", "Overlay",
        "Broad, uneven bristles drag the new picture across in alternating strokes.",
        (Knob("rows", "Strokes", 2, 5, 14, ""),
         Knob("grain", "Bristle length", 0, 61, 100)), """
        let strip = uv.y * params.rows + 0.09 * sin(uv.x * 4.0);
        let row = clamp(floor(strip), 0.0, params.rows - 1.0);
        let x = select(uv.x, 1.0 - uv.x, fract(row * 0.5) > 0.1);
        let n = hash(vec2<f32>(floor(strip * 62.0), 0.0), 4.0);
        let delay = row * 0.45 / params.rows;
        let d = x + 0.47 * pow(abs(fract(strip) - 0.5), 2.0) + n * params.grain * 0.0018;
        let edge = d - mix(-0.05, 1.37, clamp((t - delay) / 0.55, 0.0, 1.0));
        let drag = vec2<f32>(n * 0.038 * falloff(edge * 11.0) * bell, 0.0);
        return mix(to_at(fold_uv(uv + drag)), from_at(uv), smoothstep(-0.008, 0.008, edge));
        """),
    Cut("rain", "Rain Lens", "Distort",
        "Droplets magnify fragments of the next picture before the glass clears.",
        (Knob("count", "Droplets across", 4, 11, 32, ""),
         Knob("bend", "Magnification", 0, 73, 100)), """
        let step_uv = vec2<f32>(1.0, frame.size.x / frame.size.y) / params.count;
        let cell = uv / step_uv;
        let id = floor(cell);
        let n = hash(id, 3.0);
        let center = vec2<f32>(0.35 + 0.3 * hash(id, 2.0), 0.3 + 0.25 * n + 0.15 * t);
        let v = fract(cell) - center;
        let r = length(v);
        let radius = smoothstep(0.0, 0.64, t - 0.28 * n) * (0.19 + 0.14 * n);
        let wet = (1.0 - smoothstep(radius, radius + 0.025, r + 0.025)) * bell;
        let at = fold_uv(uv - step_uv * v * params.bend * wet * 0.007);
        let c = mix(from_at(uv), to_at(at), max(wet, smoothstep(0.42, 0.91, t)));
        let glint = falloff(length(v + vec2<f32>(0.45, 0.48) * radius) * 28.0);
        return light_on(c, vec3<f32>(0.92, 0.98, 1.0) * glint * wet);
        """, 0.57),
    Cut("falling-tiles", "Falling Tiles", "Motion",
        "The outgoing picture breaks into tiles that shrink and tumble at different speeds.",
        (Knob("count", "Grid size", 3, 9, 32, ""),
         Knob("spin", "Tumble", 0, 95, 240, "°")), """
        let q = uv * params.count;
        let id = floor(q);
        let n = hash(id, 11.0);
        let delay = 0.36 * n + 0.23 * id.y / params.count;
        let u = smoothstep(delay, delay + 0.4, t);
        let v = fract(q) - 0.5 - vec2<f32>(0.0, 0.27 * u);
        let p = rotate_xy(v, radians(params.spin) * (n * 2.0 - 1.0) * u);
        let side = max(1.0 - u, 0.001);
        let d = max(abs(p.x), abs(p.y)) - side * 0.5;
        let at = (id + 0.5 + p / side) / params.count;
        let tile = shade(from_at(at), 1.0 - u * 0.6);
        let edge = smoothstep(-0.01, 0.01, d) * smoothstep(0.0, 0.035, u);
        return mix(to_at(uv), tile, (1.0 - edge) * smoothstep(0.0, 0.04, 1.0 - u));
        """),
    Cut("echo", "Shutter Echo", "Camera",
        "Three offset exposures chase a moving diagonal shutter into the next scene.",
        (Knob("trail", "Exposure trail", 0, 72, 100),
         Knob("gap", "Shutter spacing", 0, 45, 100)), """
        let d = dot(uv, vec2<f32>(0.74, 0.26)) - mix(-0.4, 1.4, t);
        var c = vec4<f32>(0.0);
        for (var i = -1; i <= 1; i++) {
            let n = f32(i);
            let x = vec2<f32>(1.0, 0.35) * n * params.trail * 0.0012 * bell;
            let at = fold_uv(uv + x);
            let edge = smoothstep(-0.02, 0.02, d + n * params.gap * 0.003);
            c += mix(to_at(at), from_at(at), edge) * (0.56 - abs(n) * 0.34);
        }
        return c;
        """),
    Cut("cyanotype", "Cyanotype", "Retro",
        "A blue photographic negative develops in the shadows and washes back to color.",
        (Knob("density", "Print density", 0, 84, 100),
         Knob("softness", "Development softness", 2, 46, 100)), """
        let a = from_at(uv);
        let b = to_at(uv);
        let first = clamp(luma(a.rgb), 0.0, 1.0);
        let second = clamp(luma(b.rgb), 0.0, 1.0);
        let edge = sqrt(first * second);
        let w = 0.0018 * params.softness;
        let d = mix(-0.2, 1.2, t) - edge;
        let c = mix(a, b, smoothstep(-w, w, d));
        let silver = 1.0 - smoothstep(0.02, 0.85, luma(c.rgb));
        let print_color = mix(vec3<f32>(0.012, 0.043, 0.13), vec3<f32>(0.83, 0.95, 0.94), silver);
        let amount = params.density * 0.01 * bell * falloff(d * 3.8);
        return vec4<f32>(mix(c.rgb, print_color, amount), c.a);
        """, 0.42),
)


def manifest(cut: Cut, order: int) -> str:
    fields = [
        "format = 2",
        "",
        "[effect]",
        f"id = {json.dumps(cut.package_id)}",
        f"name = {json.dumps(cut.name)}",
        'kind = "transition"',
        f"category = {json.dumps(cut.category)}",
        f"order = {order}",
        f"description = {json.dumps(cut.description)}",
    ]
    for knob in cut.knobs:
        fields.extend([
            "",
            "[[param]]",
            f"key = {json.dumps(knob.key)}",
            f"label = {json.dumps(knob.label)}",
            f"min = {knob.low}",
            f"max = {knob.high}",
            f"default = {knob.default}",
            "step = 1",
            f"unit = {json.dumps(knob.unit)}" if knob.unit else 'type = "int"',
        ])
    fields.extend([
        "",
        "[transition]",
        'entry = "effect.wgsl"',
        'fallback = "cross-fade"',
        "",
        "[card]",
        f"progress = {cut.card}",
    ])
    return "\n".join(fields) + "\n"


OUTGOING = (0.75, 0.25, 0.125, 1.0)
INCOMING = (0.0625, 0.375, 0.625, 1.0)

# Reference colors measured at pixel (4, 4) of CoreCut's linear 8x8 GPU
# probe. Each row pins the cut at 32% with minimum settings, 50% with
# defaults and 68% with maximum settings. The two exact endpoints are
# independent of these measurements and must match the input pictures.
OUT = OUTGOING[:3]
IN = INCOMING[:3]
INTERIOR = {
    "bank": (OUT, (0.40625, 0.3125, 0.375), IN),
    "beam": (OUT, (1.1953125, 1.0107422, 1.0283203), IN),
    "broken-sync": ((0.74853516, 0.25024414, 0.12597656), (0.18371582, 0.3527832, 0.5366211), (0.21801758, 0.3466797, 0.51171875)),
    "brush": (OUT, IN, IN),
    "chevron": (OUT, (0.24121094, 0.34228516, 0.49487305), IN),
    "cross-fold": (IN, IN, IN),
    "cyanotype": (OUT, (0.3569336, 0.54345703, 0.6621094), (0.06951904, 0.37890625, 0.6254883)),
    "diamonds": ((0.23278809, 0.11175537, 0.09802246), (0.07312012, 0.056243896, 0.06744385), (0.09118652, 0.13745117, 0.2010498)),
    "echo": (OUT, (0.5986328, 0.27734375, 0.23498535), IN),
    "elastic": (OUT, IN, IN),
    "falling-tiles": ((0.59472656, 0.19824219, 0.099121094), IN, IN),
    "film-gate": (OUT, IN, IN),
    "focus": (OUT, (0.40625, 0.3125, 0.375), IN),
    "fuse": (IN, IN, (0.15661621, 0.35766602, 0.55615234)),
    "glass-sun": ((0.5834961, 0.2800293, 0.24572754), (0.63916016, 0.46362305, 0.45996094), (0.2446289, 0.3544922, 0.5083008)),
    "hinge": ((0.7133789, 0.23779297, 0.118896484), IN, IN),
    "ink": (OUT, IN, IN),
    "instant": (OUT, IN, IN),
    "paper-fan": (OUT, (0.062683105, 0.3762207, 0.6269531), (0.06329346, 0.3798828, 0.6333008)),
    "phosphor": ((0.7495117, 0.24987793, 0.124938965), (0.0, 0.0, 0.0), (0.062469482, 0.37475586, 0.6245117)),
    "pixel-bloom": (OUT, OUT, IN),
    "pocket-fall": (OUT, OUT, (0.069885254, 0.3708496, 0.6147461)),
    "prism-tunnel": ((0.5151367, 0.29248047, 0.29541016), IN, IN),
    "rain": (OUT, (0.7006836, 0.25878906, 0.16052246), (0.21923828, 0.34643555, 0.5107422)),
    "rebound": ((0.7495117, 0.24987793, 0.124938965), IN, IN),
    "sherbet": ((0.5834961, 0.2800293, 0.24572754), (0.40625, 0.3125, 0.375), (0.2286377, 0.34472656, 0.50390625)),
    "silk": (OUT, (0.09387207, 0.37158203, 0.6069336), (0.06274414, 0.37524414, 0.6254883)),
    "tear": (OUT, OUT, IN),
    "wake": (OUT, IN, IN),
    "weave": (OUT, (0.06137085, 0.36816406, 0.61376953), (0.062408447, 0.37451172, 0.62402344)),
}


def fixtures(cut: Cut) -> str:
    lines = []
    early, middle, late = INTERIOR[cut.slug]
    for label, preset, progress, color in (
        ("Outgoing shot", "default", 0.0, OUTGOING),
        ("Minimum controls", "min", 0.32, (*early, 1.0)),
        ("Midpoint", "default", 0.5, (*middle, 1.0)),
        ("Maximum controls", "max", 0.68, (*late, 1.0)),
        ("Incoming shot", "default", 1.0, INCOMING),
    ):
        lines.extend([
            "[[probe]]",
            f"name = {json.dumps(label)}",
            f"at = {json.dumps(preset)}",
            f"input = {json.dumps(OUTGOING)}",
            f"to = {json.dumps(INCOMING)}",
            f"progress = {progress}",
            f"expect = {json.dumps(color)}",
            "",
        ])
    return "\n".join(lines)


def generate(directory: Path) -> int:
    """Write only the three package files in each named transition folder."""
    if not directory.is_absolute():
        raise ValueError("An absolute output directory is required.")
    directory.mkdir(parents=True, exist_ok=True)
    for order, cut in enumerate(CUTS, 100):
        folder = directory / cut.package_id
        folder.mkdir(exist_ok=True)
        if folder.resolve() != directory.resolve() / cut.package_id:
            raise ValueError(f"Package folder points outside the output directory: {folder}")
        for filename, source in (
            ("effect.toml", manifest(cut, order)),
            ("effect.wgsl", shader(cut)),
            ("fixtures.toml", fixtures(cut)),
        ):
            path = folder / filename
            if path.is_symlink():
                raise ValueError(f"Refusing to overwrite symbolic link: {path}")
            data = source.encode("utf-8")
            # CoreCut's package stamp includes modification times. Avoid
            # rebuilding an unchanged catalogue on a repeat installation.
            if path.is_file():
                if path.read_bytes() == data:
                    continue
                if path.stat().st_nlink > 1:
                    raise ValueError(f"Refusing to overwrite linked file: {path}")
            path.write_bytes(data)
    return len(CUTS)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Absolute effects directory")
    args = parser.parse_args(argv)
    if not args.directory.is_absolute():
        parser.error("An absolute output directory is required.")
    count = generate(args.directory)
    print(f"Wrote {count} Studio transitions to {args.directory}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
