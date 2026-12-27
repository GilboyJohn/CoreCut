"""Build the original Studio motion and texture effects for CoreCut.

Usage: python effects.py ABSOLUTE_EFFECTS_FOLDER

All artwork is generated from the current frame, analytic shapes and CoreCut's
deterministic hash. There are no remote resources or stored video frames.
Each package can be edited independently after generation.
"""

import argparse
import json
import os
import re
import stat
import tempfile
from dataclasses import dataclass
from pathlib import Path
from textwrap import dedent, indent


@dataclass(frozen=True)
class Effect:
    slug: str
    title: str
    category: str
    description: str
    controls: tuple
    body: str

    @property
    def identifier(self):
        return "studio.v-" + self.slug


EFFECTS = []


def add(slug, title, category, description, strength, knobs, body):
    """Knobs are (shader field, slider label, default percent)."""
    controls = (("amount", "Strength", strength), *knobs)
    EFFECTS.append(Effect(slug, title, category, description, controls, dedent(body).strip()))


# The layer's shorter side sets the unit of length. uv is in 0..1, p has
# its origin in the middle and px is one physical pixel in p's units.
# Only helpers used by a particular program are included in the package.
HELPERS = {
    "turn": """
fn turn(p: vec2f, angle: f32) -> vec2f {
    let c = cos(angle);
    let s = sin(angle);
    return vec2f(c * p.x - s * p.y, s * p.x + c * p.y);
}
""",
    "reflect_uv": """
fn reflect_uv(point: vec2f) -> vec2f {
    return vec2f(1.0) - abs(2.0 * fract(point * 0.5) - vec2f(1.0));
}
""",
    "rect": """
fn rect(point: vec2f, half_size: vec2f, radius: f32) -> f32 {
    let d = abs(point) - half_size + vec2f(radius);
    return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0) - radius;
}
""",
    "silhouette": """
fn silhouette(distance_to_edge: f32, feather: f32) -> f32 {
    return 1.0 - smoothstep(-feather, feather, distance_to_edge);
}
""",
    "field": """
fn field(point: vec2f) -> f32 {
    let cell = floor(point);
    let f = smoothstep(vec2f(0.0), vec2f(1.0), fract(point));
    let top = mix(hash(cell, 17.0), hash(cell + vec2f(1.0, 0.0), 17.0), f.x);
    let low = mix(hash(cell + vec2f(0.0, 1.0), 17.0), hash(cell + vec2f(1.0), 17.0), f.x);
    return mix(top, low, f.y);
}
""",
    "gleam": """
fn gleam(point: vec2f) -> f32 {
    let d = abs(point);
    let arms = exp(-32.0 * min(d.x, d.y)) * (1.0 - smoothstep(0.0, 1.0, length(d)));
    return arms + 0.62 * exp(-9.0 * length(d));
}
""",
    "digit": """
// One seven-segment numeral, with bit zero at the top and bit six across the center.
fn digit(point: vec2f, value: u32, pen: f32) -> f32 {
    let patterns = array<u32, 10>(63u, 6u, 91u, 79u, 102u, 109u, 125u, 7u, 127u, 111u);
    let bits = patterns[value % 10u];
    let q = abs(point);
    let row = select(select(8u, 1u, point.y < 0.0), 64u, q.y < 0.009);
    let col = select(select(16u, 32u, point.y < 0.0), select(4u, 2u, point.y < 0.0), point.x > 0.0);
    let h = max(q.x - 0.009, min(q.y, abs(q.y - 0.018)) - pen);
    let v = max(abs(q.x - 0.009) - pen, q.y - 0.018);
    return min(select(1.0, h, (bits & row) != 0u), select(1.0, v, (bits & col) != 0u));
}
""",
}


# Six particle systems. Each samples two or three independently moving
# grids, with enough room in each cell that the silhouettes never pop
# across the grid lines. Changes in scale give a sense of depth.
def particles(layers, cells, motion, drawing):
    return """
        var paint = base.rgb;
        for (var layer = 0; layer < %d; layer++) {
            let z = f32(layer);
            let density = %s;
            let point = p * density + vec2f(3.16, 8.71) * (z + 1.0) + %s;
            let cell = floor(point);
            let a = hash(cell, 3.0 + z);
            let b = hash(cell, 23.0 + z);
            let k = hash(cell, 11.0 + z);
            let q = fract(point) - vec2f(0.5) - (vec2f(a, b) - vec2f(0.5)) * 0.27;
            %s
        }
    """ % (layers, cells, motion, indent(dedent(drawing).strip(), " " * 12).lstrip())


add("rose-parade", "Rising Hearts", "Romance",
    "Glossy coral hearts float up in three depths. Change their size and the lift speed.",
    85, [("speed", "Lift speed", 45), ("size", "Heart size", 64)],
    particles(3, "3.7 + z * 2.2", "vec2f(0.1 * sin(t + z), t * (0.46 + z * 0.08))", """
        let scale = (0.057 + 0.14 * size) * (0.55 + a * 0.45);
        let d = turn(q, 0.38 * sin(t + k * 6.28)) / scale;
        let h = vec2f(abs(d.x), d.y);
        let lobes = length(h - vec2f(0.38, -0.24)) - 0.49;
        let pointy = max(h.x + 0.82 * h.y - 0.71, -h.y);
        let sd = min(lobes, pointy);
        let shine = 0.55 * exp(-48.0 * dot(d + vec2f(0.4, 0.44), d + vec2f(0.4, 0.44)));
        let rose = mix(vec3f(0.95, 0.09, 0.26), vec3f(1.0, 0.56, 0.68), b) + vec3f(shine);
        paint = mix(paint, rose, silhouette(sd, px * density / scale) * smoothstep(0.46, 0.68, k));
    """))

add("petal-waltz", "Petal Waltz", "Nature",
    "Blossom petals roll and turn in a crosswind. Control the breeze and petal width.",
    95, [("speed", "Breeze", 52), ("size", "Petal width", 54)],
    particles(3, "4.0 + z * 2.1", "vec2f(-0.32 * t - sin(t + z) * 0.19, -t * (0.51 + z * 0.09))", """
        var d = turn(q, t * (0.5 + a * 1.5) + k * 6.28);
        let radius = (0.11 + size * 0.17) * (0.6 + b * 0.4);
        d = d / radius;
        let roll = 0.13 + 0.44 * abs(cos(t * 1.21 + b * 5.0));
        let crease = d.x - 0.12 * d.y * d.y;
        let shape = length(vec2f(crease / roll, d.y)) + 0.16 * d.y;
        let sd = max(shape - 0.86, 0.19 - length(d - vec2f(0.0, -1.0)));
        let color = mix(vec3f(1.0, 0.53, 0.64), vec3f(1.0, 0.93, 0.87), smoothstep(-0.6, 0.3, crease + b * 0.2));
        paint = mix(paint, color, silhouette(sd, px * density / radius) * smoothstep(0.34, 0.44, k));
    """))

add("harbor-bokeh", "Harbor Bokeh", "Light",
    "Warm and cool lens discs drift at different depths. Adjust their drift and defocus.",
    90, [("speed", "Drift", 24), ("size", "Defocus", 74)],
    particles(3, "2.6 + z * 1.15", "vec2f(t * (0.18 - 0.15 * z), 0.23 * sin(t * 0.68 + z))", """
        let radius = (0.15 + size * 0.15) * (0.48 + a * 0.52);
        let d = length(q) / radius;
        let ring = exp(-29.0 * abs(d - 0.81));
        let glow = 0.41 * (1.0 - smoothstep(0.61, 1.1, d)) + 0.37 * ring;
        let lamp = mix(vec3f(0.33, 0.73, 1.0), vec3f(1.0, 0.63, 0.19), smoothstep(0.25, 0.69, b));
        let strength = glow * (0.47 + k * 0.53);
        paint = mix(screen(paint, lamp * strength), lamp, 0.19 * strength);
    """))

add("sugar-stars", "Sugar Stars", "Light",
    "Four-point glints bloom on the brighter parts of the image. Set their speed and reach.",
    95, [("speed", "Twinkle rate", 44), ("size", "Star reach", 63)],
    particles(2, "5.0 + z * 4.0", "vec2f(0.0)", """
        let pulse = pow(0.5 + 0.5 * sin(3.2 * t + k * 6.28), 4.0);
        let d = turn(q, t * 0.16 + b) / (0.08 + size * 0.25);
        let sun = gleam(d) + 0.37 * gleam(turn(d * 1.65, 0.7854));
        let light = smoothstep(0.11, 0.72, luma(sample(uv - q / (density * span)).rgb));
        paint = screen(paint, vec3f(1.0, 0.93, 0.74) * min(1.0, sun * pulse * (0.23 + light)));
    """))

add("foil-shower", "Foil Shower", "Party",
    "Cut foil falls in a tumbling shower. Vary the descent rate and ribbon length.",
    90, [("speed", "Descent", 45), ("size", "Ribbon length", 57)],
    particles(3, "5.4 + z * 2.4", "vec2f(-0.17 * t, -(0.74 + z * 0.24) * t)", """
        let d = turn(q, 6.28 * a + t * (1.1 + k * 2.0));
        let twist = cos(t * 4.0 + b * 9.0 + d.y * 3.4);
        let strip = rect(d, vec2f(0.017 + 0.065 * abs(twist), size * 0.18 + 0.06), 0.009);
        let foil = vec3f(0.58) + 0.39 * cos(vec3f(0.2, 2.3, 4.3) + vec3f(k * 6.28));
        let glint = 0.35 * pow(abs(twist), 8.0);
        paint = mix(paint, foil + vec3f(glint), silhouette(strip, px * density) * smoothstep(0.33, 0.55, b));
    """))

add("firefly-garden", "Firefly Garden", "Nature",
    "Small gold lights trace slow loops over cool shadows. Set flight speed and halo size.",
    87, [("speed", "Flight speed", 36), ("size", "Halo size", 66)],
    particles(2, "4.1 + 3.3 * z", "vec2f(sin(t + z), cos(t * 0.73 + z)) * 0.15", """
        let drift = vec2f(sin(t * 1.6 + b * 5.0), cos(t + a * 6.0)) * 0.12;
        let d = length(q - drift) / (0.06 + 0.16 * size);
        let blink = pow(0.5 + 0.5 * sin(t * 2.1 + k * 6.28), 2.0);
        let spark = exp(-8.0 * d) + exp(-2.7 * d) * 0.35;
        paint = screen(paint * vec3f(0.87, 0.93, 0.97), vec3f(1.0, 0.81, 0.26) * spark * blink);
    """))

# Photo layouts repeat the same live shot. No other media slots or claims
# about access to earlier frames are required.
add("on-the-line", "Photos on a Line", "Collage",
    "Three prints of the current shot hang from clips on a bowed string. Set sway and print size.",
    100, [("speed", "Sway", 38), ("size", "Print size", 77)], """
    let bend = 0.33 - 0.27 * (uv.x - 0.5) * (uv.x - 0.5);
    var paint = mix(base.rgb * 0.34, vec3f(0.12, 0.085, 0.14), 0.38);
    paint = mix(paint, vec3f(0.93, 0.81, 0.61), silhouette(abs(uv.y - bend) - 0.002, texel().y));
    let width = min(0.153 * span.x, 0.23 * span.y) * (0.56 + size * 0.44);
    let card = vec2f(width, width * 1.18);
    for (var i = 0; i < 3; i++) {
        let n = f32(i) - 1.0;
        let hook = vec2f(0.5 + n * 0.315, 0.33 - 0.02679 * n * n);
        let q = turn((uv - hook) * span, 0.073 * sin(t * 1.4 + n) + n * 0.048);
        let d = q - vec2f(0.0, card.y);
        let photo = d + vec2f(0.0, width * 0.12);
        let image = sample(vec2f(0.5) + (photo / (1.86 * width) + vec2f(n * 0.2, 0.0)) / span).rgb;
        let paper = mix(vec3f(1.0, 0.97, 0.91), image, silhouette(rect(photo, vec2f(width * 0.91), 0.0), px));
        let shadow = rect(d - card * 0.06, card, width * 0.03);
        paint *= 1.0 - 0.45 * silhouette(shadow, width * 0.08);
        paint = mix(paint, paper, silhouette(rect(d, card, width * 0.02), px));
        paint = mix(paint, vec3f(0.86, 0.5, 0.24), silhouette(rect(q, card * vec2f(0.052, 0.14), px), px));
    }
""")

add("proof-sheet", "Proof Sheet", "Collage",
    "A contact sheet of cropped frames with one original color frame under a moving red pencil mark.",
    100, [("speed", "Selection speed", 36), ("border", "Gutter", 45)], """
    let tile = uv * 3.0;
    let index = floor(tile.x) + floor(tile.y) * 3.0;
    let choice = floor(fract((0.9 * t + 4.0) / 9.0) * 9.0);
    let q = fract(tile) - vec2f(0.5);
    let shot = sample(vec2f(0.5) + q * (0.77 + 0.21 * hash(floor(tile), 1.0)) + (floor(tile) - vec2f(1.0)) * 0.07).rgb;
    let monochrome = vec3f(luma(shot)) * vec3f(0.91, 0.94, 0.98);
    let area = rect(q, vec2f(0.49 - 0.07 * border), 0.012);
    var paint = mix(vec3f(0.075, 0.061, 0.065), select(monochrome, shot, index == choice), silhouette(area, 2.0 * px));
    let ring = abs(length(turn(q, 0.24) * vec2f(1.0, 1.15)) - 0.407 - 0.009 * sin(q.x * 14.0));
    let circle = silhouette(ring - 0.012, 2.0 * px) * select(0.0, 1.0, index == choice);
    paint = mix(paint, vec3f(1.0, 0.24, 0.14), circle);
""")

add("sliding-triptych", "Sliding Triptych", "Collage",
    "Three upright panes follow different crops of the shot. Change their drift and separator width.",
    100, [("speed", "Pan speed", 28), ("border", "Dividers", 40)], """
    let id = floor(uv.x * 3.0) - 1.0;
    let d = vec2f(fract(uv.x * 3.0) - 0.5, uv.y - 0.5);
    let pan = vec2f(0.16 * id + 0.08 * sin(t + id), 0.035 * cos(0.73 * t + id));
    let image = sample(vec2f(0.5) + pan + d * vec2f(0.29, 0.87)).rgb;
    let tint = mix(image, vec3f(luma(image)) * vec3f(1.0, 0.91, 0.82), abs(id) * 0.61);
    let rule = silhouette(0.5 - abs(d.x) - 0.042 * border, texel().x * 3.0);
    let paint = mix(tint, vec3f(0.98, 0.95, 0.9), rule);
""")

add("film-conveyor", "Film Conveyor", "Retro",
    "A diagonal strip of moving exposures with punched edges travels up the shot.",
    100, [("speed", "Transport speed", 44), ("tilt", "Strip tilt", 60)], """
    let q = turn(p, (tilt - 0.5) * 1.4);
    let w = min(span.x * 0.38, 0.58);
    let track = vec2f(q.x, q.y + 0.38 * t) / w;
    let d = vec2f(track.x, fract(track.y / 1.19 + 0.5) * 1.19 - 0.595);
    let photo = sample(vec2f(0.5) + d / (1.62 * span)).rgb;
    let image = mix(vec3f(0.065, 0.042, 0.029), photo, silhouette(rect(d, vec2f(0.786, 0.55), 0.039), px / w));
    let hole = vec2f(abs(d.x) - 0.902, (fract(track.y * 5.0) - 0.5) * 0.2);
    let cut = silhouette(rect(hole, vec2f(0.042, 0.058), 0.012), px / w);
    let stock = silhouette(abs(track.x) - 1.0, px / w);
    let paint = mix(vec3f(luma(base.rgb) * 0.72 + 0.1), image, stock * (1.0 - cut));
""")

add("postcard-fan", "Postcard Fan", "Collage",
    "Five paper prints open into a fan over a dimmed copy of the shot. Adjust spread and opening speed.",
    100, [("speed", "Fan speed", 29), ("spread", "Spread", 63)], """
    let width = min(span.x * 0.228, span.y * 0.32);
    let halfcard = vec2f(width, width * 1.23);
    var paint = base.rgb * 0.31;
    for (var i = 0; i < 5; i++) {
        let n = f32(i) - 2.0;
        let theta = n * spread * (0.41 + 0.19 * sin(t + 0.9));
        let q = turn(p - vec2f(0.0, width * 1.15), theta) + vec2f(0.0, width * 1.3);
        let sd = rect(q, halfcard, 0.012);
        let image = sample(reflect_uv(vec2f(0.5) + q / (2.0 * width * span) + vec2f(n * 0.052, 0.0))).rgb;
        let paper = mix(vec3f(0.99, 0.96, 0.89), image, silhouette(sd + 0.055 * width, px));
        paint *= 1.0 - 0.5 * silhouette(rect(q - vec2f(0.009), halfcard, 0.012), 0.018);
        paint = mix(paint, paper, silhouette(sd, px));
    }
""")

add("loupe", "Inspector Loupe", "Collage",
    "A brass-rimmed magnifier sweeps over a monochrome image and reveals detail in color.",
    100, [("speed", "Scan speed", 34), ("zoom", "Magnification", 57)], """
    let center = vec2f(0.28 * sin(t * 0.73), 0.19 * cos(t * 1.13)) * span;
    let q = p - center;
    let r = length(q);
    let under = vec3f(luma(base.rgb) * 0.83);
    let inside = sample(vec2f(0.5) + (center + q / (1.2 + 2.8 * zoom)) / span).rgb;
    let rim = mix(vec3f(0.21, 0.13, 0.06), vec3f(1.0, 0.87, 0.52), clamp(q.x - 2.4 * q.y + 0.5, 0.0, 1.0));
    var paint = mix(under * (1.0 - 0.68 * silhouette(length(q - vec2f(0.012)) - 0.23, 0.015)), rim, silhouette(r - 0.23, px));
    paint = mix(paint, inside, silhouette(r - 0.218, px));
    let glint = exp(-82.0 * abs(r - 0.203)) * smoothstep(0.02, 0.18, -q.y - 0.45 * q.x);
    paint = screen(paint, vec3f(0.45 * glint));
""")

# Camera and optical motion. Warps move the sampling position with the
# strength slider instead of dissolving a second copy over the source.
add("time-capsule", "Time Capsule", "Distort",
    "Concentric glass shells bend and enlarge the current frame in a traveling pulse.",
    66, [("speed", "Pulse rate", 44), ("bands", "Shell count", 49)], """
    let radius = length(p);
    let ring = fract((radius * (4.0 + bands * 9.0)) - t * 0.77 + 0.1);
    let bulge = sin(6.283185 * ring) * smoothstep(0.01, 0.16, radius);
    let source_uv = uv + (uv - vec2f(0.5)) * bulge * amount * 0.17;
    let lens = sample(reflect_uv(source_uv));
    let glint = exp(-120.0 * abs(ring - 0.7));
    return vec4f(screen(lens.rgb, vec3f(0.41, 0.71, 0.94) * glint * amount), lens.a);
""")

add("spiral-shutter", "Spiral Shutter", "Motion",
    "A curved zoom trail rotates outside a protected center. Set rotation speed and trail length.",
    83, [("speed", "Rotation", 40), ("trail", "Trail length", 68)], """
    let rate = smoothstep(0.05, 0.54, length(p)) * (0.12 + 0.51 * trail);
    var paint = base.rgb;
    for (var j = 1; j < 10; j++) {
        let k = f32(j) * 0.11 * rate;
        let v = turn(p, k * (0.5 + 0.4 * sin(t * 1.8))) * (1.0 - k * 0.8);
        paint += sample(reflect_uv(vec2f(0.5) + v / span)).rgb;
    }
    paint *= 0.1;
""")

add("reed-glass", "Reed Glass", "Distort",
    "Vertical glass ribs pull the scene into drifting prismatic streaks. Adjust rib pitch and speed.",
    77, [("speed", "Travel speed", 31), ("ribs", "Rib count", 45)], """
    let pitch = 7.0 + 51.0 * ribs;
    let lane = p.x * pitch - t * 0.74;
    let f = fract(lane) - 0.5;
    let u = (uv.x - 0.73 * f / pitch / span.x);
    let v = uv.y + 0.08 * sin(t + hash(vec2f(floor(lane), 0.0), 1.0) * 6.28);
    let q = vec2f(u, v);
    let ray = vec2f(0.037 * f, 0.0) / span;
    let paint = vec3f(sample(reflect_uv(q + ray)).r, sample(reflect_uv(q)).g, sample(reflect_uv(q - ray)).b) + vec3f(0.08 * f);
""")

add("jelly-camera", "Jelly Camera", "Shake",
    "A springy rolling shutter makes the top of the frame lead the bottom. Adjust speed and delay.",
    62, [("speed", "Shake rate", 37), ("delay", "Row delay", 55)], """
    let phase = t * 9.7 - uv.y * delay * 6.28;
    let offset = vec2f(0.064 * sin(phase) + 0.011 * cos(phase * 1.7), 0.019 * cos(phase * 0.92));
    let q = turn(p, amount * 0.043 * sin(phase + 0.3));
    return sample(reflect_uv(vec2f(0.5) + (q + amount * offset) / (span * (1.0 + 0.12 * amount))));
""")

add("snap-recoil", "Snap Recoil", "Shake",
    "A fast handheld punch settles into a damped rebound. Control the interval and force of the roll.",
    72, [("speed", "Hit rate", 42), ("roll", "Rebound roll", 68)], """
    let cycle = t * 1.25 + 0.089;
    let age = fract(cycle);
    let sign_x = select(-1.0, 1.0, hash(vec2f(floor(cycle), 0.0), 7.0) > 0.5);
    let force = sin(21.2 * age) * exp(-6.8 * age) * amount;
    let q = turn(p, sign_x * roll * force * 0.21);
    let shift = vec2f(sign_x * 0.087, -0.07) * force;
    return sample(reflect_uv(vec2f(0.5) + (q + shift) / (span * (1.0 + abs(force) * 0.31))));
""")

add("knot-zoom", "Infinity Tunnel", "Motion",
    "The shot folds into a moving series of nested frames. Set zoom speed and the twist between frames.",
    92, [("speed", "Zoom speed", 25), ("twist", "Tunnel twist", 36)], """
    let point = (uv - vec2f(0.5)) * 2.0;
    let scale = max(0.002, max(abs(point.x), abs(point.y)));
    let z = -log2(scale) + t * 0.56;
    let plane = floor(z);
    let q = turn(point / scale, plane * twist * 0.28) * exp2(-fract(z));
    let shot = sample(reflect_uv(vec2f(0.5) + q * 0.5)).rgb;
    let bevel = 1.0 - smoothstep(0.0, 0.035, fract(z));
    let paint = shot * (1.0 - 0.35 * fract(z)) + vec3f(bevel * 0.17);
""")

# Monitoring, imaging and electronic interference.
add("phosphor-patrol", "Night Camera", "Camera",
    "A green image intensifier raises shadows inside a round viewport. Adjust gain and sensor grain.",
    97, [("gain", "Shadow gain", 57), ("noise", "Sensor grain", 41)], """
    let v = 1.0 - exp(-max(0.0, luma(base.rgb)) * (1.1 + 2.9 * gain));
    let n = hash(floor(uv * frame.size), floor(frame.time * 18.0)) - 0.5;
    let falloff = 1.0 - smoothstep(0.38, 0.61, length(p));
    let light = v + n * noise * 0.28;
    let edge = exp(-63.0 * abs(length(p) - 0.48));
    let paint = vec3f(0.46, 1.0, 0.47) * max(0.0, light * falloff + 0.15 * edge) + vec3f(0.009, 0.04, 0.026);
""")

add("radiometer", "False Color Scope", "Camera",
    "A moving sensor sweep maps brightness from plum through scarlet to cream. Set sensitivity and sweep speed.",
    94, [("speed", "Sweep speed", 37), ("gain", "Sensitivity", 47)], """
    let v = clamp((luma(base.rgb) - 0.54) * 1.5 + gain, 0.0, 1.0);
    let low = mix(vec3f(0.036, 0.046, 0.149), vec3f(0.68, 0.04, 0.41), smoothstep(0.05, 0.47, v));
    let mid = mix(low, vec3f(1.0, 0.46, 0.05), smoothstep(0.46, 0.72, v));
    let beam = 0.09 * exp(-13.0 * fract(0.37 * t - uv.y));
    let paint = mix(mid, vec3f(1.0, 0.99, 0.79), smoothstep(0.71, 0.98, v)) + vec3f(beam);
""")

add("live-tally", "Recording Monitor", "Camera",
    "A red tally lamp, focus marks, battery gauge and elapsed timeline clock frame the shot.",
    94, [("inset", "Safe margin", 34), ("stroke", "Mark width", 44)], """
    let margin = 0.034 + 0.115 * inset;
    let inner = 0.5 * span - vec2f(margin);
    let q = inner - abs(p);
    let pen = 0.0012 + 0.0048 * stroke;
    let corners = min(rect(q - vec2f(0.042, 0.0), vec2f(0.042, pen), pen), rect(q - vec2f(0.0, 0.042), vec2f(pen, 0.042), pen));
    let focus = min(rect(p, vec2f(0.024, pen * 0.53), 0.0), rect(p, vec2f(pen * 0.53, 0.024), 0.0));
    let meter = p - vec2f(inner.x - 0.097, 0.047 - inner.y);
    let battery = abs(rect(meter, vec2f(0.049, 0.022), 0.004)) - pen * 0.72;
    let cells = rect(meter + vec2f(0.007, 0.0), vec2f(0.033, 0.013), 0.002);
    let clock = p - vec2f(0.0, inner.y - 0.046);
    let seconds = u32(max(0.0, floor(frame.time)));
    let pen2 = 0.0014 + 0.32 * pen;
    let minutes = min(digit(clock + vec2f(0.057, 0.0), seconds / 600u, pen2), digit(clock + vec2f(0.024, 0.0), seconds / 60u, pen2));
    let ticks = min(digit(clock - vec2f(0.024, 0.0), (seconds / 10u) % 6u, pen2), digit(clock - vec2f(0.057, 0.0), seconds, pen2));
    let separator = length(vec2f(clock.x, abs(clock.y) - 0.007)) - pen2;
    let readout = min(separator, min(minutes, ticks));
    let mark = min(readout, min(min(corners, focus), min(battery, cells)));
    var paint = mix(base.rgb, vec3f(0.027), 0.7 * silhouette(mark - 0.0014, px));
    paint = mix(paint, vec3f(1.0), silhouette(mark, px));
    let lamp = length(p + inner - vec2f(0.073, 0.05)) - 0.019;
    let red = vec3f(0.88 + 0.12 * cos(frame.time * 3.14), 0.07, 0.045);
    paint = mix(paint, red, silhouette(lamp, px));
""")

add("lost-macroblocks", "Lost Macroblocks", "Glitch",
    "Rectangular regions lose their chroma or borrow a neighboring block. Adjust update rate and loss.",
    80, [("speed", "Update rate", 49), ("loss", "Packet loss", 37)], """
    let block = floor(uv * span * vec2f(12.0, 21.0));
    let tick = floor(t * 7.0);
    let id = hash(block, tick);
    let offset = vec2f(hash(block, tick + 8.0) - 0.5, hash(block, tick + 44.0) - 0.5) * vec2f(0.43, 0.16);
    let other = sample(reflect_uv(uv + offset)).rgb;
    let lifted = vec3f(luma(base.rgb)) + (other - vec3f(luma(other))) * 1.8;
    let mixup = select(other, lifted, id < loss * 0.37);
    let paint = mix(base.rgb, mixup, 1.0 - smoothstep(loss * 0.53, 0.03 + loss * 0.53, id));
""")

add("fax-feed", "Fax Feed", "Retro",
    "A paper feed crawls through a misaligned monochrome line scanner. Adjust feed speed and ink threshold.",
    94, [("speed", "Paper speed", 36), ("threshold", "Ink threshold", 56)], """
    let row = floor(uv.y * 280.0);
    let y = (row + 0.5) / 280.0;
    let jitter = (hash(vec2f(row, floor(t * 12.0)), 8.0) - 0.5) * 0.006;
    let band = exp(-42.0 * abs(y - fract(0.35 * t + 0.28)));
    let shot = sample(reflect_uv(vec2f(uv.x + jitter + 0.053 * band, y))).rgb;
    let ink = smoothstep(threshold - 0.12, threshold + 0.12, luma(shot) + jitter * 36.0);
    let paper = vec3f(0.98, 0.95, 0.84) * (1.0 - 0.19 * band);
    let paint = mix(vec3f(0.105, 0.116, 0.13), paper, ink);
""")

add("spectrum-delay", "Chroma Delay", "Retro",
    "A wavering analog color signal arrives later than the sharp monochrome image. Control speed and color lag.",
    92, [("speed", "Drift speed", 28), ("lag", "Color lag", 58)], """
    let length_x = lag * (0.026 + 0.012 * sin(t * 3.0 + uv.y * 6.28));
    var chroma = vec3f(0.0);
    for (var i = 1; i <= 6; i++) {
        let c = sample(uv - vec2f(length_x * f32(i) * 0.39, 0.0)).rgb;
        chroma += (c - vec3f(luma(c))) / 6.0;
    }
    let paint = max(vec3f(0.0), vec3f(luma(base.rgb)) + 1.43 * chroma);
""")

# Weather and light.
add("lagoon", "Lagoon Light", "Light",
    "Crossing ripples paint a luminous net of refracted sunlight. Adjust the wave speed and scale.",
    72, [("speed", "Wave speed", 36), ("size", "Ripple scale", 52)], """
    let q = p * (31.0 - 23.0 * size);
    let phase = vec2f(sin(q.y * 1.21 + t * 0.68), cos(q.x + t));
    let waves = sin(q + 1.6 * phase + vec2f(t * 0.84, -0.79 * t));
    let cross = sin(1.31 * q.x - 0.79 * q.y + t * 0.7);
    let caustic = exp(-6.2 * abs(waves.x + waves.y + 0.5 * cross));
    let wet = sample(reflect_uv(uv + phase * 0.005 / span)).rgb * vec3f(0.84, 0.97, 1.0);
    let paint = screen(wet, vec3f(0.25, 0.55, 0.54) * caustic);
""")

add("polar-curtain", "Polar Curtain", "Light",
    "Feathered green and violet ribbons drift across the upper frame. Adjust their speed and reach.",
    80, [("speed", "Drift", 40), ("reach", "Curtain depth", 50)], """
    let x = p.x * 4.0 + t * 0.28;
    let noise = field(vec2f(x, t * 0.37));
    let arc = 0.29 + 0.095 * sin(x * 1.8) + 0.19 * noise;
    let ray = field(vec2f(x * 55.0, t * 0.68));
    let h = arc - uv.y + 0.015 * ray;
    let fade = smoothstep(-0.047, 0.02, h) * exp(-max(h, 0.0) * (15.0 - reach * 11.0));
    let tint = mix(vec3f(0.14, 0.96, 0.66), vec3f(0.67, 0.27, 1.0), smoothstep(0.01, 0.19, h));
    let paint = screen(base.rgb * vec3f(0.77, 0.82, 0.93), tint * fade * (0.45 + 0.5 * ray));
""")

add("crosswind", "Crosswind Rain", "Nature",
    "Three planes of slanting rain blow across a cool mist. Control rainfall speed and wind direction.",
    85, [("speed", "Rain speed", 46), ("wind", "Wind direction", 71)], """
    var rain = 0.0;
    for (var i = 0; i < 3; i++) {
        let z = f32(i);
        let q = turn(p, (wind - 0.5) * 1.57) * vec2f(67.0 - z * 17.0, 6.0 + z);
        let drop = q - vec2f(0.0, t * (12.0 - z * 2.2) + hash(vec2f(floor(q.x), z), 9.0));
        let a = hash(floor(drop), z);
        let d = fract(drop) - vec2f(0.28 + a * 0.44, 0.5);
        let w = max(0.064, px * 42.0);
        rain += (1.0 - smoothstep(0.0, w, abs(d.x))) * (1.0 - smoothstep(0.0, 0.28, abs(d.y))) * a * 0.81;
    }
    let paint = screen(base.rgb * vec3f(0.82, 0.88, 0.96), vec3f(0.76, 0.87, 0.94) * min(1.0, rain + 0.057));
""")

add("rain-window", "Rain Window", "Nature",
    "Sliding water beads magnify the image under the glass. Change descent speed and bead size.",
    95, [("speed", "Descent", 31), ("size", "Bead size", 57)], """
    let density = 18.0 - size * 12.0;
    let column = floor(p.x * density);
    let speed_y = hash(vec2f(column, 0.0), 3.0);
    let grid = p * density - vec2f(0.0, t * speed_y * 0.71 + speed_y * 34.0);
    let seed = hash(floor(grid), 6.0);
    let d = fract(grid) - vec2f(0.33 + 0.34 * seed, 0.48);
    let q = d * vec2f(1.0, 0.69) / (0.06 + seed * 0.19);
    let radius = length(q);
    let shot = sample(uv - d * (0.9 - radius * 0.15) / (density * span)).rgb;
    let highlight = exp(-38.0 * dot(q + vec2f(0.31, 0.43), q + vec2f(0.31, 0.43)));
    let bead = shot * (1.08 - 0.26 * radius) + vec3f(highlight * 0.65 + 0.29 * smoothstep(0.5, 1.0, q.y));
    let paint = mix(base.rgb, bead, silhouette(radius - 1.0, 0.11));
""")

add("late-blinds", "Sun Through Blinds", "Light",
    "Soft slats of warm light move across the room, broken by a window frame. Set angle and speed.",
    82, [("speed", "Sun movement", 17), ("angle", "Slat angle", 66)], """
    let q = turn(p, (angle - 0.5) * 1.84);
    let phase = q.y + t * 0.019;
    let slat = smoothstep(-0.53, 0.25, cos(phase * 56.0));
    let bar = smoothstep(0.021, 0.044, abs(q.x + 0.18 + t * 0.016));
    let window = 1.0 - smoothstep(0.36, 0.91, length(q + vec2f(0.08, 0.19)));
    let ray = slat * bar * window;
    let lit = base.rgb * vec3f(1.21, 1.08, 0.94) + vec3f(0.075, 0.039, 0.014);
    let paint = mix(base.rgb * vec3f(0.72, 0.77, 0.86), lit, ray);
""")

add("star-filter", "Cross Screen", "Light",
    "Bright highlights send out crossed diffraction rays. Set the glass angle and ray length.",
    91, [("angle", "Glass angle", 43), ("reach", "Ray length", 53)], """
    let axis = turn(vec2f(0.002 + 0.013 * reach, 0.0), angle * 1.57);
    let perp = vec2f(-axis.y, axis.x);
    var rays = vec3f(0.0);
    for (var i = -6; i <= 6; i++) {
        let k = f32(i);
        let a = sample(uv + k * axis / span).rgb;
        let b = sample(uv + k * perp / span).rgb;
        rays += (a * smoothstep(0.68, 1.0, luma(a)) + b * smoothstep(0.68, 1.0, luma(b))) * (1.0 - abs(k) / 7.0);
    }
    let paint = screen(base.rgb, min(vec3f(1.0), rays * vec3f(0.16, 0.14, 0.12)));
""")

# Printmaking and detail.
add("copperplate", "Copperplate", "Comic",
    "Crossed engraved lines thicken in shadow and ease into ivory highlights. Set line spacing and ink depth.",
    94, [("spacing", "Line spacing", 50), ("depth", "Ink depth", 56)], """
    let v = clamp(luma(base.rgb), 0.0, 1.0);
    let pitch = max(0.004 + spacing * 0.014, 3.0 * px);
    let q = turn(p, 0.51) / pitch;
    let aa = px / pitch;
    let dark = 1.0 - v;
    let hatch = silhouette(abs(fract(q.x + 0.16 * v) - 0.5) - dark * depth, aa);
    let cross = silhouette(abs(fract(q.y) - 0.5) - max(0.0, dark - 0.38) * 0.59, aa);
    let ink = max(hatch, cross * smoothstep(0.38, 0.46, dark));
    let paint = mix(vec3f(0.97, 0.925, 0.82), vec3f(0.105, 0.127, 0.185), max(ink, 0.67 * edge_at(uv)));
""")

add("hero-lines", "Hero Lines", "Comic",
    "A fan of moving ink strokes points toward an open center. Control movement and the clear area.",
    91, [("speed", "Line speed", 46), ("gap", "Clear center", 48)], """
    let a = atan2(p.y, p.x + 0.00001);
    let radius = length(p);
    let lane = (a / 6.283185 + 0.5) * 156.0;
    let id = hash(vec2f(floor(lane), 0.0), 53.0);
    let start = 0.08 + 0.34 * gap + 0.14 * id + 0.04 * sin(t * 8.0 + id * 14.0);
    let reach = smoothstep(start, start + 0.23, radius);
    let f = abs(fract(lane) - 0.5);
    let line = silhouette(f - reach * (0.1 + id * 0.28), 0.043) * reach;
    let ink = select(vec3f(0.058, 0.062, 0.136), vec3f(1.0, 0.96, 0.75), id > 0.59);
    let paint = mix(base.rgb, ink, line);
""")

add("two-ink", "Two Ink Print", "Comic",
    "Offset coral and turquoise ink plates leave a grainy paper texture. Adjust the registration and grain.",
    93, [("offset", "Plate offset", 43), ("grain", "Paper grain", 34)], """
    let shift = vec2f(0.012, -0.006) * offset / span;
    let redplate = sample(uv - shift).rgb;
    let blueplate = sample(uv + shift).rgb;
    let fibre = hash(floor(uv * frame.size), 9.0) - 0.5;
    let red = smoothstep(0.12, 0.94, 1.0 - redplate.g + 0.18 * redplate.r);
    let blue = smoothstep(0.08, 0.95, 1.0 - blueplate.r + 0.1 * blueplate.b);
    let paper = vec3f(1.0, 0.963, 0.887) + vec3f(fibre * grain * 0.34);
    let paint = paper * mix(vec3f(1.0), vec3f(1.0, 0.3, 0.25), red) * mix(vec3f(1.0), vec3f(0.044, 0.62, 0.77), blue);
""")

add("electric-contour", "Electric Contours", "Neon",
    "Colored neon lines follow bands of equal brightness and travel across the image. Set speed and line spacing.",
    90, [("speed", "Color travel", 28), ("spacing", "Contour spacing", 54)], """
    let val = clamp(luma(base.rgb), 0.0, 1.0);
    let phase = val * (12.0 - 9.0 * spacing) + t * 0.49;
    let d = abs(fract(phase) - 0.5);
    let hue = vec3f(0.53) + 0.47 * cos(vec3f(0.2, 2.34, 4.51) + vec3f(3.14 * val + t * 0.86));
    let light = exp(-17.0 * d) + 0.41 * exp(-5.0 * d);
    let paint = screen(base.rgb * 0.36, min(vec3f(1.0), hue * light + vec3f(0.4 * exp(-70.0 * d))));
""")

add("foil-relief", "Foil Relief", "Details",
    "A rotating light reveals raised metallic edges in the shot. Set the depth and sweep speed.",
    87, [("speed", "Light sweep", 29), ("depth", "Relief depth", 62)], """
    let delta = texel() * (1.0 + 3.0 * depth);
    let gx = luma(sample(uv + vec2f(delta.x, 0.0)).rgb) - luma(sample(uv - vec2f(delta.x, 0.0)).rgb);
    let gy = luma(sample(uv + vec2f(0.0, delta.y)).rgb) - luma(sample(uv - vec2f(0.0, delta.y)).rgb);
    let normal = normalize(vec3f(vec2f(gx, gy) * (1.0 + 9.0 * depth), 1.0));
    let light = normalize(vec3f(cos(t + 0.7), sin(t + 0.7), 0.78));
    let specular = pow(max(0.0, dot(normal, normalize(light + vec3f(0.0, 0.0, 1.0)))), 17.0);
    let paint = vec3f(0.77, 0.63, 0.42) * (0.29 + 0.53 * dot(normal, light) + 0.25 * luma(base.rgb)) + vec3f(0.49 * specular);
""")

add("focus-peaking", "Focus Peaking", "Details",
    "A camera-style focus aid draws bright color on fine edges. Select the edge threshold and marker hue.",
    91, [("threshold", "Edge threshold", 37), ("hue", "Marker hue", 7)], """
    let edge = edge_at(uv);
    let mask = smoothstep(threshold * 0.88, threshold * 0.88 + 0.11, edge);
    let marker = vec3f(0.53) + 0.47 * cos(vec3f(6.283185 * hue) + vec3f(0.0, 4.18879, 2.09439));
    let paint = mix(mix(base.rgb, vec3f(luma(base.rgb)), 0.58), marker, mask);
""")


def manifest(effect, order):
    text = f"""# Generated by Studio effects.py
format = 2

[effect]
id = "{effect.identifier}"
name = {json.dumps(effect.title)}
kind = "effect"
category = {json.dumps(effect.category)}
order = {order}
intensity = "amount"
description = {json.dumps(effect.description)}
"""
    for key, label, default in effect.controls:
        text += f"""
[[param]]
key = "{key}"
label = {json.dumps(label)}
unit = "%"
min = 0
max = 100
default = {default}
step = 1
"""
    return text + '\n[wgsl]\nentry = "effect.wgsl"\nspace = "display"\n'


def shader(effect):
    keys = [key for key, _, _ in effect.controls]
    fields = ", ".join(key + ": f32" for key in keys)
    lines = [
        "// Generated by Studio effects.py",
        "// " + effect.description,
        "struct Params { " + fields + " }",
    ]
    for name, function in HELPERS.items():
        if name + "(" in effect.body:
            lines.append(function.rstrip())
    lines += [
        "",
        "fn effect(uv: vec2<f32>) -> vec4<f32> {",
        "    let base = sample(uv);",
        "    let amount = clamp(params.amount * 0.01, 0.0, 1.0);",
        "    if (amount == 0.0) { return base; }",
    ]
    for key in keys[1:]:
        lines.append(f"    let {key} = params.{key} * 0.01;")
    if "speed" in keys:
        lines.append("    let t = frame.time * speed * 2.0;")
    if re.search(r"\b(?:p|px|span)\b", effect.body):
        lines += [
            "    let px = 1.0 / min(frame.size.x, frame.size.y);",
            "    let span = frame.size * px;",
            "    let p = (uv - vec2f(0.5)) * span;",
        ]
    lines.append(indent(effect.body, "    "))
    if "return " not in effect.body:
        lines.append("    return vec4f(mix(base.rgb, paint, amount), base.a);")
    return "\n".join(lines + ["}", ""])


# Reference colors are linear-light RGBA samples at the center of an
# 8-pixel square, t=0. The minimum case exercises exact bypass. The
# active case also checks preservation of fractional coverage.
# Flat colors unaffected by the active shader use the input as reference.
# Nonidentity colors were measured using CoreCut's own half-float compositor.
REFERENCE = {
    "copperplate": [0.47143555, 0.4243164, 0.33496094, 0.75],
    "crosswind": [0.49145508, 0.47680664, 0.42407227, 0.75],
    "electric-contour": [0.05303955, 0.03543091, 0.026290894, 0.75],
    "fax-feed": [0.8984375, 0.8232422, 0.60498047, 0.75],
    "firefly-garden": [0.21325684, 0.1862793, 0.11047363, 0.75],
    "focus-peaking": [0.31274414, 0.2565918, 0.19030762, 0.75],
    "foil-relief": [0.37451172, 0.24682617, 0.11175537, 0.75],
    "foil-shower": [0.26782227, 0.34838867, 0.14892578, 0.75],
    "knot-zoom": [0.14746094, 0.09832764, 0.04916382, 0.75],
    "lagoon": [0.27954102, 0.23718262, 0.125, 0.75],
    "late-blinds": [0.24938965, 0.17285156, 0.09680176, 0.75],
    "live-tally": [0.3635254, 0.2607422, 0.1517334, 0.75],
    "loupe": [0.40161133, 0.2697754, 0.1270752, 0.75],
    "on-the-line": [0.4091797, 0.3088379, 0.19519043, 0.75],
    "petal-waltz": [0.42919922, 0.24951172, 0.14501953, 0.75],
    "phosphor-patrol": [0.097595215, 0.6166992, 0.10827637, 0.75],
    "polar-curtain": [0.23010254, 0.17211914, 0.10882568, 0.75],
    "postcard-fan": [0.37768555, 0.2824707, 0.17236328, 0.75],
    "proof-sheet": [0.47460938, 0.1854248, 0.087890625, 0.75],
    "radiometer": [0.45361328, 0.0066947937, 0.08947754, 0.75],
    "reed-glass": [0.40673828, 0.27514648, 0.14196777, 0.75],
    "rose-parade": [0.4584961, 0.20214844, 0.12976074, 0.75],
    "sliding-triptych": [0.38842773, 0.26293945, 0.13586426, 0.75],
    "spectrum-delay": [0.42578125, 0.24499512, 0.086120605, 0.75],
    "two-ink": [0.5229492, 0.24121094, 0.19250488, 0.75],
}
MAXIMUM = {
    "copperplate": [0.13452148, 0.13195801, 0.12902832, 1],
    "crosswind": [0.06359863, 0.32055664, 0.734375, 1],
    "electric-contour": [0.008255005, 0.03945923, 0.099731445, 1],
    "fax-feed": [0.00447464, 0.005683899, 0.0074691772, 1],
    "firefly-garden": [0.034576416, 0.2685547, 0.67529297, 1],
    "focus-peaking": [0.17565918, 0.33154297, 0.4716797, 1],
    "foil-relief": [0.38354492, 0.25219727, 0.11224365, 1],
    "foil-shower": [0.05709839, 0.4765625, 0.6152344, 1],
    "knot-zoom": [0.022216797, 0.13330078, 0.2775879, 1],
    "lagoon": [0.041107178, 0.34838867, 0.78125, 1],
    "late-blinds": [0.14904785, 0.5053711, 0.6972656, 1],
    "live-tally": [0.095214844, 0.36254883, 0.6689453, 1],
    "loupe": [0.091796875, 0.38549805, 0.68896484, 1],
    "on-the-line": [0.10131836, 0.3852539, 0.7026367, 1],
    "petal-waltz": [0.12060547, 0.35205078, 0.70703125, 1],
    "phosphor-patrol": [0.12445068, 0.8461914, 0.14367676, 1],
    "polar-curtain": [0.033355713, 0.23278809, 0.65625, 1],
    "postcard-fan": [0.15637207, 0.31030273, 0.42797852, 1],
    "proof-sheet": [0.15039063, 0.26611328, 0.49194336, 1],
    "radiometer": [1, 0.9765625, 0.5683594, 1],
    "reed-glass": [0.06732178, 0.38867188, 0.8017578, 1],
    "rose-parade": [0.16894531, 0.26757813, 0.5722656, 1],
    "sliding-triptych": [0.08050537, 0.3955078, 0.7807617, 1],
    "spectrum-delay": [0.0184021, 0.40893555, 1.0703125, 1],
    "two-ink": [0.012542725, 0.27612305, 0.34838867, 1],
}


def fixtures(effect):
    sample = [0.375, 0.25, 0.125, 0.75]
    expected = REFERENCE.get(effect.slug, sample)
    bright = [0.0625, 0.375, 0.78125, 1.0]
    return f"""# Generated by Studio effects.py
[[probe]]
name = "Zero strength keeps the source"
at = "min"
input = [0.25, 0.5, 0.75, 1.0]
expect = [0.25, 0.5, 0.75, 1.0]

[[probe]]
name = "Active effect on a uniform translucent frame"
input = {sample}
expect = {expected}

[[probe]]
name = "All controls at maximum"
at = "max"
input = {bright}
expect = {MAXIMUM.get(effect.slug, bright)}
"""


def ensure_folder(path):
    """Refuse linked directories including Windows junctions, even in ancestors."""
    if not path.is_absolute() or ".." in path.parts:
        raise ValueError("Choose an absolute folder without parent traversal.")
    for parent in [*reversed(path.parents), path]:
        parent.mkdir(exist_ok=True)
        meta = parent.lstat()
        if not stat.S_ISDIR(meta.st_mode) or getattr(meta, "st_file_attributes", 0) & 0x400:
            raise ValueError(f"Expected a real directory at {parent}")


def write_package(folder, files):
    """Regeneration only replaces owned files. Preserve all other files."""
    ensure_folder(folder)
    for name, content in files.items():
        target = folder / name
        try:
            meta = target.lstat()
        except FileNotFoundError:
            continue
        if (not stat.S_ISREG(meta.st_mode)
                or getattr(meta, "st_file_attributes", 0) & 0x400
                or meta.st_nlink != 1):
            raise ValueError(f"Refusing to replace a linked file at {target}")
        with target.open("rb") as old:
            if old.readline(96) != content.partition("\n")[0].encode() + b"\n":
                raise ValueError(f"Refusing to overwrite an unrelated file at {target}")
    for name, content in files.items():
        target = folder / name
        with tempfile.NamedTemporaryFile(dir=folder, delete=False) as stream:
            temp_path = Path(stream.name)
            stream.write(content.encode())
        try:
            os.replace(temp_path, target)
        finally:
            temp_path.unlink(missing_ok=True)


def generate(output):
    ensure_folder(output)
    for n, effect in enumerate(EFFECTS, 1):
        write_package(output / effect.identifier, {
            "effect.wgsl": shader(effect),
            "fixtures.toml": fixtures(effect),
            "effect.toml": manifest(effect, n),
        })


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Absolute CoreCut effects directory")
    args = parser.parse_args()
    generate(args.output)
    print(f"Wrote {len(EFFECTS)} video effects to {args.output}")
