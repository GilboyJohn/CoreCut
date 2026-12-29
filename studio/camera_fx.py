"""Camera effects and transitions for the original Studio collection.

The shot effects work in display space. Offsets measured in units of the
shorter side use span, while the two-shot cuts work in scene-linear light
and use axis to keep their shapes proportional on landscape and portrait.
"""
from textwrap import dedent

from effects import Effect
from transitions import Cut, Knob


def look(slug, title, group, description, strength, knobs, shader):
    controls = (("amount", "Strength", strength), *knobs)
    return Effect(slug, title, group, description, controls, dedent(shader).strip())


SPEED = ("speed", "Speed", 43)
RADIUS = ("radius", "Radius", 48)
ANGLE = ("angle", "Angle", 36)

EFFECTS = (
    # Optics. Work from the actual highlights and edges of the shot.
    look("anamorphic-bloom", "Anamorphic Bloom", "Light",
         "Bright details cast horizontal streaks. Tune the highlight threshold and choose a cool or warm lens.",
         78, (("reach", "Streak length", 62), ("threshold", "Highlight threshold", 58),
              ("warmth", "Warmth", 14)), """
        let threshold_luma = 0.46 + 0.49 * threshold;
        let lens = mix(vec3f(0.015, 0.42, 1.0), vec3f(1.0, 0.51, 0.17), warmth);
        var glow = vec3f(0.0);
        for (var j = -8; j <= 8; j++) {
            let q = f32(j) * 0.125;
            let dx = q * abs(q) * (0.012 + reach * 0.28);
            let c = sample_premultiplied(reflect_uv(uv + vec2f(dx, 0.0) / span));
            let y = luma(c.rgb) / max(0.0001, c.a);
            let bright = smoothstep(threshold_luma, threshold_luma + 0.11, y);
            glow += bright * mix(c.rgb, vec3f(y * c.a), 0.74) * (1.0 - abs(q) * 0.84);
        }
        let paint = screen(base.rgb, lens * glow * 0.184);
    """),
    look("split-leak", "Split Light Leak", "Film",
         "A hot red seam and a blue reflection drift across a double exposure.",
         72, (SPEED, ("width", "Light spread", 52), ("balance", "Cool light", 43)), """
        let track = 0.27 + 0.21 * cos(1.9 * t) + 0.09 * sin(2.8 * t + uv.y);
        let d = uv.x - track - 0.19 * (uv.y - 0.5);
        let spread = 0.025 + 0.23 * width;
        let rim = exp(-abs(d) * 170.0) * 0.78;
        let red = exp(-abs(d) / spread) * (0.25 + 0.68 * smoothstep(-spread, 0.0, d));
        let cyan = exp(-abs(uv.x + 0.36 * uv.y - 1.18 + 0.22 * track) / spread);
        let flare = red * vec3f(1.0, 0.21, 0.06) + rim * vec3f(0.92, 0.58, 0.21)
                    + balance * cyan * vec3f(0.05, 0.69, 1.0);
        let echo = sample(reflect_uv(uv + vec2f(0.031, 0.0))).rgb;
        let paint = screen(mix(base.rgb, echo, 0.31 * red), flare);
    """),
    look("velvet-focus", "Velvet Focus", "Lens",
         "Soften skin and bright surfaces while keeping detail along high-contrast edges.",
         73, (RADIUS, ("detail", "Protect edges", 65)), """
        let blur = soften(uv, 1.0 + radius * radius * 0.042 / px);
        let diff = length(blur - base.rgb);
        let keep = detail * smoothstep(0.024, 0.25, diff);
        let haze = smoothstep(0.28, 0.89, luma(blur));
        let soft = screen(blur, haze * vec3f(0.26, 0.22, 0.17));
        let paint = mix(soft, base.rgb, keep);
    """),
    look("portrait-iris", "Portrait Iris", "Lens",
         "Keep a round area sharp above the center of the frame. Defocused highlights gather around it.",
         94, (("focus", "Clear area", 36), ("blur", "Lens blur", 58),
              ("height", "Focus height", 42)), """
        let point = (uv - vec2f(0.5, height)) * span;
        let r = 0.045 + 0.54 * focus;
        let out_of_focus = smoothstep(r, r + 0.21, length(point));
        var disk = vec4f(base.rgb * base.a, base.a);
        for (var i = 0; i < 16; i++) {
            let a = f32(i) * 2.399963;
            let delta = vec2f(cos(a), sin(a)) * sqrt((f32(i) + 1.0) / 16.0);
            let q = reflect_uv(uv + delta * (out_of_focus * blur * 0.045) / span);
            let c = sample_premultiplied(q);
            let y = luma(c.rgb) / max(0.0001, c.a);
            disk += c * (1.0 + 6.0 * smoothstep(0.71, 1.0, y));
        }
        let paint = disk.rgb / max(0.0001, disk.a);
    """),
    look("double-portrait", "Double Portrait", "Lens",
         "Overlay a mirrored close-up in the shadows. Move the second face left or right and set the scale.",
         82, (("shift", "Offset", 65), ("zoom", "Close-up", 43),
              ("exposure", "Second exposure", 82)), """
        let q = (uv - 0.5) * vec2f(-1.0, 1.0) / (1.0 + zoom * 0.95);
        let other = sample(reflect_uv(q + vec2f(0.5 + (shift - 0.5) * 0.74, 0.5)));
        let y = luma(base.rgb);
        let veil = (1.0 - 0.53 * smoothstep(0.12, 0.97, y)) * exposure * other.a;
        let paint = mix(base.rgb, other.rgb, veil * 0.88) + (other.rgb - 0.4) * veil * 0.25;
    """),

    # Camera and signal motion. Animation uses seconds, never the export frame rate.
    look("zoom-echoes", "Zoom Echoes", "Camera",
         "A pulse sends four increasingly large copies of the current shot outward from the center.",
         83, (SPEED, ("reach", "Trail length", 64)), """
        let pulse = 0.5 + 0.5 * sin(t * 3.65 - 0.78);
        var trail = base.rgb;
        var weight = 1.0;
        for (var j = 1; j <= 4; j++) {
            let k = f32(j);
            let scale = 1.0 + k * pulse * reach * 0.34;
            let c = sample_premultiplied(0.5 + (uv - 0.5) / scale);
            let gain = (1.0 - k * 0.16) * pulse;
            trail += gain * c.rgb;
            weight += gain * c.a;
        }
        let paint = trail / weight;
    """),
    look("dolly-warp", "Dolly Warp", "Camera",
         "The lens pulls the edges back while pushing into a subject at the chosen height.",
         98, (SPEED, ("depth", "Lens depth", 68), ("height", "Focus height", 45)), """
        let anchor = vec2f(0.5, height);
        let u = uv - anchor;
        let strength = depth * (0.5 + 0.5 * sin(1.83 * t));
        let bend = 1.0 - 0.43 * strength * cos(3.14 * min(1.0, length(u) * 1.66));
        let paint = sample(reflect_uv(anchor + u * bend)).rgb;
    """),
    look("scan-roll", "Rolling Shutter Twist", "Camera",
         "A tilted readout sweeps down the shot. Each row catches a different point of a quick camera roll.",
         95, (SPEED, ("roll", "Roll", 54), ("readout", "Readout time", 57)), """
        let wave = 2.37 * t - uv.y * (1.5 + readout * 5.0);
        let angle = roll * 0.63 * sin(wave);
        let q = turn(p, angle) / (1.0 + 0.28 * abs(angle));
        let paint = sample(reflect_uv(0.5 + q / span)).rgb;
    """),
    look("rgb-orbit", "RGB Orbit", "Glitch",
         "Red, green and blue copies circle a common center. Increase the distance for three distinct outlines.",
         88, (SPEED, ("spread", "Separation", 52)), """
        let step_size = 0.047 * spread * spread;
        let shift = step_size * vec2f(cos(2.3 * t), sin(2.3 * t));
        let red = sample(reflect_uv(uv + shift / span)).r;
        let green = sample(reflect_uv(uv + turn(shift, 2.094395) / span)).g;
        let blue = sample(reflect_uv(uv + turn(shift, -2.094395) / span)).b;
        let paint = vec3f(red, green, blue);
    """),
    look("tracking-jump", "Tracking Jump", "Glitch",
         "A tape search rolls the picture through a noisy splice. Individual rows bow near the splice.",
         89, (SPEED, ("tracking", "Tracking error", 53), ("snow", "Static", 36)), """
        let cursor = fract(t * 0.39);
        let y = fract(uv.y - cursor);
        let dist = min(y, 1.0 - y);
        let band = exp(-dist * 24.0);
        let phase = floor(t * 17.0);
        let row = hash(vec2f(floor(uv.y * frame.size.y), phase), 8.0);
        let jitter = band * (0.36 * sin(dist * 47.0) + 0.15 * (row - 0.5));
        let q = vec2f(uv.x + jitter * tracking, y);
        let signal = sample(reflect_uv(q)).rgb;
        let noise = hash(floor(uv * frame.size * 0.5), phase);
        let paint = mix(signal, vec3f(noise), band * snow);
    """),

    # Environmental distortions, reflections and atmospheric layers.
    look("heat-haze", "Heat Haze", "Distort",
         "Rising air ripples the lower part of a shot. Move the horizon to protect the area above it.",
         96, (SPEED, ("horizon", "Horizon", 32), ("heat", "Refraction", 65)), """
        let near = smoothstep(horizon * 0.83, horizon * 0.83 + 0.35, uv.y);
        let q = p * vec2f(24.0, 53.0) + vec2f(t * 0.48, t * 4.16);
        let plume = vec2f(field(q), field(q * 0.46 + 5.37)) - 0.5;
        let paint = sample(reflect_uv(uv + plume * vec2f(0.024, 0.052) * near * heat / span)).rgb;
    """),
    look("molten-glass", "Molten Glass", "Distort",
         "Slow currents of rippled glass bend the picture and catch a moving highlight.",
         89, (SPEED, ("scale", "Ripple size", 68), ("depth", "Glass depth", 57)), """
        let q = p / (0.023 + scale * 0.086);
        let w = vec2f(sin(q.x + 2.0 * t + sin(q.y)), cos(q.y - 1.42 * t + cos(q.x)));
        let slope = 0.62 * w + 0.38 * sin(q.yx * 1.78 + w + t);
        let glass = sample(reflect_uv(uv + slope * (0.104 * depth) / span)).rgb;
        let shine = smoothstep(0.78, 1.0, dot(slope, vec2f(0.68, -0.58)));
        let paint = screen(glass, shine * vec3f(0.31, 0.46, 0.52) * depth);
    """),
    look("waterline", "Waterline Reflection", "Nature",
         "Reflect the shot in a rippling pool. Choose the level of the water and the wave height.",
         100, (SPEED, ("level", "Waterline", 55), ("waves", "Wave height", 54)), """
        let surface = 0.28 + level * 0.61;
        let y = uv.y - surface;
        let depth = clamp(y / (1.0 - surface), 0.0, 1.0);
        let rows = 43.0 * log(1.0 + depth * 5.0);
        let wave = sin(rows - 4.0 * t + sin(uv.x * 11.0 + t)) + 0.52 * cos(rows * 1.83 + 3.2 * t);
        let d = wave * depth * waves;
        let q = vec2f(uv.x + 0.018 * d, surface - y + 0.076 * d);
        let pool = sample(reflect_uv(q)).rgb * vec3f(0.65, 0.79, 0.92);
        let glint = smoothstep(0.78, 1.4, wave) * waves * 0.29;
        let paint = mix(base.rgb, pool + vec3f(glint), smoothstep(-px, px, y));
    """),
    look("snow-drift", "Snow Drift", "Nature",
         "Three depths of snow fall across the frame, from fine distant flakes to soft foreground discs.",
         96, (SPEED, ("wind", "Wind", 35), ("density", "Snowfall", 67)), """
        var paint = base.rgb * vec3f(0.95, 0.98, 1.0);
        for (var j = 0; j < 3; j++) {
            let z = f32(j);
            let cells = 18.0 - 6.0 * z;
            let q = p * cells - t * vec2f((wind - 0.5) * 3.6, 1.51 + 0.48 * z);
            let cell = floor(q);
            let seed = hash(cell, z + 7.0);
            let size = 0.018 + 0.058 * seed + z * 0.015;
            let center = vec2f(0.5 + sin(1.7 * t + seed * 20.0) * 0.24,
                               0.22 + hash(cell, z + 3.0) * 0.56);
            let softness = max(px * cells, size * (0.16 + 0.21 * z));
            let disc = silhouette(length(fract(q) - center) - size, softness);
            let fade = smoothstep(0.0, 0.25, density - hash(cell, z + 12.0) * 0.76);
            paint = mix(paint, vec3f(0.94, 0.98, 1.0), disc * fade * (0.47 + 0.42 * seed));
        }
    """),
    look("light-painting", "Light Painting", "Light",
         "Three fine trails trace a moving ribbon across the frame. Set the color and sweep height.",
         81, (SPEED, ("hue", "Color", 55), ("height", "Path height", 79)), """
        var paint = base.rgb;
        for (var i = 0; i < 3; i++) {
            let j = f32(i);
            let u = uv.x * 6.7 + 2.1 * t + 0.22 * j;
            let y = height + 0.11 * sin(u) + 0.053 * sin(2.3 * u - 2.7 * t + j * 0.12);
            let d = abs(uv.y - y) * span.y / max(px, 0.0022);
            let color = 0.51 + 0.47 * cos(vec3f(0.0, -2.094395, 2.094395) + hue * 6.283185 + 0.52 * j);
            let pulse = 0.66 + 0.32 * cos(u - 5.33 * t);
            let light = color * (exp(-0.15 * d) * 0.58 + exp(-d)) + vec3f(0.73 * exp(-d * d));
            paint = screen(paint, light * pulse);
        }
    """),

    # Graphic treatments use the shot's own color and structure.
    look("selective-color", "Selective Color", "Color",
         "Keep one family of colors and turn the rest of the shot monochrome. Widen the range for nearby hues.",
         100, (("hue", "Hue", 57), ("width", "Hue range", 30)), """
        let keep = hue_mask(base.rgb, hue * 360.0, 8.0 + width * 145.0);
        let paint = mix(vec3f(luma(base.rgb)), base.rgb, keep);
    """),
    look("solar-print", "Solar Print", "Film",
         "Reverse the brightest tones of a monochrome print. Move the reversal point and choose the ink tone.",
         95, (("threshold", "Reversal point", 57), ("tone", "Warmth", 35)), """
        let y = clamp(luma(base.rgb), 0.0, 1.0);
        let peak = 0.15 + threshold * 0.7;
        let ink = min(y / peak, (1.0 - y) / (1.0 - peak));
        let paper = mix(vec3f(0.49, 0.8, 1.0), vec3f(1.0, 0.72, 0.36), tone);
        let paint = mix(paper * ink, vec3f(1.0), smoothstep(0.84, 1.0, ink));
    """),
    look("cel-ink", "Cel Ink", "Comic",
         "Reduce colors to flat steps and draw dense ink around contours.",
         94, (("tones", "Color steps", 37), ("pen", "Ink density", 72)), """
        let levels = 3.0 + round(tones * 11.0);
        let poster = floor(max(base.rgb, vec3f(0.0)) * levels + 0.5) / levels;
        let edge = smoothstep(0.04, 0.34, edge_at(uv)) * pen;
        let paint = mix(saturation(poster, 1.23), vec3f(0.064, 0.048, 0.082), edge);
    """),
    look("line-printer", "Line Screen", "Texture",
         "Diagonal print lines grow wider in shadows. Adjust the angle and spacing of the screen.",
         96, (ANGLE, ("pitch", "Spacing", 43)), """
        let y = clamp(luma(base.rgb), 0.0, 1.0);
        let spacing = max(3.0 * px, 0.006 + pitch * 0.036);
        let u = turn(p, angle * 3.14159).y / spacing;
        let w = 0.48 * px / spacing;
        let paper = smoothstep(-w, w, abs(fract(u) - 0.5) - 0.5 * (1.0 - y));
        let paint = mix(vec3f(0.035, 0.11, 0.18), vec3f(0.99, 0.94, 0.82), paper);
    """),
    look("prism-steps", "Prism Steps", "Lens",
         "A stack of slanted glass plates repeats the center of the shot in stepped, colored reflections.",
         91, (ANGLE, ("width", "Plate width", 42), ("offset", "Reflection offset", 57)), """
        let angle_rad = (angle - 0.5) * 3.14159;
        let unit = 0.042 + 0.22 * width;
        let u = turn(p, angle_rad).x / unit;
        let plate = round(u);
        let inner = u - plate;
        let shift = turn(vec2f(plate * unit * offset, 0.0), -angle_rad) / span;
        let color = sample(reflect_uv(uv - shift)).rgb;
        let rim = 1.0 - smoothstep(0.0, 0.048 + px / unit, 0.5 - abs(inner));
        let tint = select(vec3f(0.24, 0.85, 1.0), vec3f(1.0, 0.38, 0.27), inner > 0.0);
        let paint = screen(color, tint * (0.53 * rim + 0.26 * abs(inner)));
    """),
)


DEPTH = Knob("depth", "Perspective", 0, 60, 100)
BLUR = Knob("blur", "Motion blur", 0, 55, 100)
GLOW = Knob("glow", "Glow", 0, 55, 100)
SOFT = Knob("softness", "Edge softness", 0, 22, 100)
BEND = Knob("bend", "Refraction", 0, 57, 100)


CUTS = (
    # Camera moves. The shared shader wrapper handles both exact endpoints.
    Cut("vertical-whip", "Vertical Whip", "Camera",
        "Pan up through a banked turn and settle on the next shot. Adjust the tilt and streak length.",
        (Knob("tilt", "Tilt", -32, 13, 32, "Â°"), BLUR), """
        let q = 0.5 + rotate_xy(xy, radians(params.tilt) * bell) / axis;
        let width = params.blur * 0.0025 * bell;
        var sum = vec4f(0.0);
        for (var j = -5; j <= 5; j++) {
            let at = q + vec2f(0.0, t + f32(j) * 0.2 * width);
            if (at.y < 1.0) {
                sum += from_at(fold_uv(at));
            } else {
                sum += to_at(fold_uv(at - vec2f(0.0, 1.0)));
            }
        }
        return sum / 11.0;
    """),
    Cut("match-zoom", "Match Zoom", "Zoom",
        "Zoom into a detail in the first shot and pull away from a different point in the second.",
        (Knob("start_x", "Start X", 0, 37, 100), Knob("start_y", "Start Y", 0, 45, 100),
         Knob("end_x", "End X", 0, 62, 100), Knob("end_y", "End Y", 0, 43, 100),
         Knob("zoom", "Zoom", 5, 42, 100)), """
        let a = vec2f(params.start_x, params.start_y) * 0.01;
        let b = vec2f(params.end_x, params.end_y) * 0.01;
        let magnify = exp2(-params.zoom * 0.039 * bell * bell);
        let outgoing = from_at(mix(a, uv, magnify));
        let incoming = to_at(mix(b, uv, magnify));
        return mix(outgoing, incoming, smoothstep(0.41, 0.59, t));
    """, 0.42),
    Cut("zoom-rings", "Zoom Rings", "Zoom",
        "Concentric lenses carry the new picture outward. Each ring magnifies a different part of the shot.",
        (Knob("rings", "Rings", 2, 6, 16, ""), Knob("zoom", "Magnification", 0, 58, 100)), """
        let r = 2.0 * length(xy);
        let u = r * params.rings;
        let band = floor(u);
        let front = (params.rings + 1.0) * t - band;
        let w = smoothstep(0.0, 1.0, front);
        let k = params.zoom * 0.0067 * bell;
        let a = from_at(0.5 + (uv - 0.5) * (1.0 - k * fract(u)));
        let b = to_at(0.5 + (uv - 0.5) * (1.0 - k * (1.0 - fract(u))));
        let edge = 1.0 - smoothstep(0.0, 0.08, fract(u));
        return shade(mix(a, b, w), 1.0 - 0.34 * bell * edge);
    """, 0.44),
    Cut("barrel-roll", "Barrel Roll", "Camera",
        "The camera rolls through a wide-angle lens. Choose how far it turns and how much motion it leaves behind.",
        (Knob("roll", "Rotation", -180, 72, 180, "Â°"), BLUR), """
        let m = smoothstep(0.42, 0.58, t);
        let angle = radians(params.roll);
        let warp = 1.0 + bell * (0.8 - 4.2 * dot(xy, xy));
        let q = xy / warp;
        var sum = vec4f(0.0);
        for (var i = -3; i <= 3; i++) {
            let phase = t + f32(i) * params.blur * 0.00055 * bell;
            let a = fold_uv(0.5 + rotate_xy(q, angle * phase) / axis);
            let b = fold_uv(0.5 + rotate_xy(q, angle * (phase - 1.0)) / axis);
            sum += mix(from_at(a), to_at(b), m);
        }
        return sum / 7.0;
    """, 0.41),
    Cut("aperture-blades", "Aperture Blades", "Camera",
        "A mechanical lens closes, changes shots in the dark and reopens. Choose the blades and steel finish.",
        (Knob("blades", "Blades", 4, 7, 12, ""), Knob("sheen", "Steel sheen", 0, 67, 100)), """
        let half_angle = 3.14159265 / params.blades;
        let sector = 2.0 * half_angle;
        let angle = atan2(xy.y, xy.x + 0.000001) + t * 1.6;
        let phase = fract(angle / sector + 0.5);
        let dist = length(xy) * cos((phase - 0.5) * sector);
        let radius = 0.54 * abs(2.0 * t - 1.0) - 0.022;
        let lip = min(px, 0.012);
        let metal = params.sheen * 0.0018 * (0.24 + 0.76 * phase) * (1.0 - dist);
        let c = select(from_at(uv), to_at(uv), t >= 0.5);
        let steel = vec4f(vec3f(0.62, 0.79, 1.0) * metal, c.a);
        return mix(c, steel, smoothstep(radius - lip, radius + lip, dist));
    """, 0.32),

    # Perspective and masks. Size and feather stay bounded on small preview rasters.
    Cut("postcard-flip", "Postcard Flip", "3D",
        "One picture turns over in midair to show the other side. Set the perspective and shadow.",
        (DEPTH, Knob("shadow", "Background shade", 0, 76, 100)), """
        let a = t * 3.14159265;
        let face = cos(a);
        let k = sign(face) * sin(a) * params.depth * 0.006;
        let dy = uv.y - 0.5;
        let h = abs(face) * (1.0 - 0.16 * bell) - k * dy;
        let y = dy / max(h, 0.0001);
        let x = (uv.x - 0.5) * (1.0 + y * k) / (1.0 - 0.16 * bell);
        let ground = shade(mix(from_at(uv), to_at(uv), t), 1.0 - params.shadow * 0.01 * bell);
        if (max(abs(x), abs(y)) > 0.5 || h <= 0.0001) { return ground; }
        let at = vec2f(x, y) + 0.5;
        let side = select(to_at(at), from_at(at), face >= 0.0);
        return shade(side, 0.4 + 0.6 * abs(face));
    """, 0.36),
    Cut("carousel", "Carousel", "3D",
        "Two angled panels slide past one another over a dim copy of the shot.",
        (DEPTH, Knob("gap", "Panel spacing", 0, 33, 100)), """
        let gap = 0.2 * bell * params.gap * 0.01;
        let seam = 1.0 - t;
        let old = uv.x < seam;
        let edge = abs(uv.x - seam) - 0.5 * gap;
        let w = select(t, 1.0 - t, old);
        let k = params.depth * 0.006 * (1.0 - w);
        let d = edge / max(0.0001, w - 0.5 * gap);
        let u = d / max(0.0001, 1.0 - k * (1.0 - d));
        let y = (uv.y - 0.5) * (1.0 + k * u);
        if (u < 0.0 || u > 1.0 || abs(y) > 0.5) {
            return shade(mix(from_at(uv), to_at(uv), t), 0.17);
        }
        let at = vec2f(select(u, 1.0 - u, old), y + 0.5);
        return shade(select(to_at(at), from_at(at), old), 1.0 - k * u);
    """),
    Cut("quadrant-slide", "Four Way Split", "Split",
        "Four panels slide away in different directions. Move the meeting point to uncover the subject first.",
        (Knob("center_x", "Split X", 10, 48, 90), Knob("center_y", "Split Y", 10, 42, 90)), """
        let pivot = vec2f(params.center_x, params.center_y) * 0.01;
        let left = uv.x < pivot.x;
        let top = uv.y < pivot.y;
        let dx = select(1.0 - pivot.x, -pivot.x, left);
        let dy = select(1.0 - pivot.y, -pivot.y, top);
        let shift = select(vec2f(dx, 0.0), vec2f(0.0, dy), left == top);
        let at = uv - shift * t;
        if ((at.x < pivot.x) == left && (at.y < pivot.y) == top) { return from_at(at); }
        let next = to_at(mix(uv, pivot, 0.28 * (1.0 - t)));
        return shade(next, 0.61 + t * 0.39);
    """),
    Cut("letterbox", "Letterbox Reveal", "Mask",
        "A narrow strip opens across the shot, then expands to full height. Move the strip and tilt its edges.",
        (Knob("height", "Opening height", 10, 50, 90), Knob("tilt", "Slope", -65, 14, 65), SOFT), """
        let pivot = params.height * 0.01;
        let slope = params.tilt * 0.01 * bell;
        let line = pivot + (uv.x - 0.5) * slope;
        let width = 0.01 + params.softness * 0.0009;
        let h = mix(-width, width + select(pivot, 1.0 - pivot, uv.y >= line), t);
        let r = abs(uv.y - line);
        let reveal = 1.0 - smoothstep(-width, width, r - h);
        return mix(from_at(uv), to_at(uv), reveal);
    """, 0.4),
    Cut("keyhole", "Keyhole", "Mask",
        "Pass through a round keyhole with a tapered stem. Adjust the stem width and soften the edge.",
        (Knob("stem", "Stem width", 0, 16, 100), SOFT), """
        let scale = t * t * 2.3;
        let q = xy + vec2f(0.0, scale * (0.19 - 0.085 * smoothstep(0.38, 0.98, t)));
        let head = length(q) - scale * 0.37;
        let w = scale * (0.05 + params.stem * 0.0025) + max(q.y, 0.0) * 0.13;
        let slot = max(abs(q.x) - w, max(-q.y, q.y - scale * 0.88));
        let edge = min(px, 0.008) + params.softness * 0.00053;
        let d = min(head, slot);
        let visible = (1.0 - smoothstep(-edge, edge, d)) * smoothstep(0.0, 0.12, t);
        let shadow = 0.65 * bell * falloff(d / (0.005 + 0.72 * edge));
        return shade(mix(from_at(uv), to_at(uv), visible), 1.0 - shadow);
    """, 0.38),

    # Moving fronts. Each mask is bounded before the first and after the last shot.
    Cut("bubble-pop", "Bubble Pop", "Mask",
        "Small circular windows of the next picture swell at different times and join together.",
        (Knob("cells", "Bubble count", 2, 5, 14, ""), SOFT), """
        let grid = xy * params.cells / min(axis.x, axis.y);
        let origin = floor(grid);
        var distance_to_edge = 4.0;
        for (var i = -1; i <= 1; i++) {
            for (var j = -1; j <= 1; j++) {
                let cell = origin + vec2f(f32(i), f32(j));
                let center = cell + 0.23 + vec2f(hash(cell, 8.0), hash(cell, 10.0)) * 0.54;
                let lag = hash(cell, 32.0) * 0.44;
                let radius = mix(-0.15, 1.27, smoothstep(lag, lag + 0.56, t));
                distance_to_edge = min(distance_to_edge, length(grid - center) - radius);
            }
        }
        let edge = min(px * params.cells, 0.015) + params.softness * 0.0013;
        let m = 1.0 - smoothstep(-edge, edge, distance_to_edge);
        return mix(from_at(uv), to_at(uv), m);
    """, 0.46),
    Cut("liquid-pour", "Liquid Pour", "Distort",
        "Glass drips run down from the top, bending both shots and gathering light along the wet edge.",
        (Knob("drips", "Drips", 2, 7, 21, ""), BEND, GLOW), """
        let x = uv.x * params.drips;
        let r = mix(hash(vec2f(floor(x), 0.0), 4.0), hash(vec2f(floor(x) + 1.0, 0.0), 4.0),
                    smoothstep(0.0, 1.0, fract(x)));
        let drop = mix(0.24, 0.53, r) * exp(-37.0 * pow(abs(fract(x) - 0.5), 2.0));
        let delta = uv.y - mix(-0.06, 1.06, t) - bell * (drop - 0.16);
        let d = vec2f(0.0, falloff(delta * 12.0)) * params.bend * 0.0011 * bell;
        let c = mix(to_at(fold_uv(uv + d)), from_at(fold_uv(uv - d)), smoothstep(-0.018, 0.018, delta));
        return light_on(c, vec3f(0.56, 0.82, 1.0) * falloff(delta * 86.0) * params.glow * 0.008 * bell);
    """),
    Cut("ember-edge", "Ember Edge", "Film",
        "An irregular line of char burns across the first shot and leaves a warm trail of embers.",
        (Knob("ragged", "Roughness", 0, 63, 100), GLOW), """
        let grain = hash(floor(xy * 240.0), 4.0);
        let y = uv.y * 6.283185;
        let edge = 0.53 * sin(y * 2.0) + 0.29 * sin(y * 7.0 + 1.5) + 0.16 * cos(y * 22.0);
        let d = uv.x - mix(-0.08, 1.08, t) + params.ragged * 0.002 * bell * (edge + 0.38 * grain);
        let old = 0.16 + 0.84 * smoothstep(0.0, 0.055, d);
        let c = mix(to_at(uv), shade(from_at(uv), old), smoothstep(-0.01, 0.006, d));
        let spark = falloff(d * 85.0) * (0.5 + 1.9 * grain);
        let coal = vec3f(1.0, 0.23, 0.014) * (spark + 0.24 * falloff(d * 20.0));
        return light_on(c, coal * params.glow * 0.016 * bell);
    """),
    Cut("prism-slices", "Prism Slices", "Glitch",
        "Upright glass strips slide out of register, separating the red and blue edges of the incoming shot.",
        (Knob("slices", "Slices", 3, 9, 32, ""), Knob("prism", "Color spread", 0, 48, 100)), """
        let id = floor(uv.x * params.slices);
        let seed = hash(vec2f(id, 4.0), 6.0);
        let lag = seed * 0.4;
        let phase = smoothstep(lag, lag + 0.6, t);
        let side = select(-1.0, 1.0, fract(id * 0.5) > 0.1);
        let roll = side * phase;
        let q = vec2f(uv.x, uv.y + roll);
        let gap = params.prism * 0.0016 * bell;
        let a = from_at(fold_uv(q));
        let b = to_at(fold_uv(q - vec2f(0.0, side)));
        let d = (q.y - 0.5) * side - 0.5;
        let middle = smoothstep(-0.01, 0.01, d);
        let color = mix(a.rgb, b.rgb, smoothstep(vec3f(-0.01), vec3f(0.01), d + vec3f(gap, 0.0, -gap)));
        let blend = mix(phase, middle, bell);
        return vec4f(mix(mix(a.rgb, b.rgb, phase), color, bell), mix(a.a, b.a, blend));
    """),
    Cut("color-first", "Color First", "Color",
        "Bring in a chosen color from the next shot first. Bring the remaining colors in by brightness.",
        (Knob("hue", "First hue", 0, 198, 360, "Â°"), Knob("priority", "Color priority", 0, 65, 100), SOFT), """
        let next = to_at(uv);
        let key = cos(radians(params.hue) + vec3f(0.0, -2.094395, 2.094395));
        let chroma = clamp(dot(key, next.rgb), -1.0, 1.0);
        let brightness = 2.0 * clamp(luma(next.rgb), 0.0, 1.0) - 1.0;
        let score = mix(brightness, chroma, params.priority * 0.01);
        let edge = 0.018 + params.softness * 0.002;
        let m = smoothstep(-edge, edge, 1.5 * (t - 0.5) + 0.47 * score);
        return mix(from_at(uv), next, m);
    """),

    # Graphic, paper, signal and light transitions.
    Cut("pinwheel", "Pinwheel", "Geometric",
        "Spiral blades of the next shot spin into view, with a narrow shadow along each trailing edge.",
        (Knob("blades", "Blades", 2, 5, 12, ""), Knob("twist", "Twist", -100, 54, 100)), """
        let polar = atan2(xy.y, xy.x + 0.000001) / 6.2831853;
        let phase = fract(params.blades * (polar + t * 0.12) + length(xy) * params.twist * 0.034);
        let front = mix(-0.03, 1.03, t);
        let aa = clamp(px * params.blades / max(0.001, length(xy) * 6.28), 0.001, 0.022);
        let m = 1.0 - smoothstep(front - aa, front + aa, phase);
        let shadow = 1.0 - 0.46 * bell * falloff((phase - front) * 14.0);
        return shade(mix(from_at(uv), to_at(uv), m), shadow);
    """),
    Cut("paper-scroll", "Paper Scroll", "3D",
        "Roll the old shot upward into a shaded paper tube. Vary its diameter and the shade underneath.",
        (Knob("radius", "Roll radius", 3, 11, 25), Knob("shadow", "Shadow", 0, 69, 100)), """
        let radius = params.radius * 0.01;
        let y = mix(1.0 + radius, -radius, t);
        let dy = (uv.y - y) / radius;
        if (dy < -1.0) { return from_at(uv); }
        if (dy > 1.0) {
            return shade(to_at(uv), 1.0 - bell * params.shadow * 0.009 * exp((1.0 - dy) * 3.0));
        }
        let u = asin(clamp(dy, -1.0, 1.0)) + 1.5707963;
        let q = vec2f(uv.x, y - radius + radius * u);
        let tube = from_at(fold_uv(q));
        let rim = max(0.0, sin(u));
        let paper = vec3f(0.94, 0.88, 0.74) * 0.41 * smoothstep(0.0, 1.6, u);
        return light_on(shade(tube, 0.37 + 0.48 * rim), paper * rim);
    """),
    Cut("tape-tune", "Tape Tune", "Retro",
        "A rolling television picture skips across a horizontal seam and steadies on the next signal.",
        (Knob("rolls", "Rolls", 1, 2, 5, ""), Knob("noise", "Static", 0, 52, 100)), """
        let y = fract(uv.y + params.rolls * t);
        let phase = floor(progress * 19.0);
        let row = floor(uv.y * frame.size.y);
        let line = hash(vec2f(row, phase), 5.0) - 0.5;
        let seam = min(y, 1.0 - y);
        let d = exp(-seam * 22.0) * bell;
        let q = fold_uv(vec2f(uv.x + d * (0.21 + 0.38 * line), y));
        let picture = mix(from_at(q), to_at(q), smoothstep(0.0, 1.0, t + 0.75 * bell * (0.5 - y)));
        let snow = hash(floor(uv * frame.size), phase);
        let weight = (d * 0.79 + 0.16 * bell) * params.noise * 0.01;
        return vec4f(mix(picture.rgb, vec3f(snow), weight), picture.a);
    """, 0.4),
    Cut("cross-flare", "Cross Flare", "Light",
        "A star of light flies along a horizontal streak. Aim it at a face, a window or the horizon.",
        (Knob("height", "Light height", 0, 41, 100), Knob("reach", "Ray length", 0, 58, 100), GLOW), """
        let pos = vec2f(mix(-0.2, 1.2, t), params.height * 0.01);
        let d = abs((uv - pos) * axis);
        let size = 0.026 + 0.39 * params.reach * 0.01;
        let horizontal = exp(-d.y * 184.0 - d.x / size);
        let vertical = exp(-d.x * 210.0 - d.y * 3.0 / size);
        let core = exp(-length(d) * 18.0);
        let spike = vec3f(0.35, 0.71, 1.0) * (1.2 * horizontal + 0.58 * vertical);
        let flare = vec3f(1.0, 0.73, 0.52) * core * 2.0 + spike;
        let c = mix(from_at(uv), to_at(uv), smoothstep(-0.23, 0.23, pos.x - uv.x + (t - 0.5) * 0.1));
        return light_on(c, flare * params.glow * 0.014 * bell);
    """),
    Cut("twin-vortex", "Twin Vortex", "Distort",
        "Two counter-rotating eddies meet at the center. Move them apart or reverse their rotation.",
        (Knob("gap", "Spacing", 8, 37, 81), Knob("twist", "Rotation", -180, 124, 180, "Â°")), """
        let offset = vec2f(params.gap * 0.005 * axis.x, 0.0);
        let a = xy + offset;
        let b = xy - offset;
        let spin = bell * radians(params.twist);
        let da = rotate_xy(a, spin * exp(-dot(a, a) * 34.0)) - a;
        let db = rotate_xy(b, -spin * exp(-dot(b, b) * 34.0)) - b;
        let q = fold_uv(uv + (da + db) / axis);
        let m = smoothstep(0.24, 0.76, t + (q.y - 0.5) * 0.44 * bell);
        return mix(from_at(q), to_at(q), m);
    """),
)


# Center samples from CoreCut's half-float GPU probes, as in effects.py and
# transitions.py. The bypass and both cut endpoints are independent of these.
REFERENCE = {
    "anamorphic-bloom": [0.37475586, 0.25, 0.125, 0.75],
    "cel-ink": [0.4819336, 0.25561523, 0.10620117, 0.75],
    "dolly-warp": [0.37475586, 0.25, 0.125, 0.75],
    "double-portrait": [0.40771484, 0.265625, 0.1262207, 0.75],
    "heat-haze": [0.37475586, 0.25, 0.125, 0.75],
    "light-painting": [0.5786133, 0.49291992, 0.61083984, 0.75],
    "line-printer": [0.55322266, 0.50927734, 0.38671875, 0.75],
    "molten-glass": [0.37475586, 0.25, 0.125, 0.75],
    "portrait-iris": [0.375, 0.25, 0.125, 0.75],
    "prism-steps": [0.43798828, 0.5292969, 0.4868164, 0.75],
    "rgb-orbit": [0.37475586, 0.25, 0.125, 0.75],
    "scan-roll": [0.37475586, 0.25, 0.125, 0.75],
    "selective-color": [0.2626953, 0.2626953, 0.2626953, 0.75],
    "snow-drift": [0.55078125, 0.5107422, 0.42089844, 0.75],
    "solar-print": [0.76171875, 0.80126953, 0.7885742, 0.75],
    "split-leak": [0.6977539, 0.32836914, 0.1586914, 0.75],
    "tracking-jump": [0.37475586, 0.24987793, 0.124938965, 0.75],
    "velvet-focus": [0.41674805, 0.28686523, 0.1505127, 0.75],
    "waterline": [0.31469727, 0.2253418, 0.12017822, 0.75],
    "zoom-echoes": [0.375, 0.25, 0.125, 0.75],
}

MAXIMUM = {
    "anamorphic-bloom": [0.0625, 0.37475586, 0.78125, 1.0],
    "cel-ink": [0.025344849, 0.36279297, 1.0166016, 1.0],
    "dolly-warp": [0.0625, 0.37475586, 0.78125, 1.0],
    "double-portrait": [0.055847168, 0.43847656, 0.9692383, 1.0],
    "heat-haze": [0.0625, 0.37475586, 0.78125, 1.0],
    "light-painting": [0.3046875, 0.5214844, 0.79589844, 1.0],
    "line-printer": [0.9428711, 0.83496094, 0.6040039, 1.0],
    "molten-glass": [0.0625, 0.37475586, 0.78125, 1.0],
    "portrait-iris": [0.0625, 0.37475586, 0.78125, 1.0],
    "prism-steps": [0.09136963, 0.51464844, 0.8496094, 1.0],
    "rgb-orbit": [0.0625, 0.37475586, 0.78125, 1.0],
    "scan-roll": [0.0625, 0.37475586, 0.78125, 1.0],
    "selective-color": [0.30200195, 0.30200195, 0.30200195, 1.0],
    "snow-drift": [0.49169922, 0.734375, 0.9296875, 1.0],
    "solar-print": [0.44628906, 0.20288086, 0.03842163, 1.0],
    "split-leak": [0.81640625, 0.5839844, 0.8569336, 1.0],
    "tracking-jump": [0.062469482, 0.37475586, 0.7807617, 1.0],
    "velvet-focus": [0.12030029, 0.43286133, 0.80029297, 1.0],
    "waterline": [0.0625, 0.37475586, 0.78125, 1.0],
    "zoom-echoes": [0.0625, 0.375, 0.78125, 1.0],
}

INTERIOR = {
    "aperture-blades": [[0.75, 0.25, 0.125], [0.031051636, 0.03955078, 0.050079346], [0.0625, 0.375, 0.625]],
    "barrel-roll": [[0.75, 0.25, 0.125], [0.40600586, 0.3125, 0.375], [0.0625, 0.375, 0.625]],
    "bubble-pop": [[0.75, 0.25, 0.125], [0.0625, 0.375, 0.625], [0.0625, 0.375, 0.625]],
    "carousel": [[0.75, 0.25, 0.125], [0.06161499, 0.3696289, 0.61621094], [0.05886841, 0.35327148, 0.5888672]],
    "color-first": [[0.75, 0.25, 0.125], [0.0625, 0.375, 0.625], [0.0758667, 0.3725586, 0.6152344]],
    "cross-flare": [[0.75, 0.25, 0.125], [0.7319336, 0.4255371, 0.3737793], [0.06488037, 0.37670898, 0.62597656]],
    "ember-edge": [[0.75, 0.25, 0.125], [0.75, 0.25, 0.125], [0.06402588, 0.37524414, 0.625]],
    "keyhole": [[0.7495117, 0.24987793, 0.124938965], [0.062469482, 0.37475586, 0.6245117], [0.0625, 0.375, 0.625]],
    "letterbox": [[0.75, 0.25, 0.125], [0.0625, 0.375, 0.625], [0.0625, 0.375, 0.625]],
    "liquid-pour": [[0.75, 0.25, 0.125], [0.75, 0.25, 0.125], [0.0625, 0.375, 0.625]],
    "match-zoom": [[0.75, 0.25, 0.125], [0.40600586, 0.3125, 0.375], [0.0625, 0.375, 0.625]],
    "paper-scroll": [[0.75, 0.25, 0.125], [0.890625, 0.4880371, 0.34521484], [0.058746338, 0.35253906, 0.58740234]],
    "pinwheel": [[0.06173706, 0.37036133, 0.6171875], [0.0625, 0.375, 0.625], [0.5395508, 0.17980957, 0.089904785]],
    "postcard-flip": [[0.62597656, 0.20874023, 0.10437012], [0.097473145, 0.07495117, 0.08996582], [0.05218506, 0.31298828, 0.52197266]],
    "prism-slices": [[0.7060547, 0.2578125, 0.15661621], [0.0625, 0.375, 0.625], [0.06347656, 0.37475586, 0.62402344]],
    "quadrant-slide": [[0.75, 0.25, 0.125], [0.05029297, 0.3017578, 0.5029297], [0.05657959, 0.3395996, 0.56591797]],
    "tape-tune": [[0.73876953, 0.25195313, 0.1328125], [0.48706055, 0.3491211, 0.38232422], [0.124694824, 0.3503418, 0.54785156]],
    "twin-vortex": [[0.75, 0.25, 0.125], [0.18725586, 0.35229492, 0.5341797], [0.0625, 0.375, 0.625]],
    "vertical-whip": [[0.75, 0.25, 0.125], [0.25, 0.3408203, 0.4885254], [0.0625, 0.375, 0.625]],
    "zoom-rings": [[0.18981934, 0.35180664, 0.53222656], [0.0625, 0.375, 0.625], [0.0625, 0.375, 0.625]],
}
