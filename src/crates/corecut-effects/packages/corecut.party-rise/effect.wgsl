// SPDX-License-Identifier: AGPL-3.0-or-later

// Balloons are painted back to front in a 640 x 360 design space.
// Each flight is (center x, crown y at halfway, radius, ascent per beat).
// Pigments are specified in display values and converted once per hit.
// The neck and folded tie share a small sideways drift with the body.
fn party_balloon(base: vec4<f32>, xy: vec2<f32>, beat: f32, flight: vec4<f32>, tint: vec3<f32>) -> vec4<f32> {
    let radius = flight.z;
    let crown = flight.y - flight.w * beat;
    let v = (xy.y - crown) / radius - 1.0;
    if (v < -1.08 || v > 1.55 || abs(xy.x - flight.x) > radius * 1.12) {
        return base;
    }

    let tilt = 0.032 * sin(flight.x * 0.13);
    let u = (xy.x - flight.x) / radius - v * tilt;
    let aa = min(0.11, 0.010 + 0.68 * 360.0 / (frame.size.y * radius));
    let lower = max(v, 0.0);
    let profile = 1.0 + lower * lower * (0.075 + 0.085 * lower);
    let pole = v - lower * lower * 0.183655;
    // Round shoulders and a tapered base, with a softly pinched neck.
    let edge = length(vec2<f32>(u * profile, pole));
    let tip = 1.32;
    let knot = vec2<f32>(u - 0.2 * (v - tip), v - tip);
    let neck = max(abs(knot.x) - 0.017, abs(knot.y + 0.016) - 0.073);
    let tie = length((knot - vec2<f32>(0.0, 0.074)) * vec2<f32>(1.08, 1.0)) - 0.054;
    let tieMask = 1.0 - smoothstep(-aa, aa, min(neck, tie));
    let body = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, edge);
    if (max(tieMask, body) <= 0.0) {
        return base;
    }

    // A broad softbox reflected on a curved surface. The corners curl
    // away at the rim, and the reflection falls off towards its bottom.
    let p = vec2<f32>(u + 0.566, v + 0.49);
    let pane = vec2<f32>(p.x * 0.884 + p.y * 0.467, p.y * 0.884 - p.x * 0.467);
    let h = abs(pane) - vec2<f32>(0.154, 0.196);
    let box = length(max(h, vec2<f32>(0.0))) + min(max(h.x, h.y), 0.0);
    let softness = 0.035 + 0.24 * smoothstep(-0.18, 0.29, p.y);
    let window = (1.0 - smoothstep(-softness, softness, box)) *
                 (0.51 - 0.36 * smoothstep(-0.14, 0.24, p.y));
    let glow = 0.24 * (1.0 - smoothstep(0.02, 0.75, length(p)));
    let skirt = smoothstep(0.35, 1.15, v) * 0.085;
    let sheen = 0.23 * smoothstep(0.90, 1.02, edge) * (0.72 - u * 0.28);
    let pigment = tint * (0.986 - 0.026 * u - 0.019 * v);
    let shade = mix(pigment, vec3<f32>(1.0), clamp(window + glow + skirt + sheen, 0.0, 0.94));
    let tieColor = tint * (0.66 + 0.22 * smoothstep(0.0, 0.10, knot.y));
    let coated = mix(shade, tieColor, tieMask * (1.0 - body));
    let coverage = max(tieMask, body * (1.0 - smoothstep(0.956, 1.03, edge) * 0.19));
    let alpha = coverage + base.a * (1.0 - coverage);
    let rgb = mix(base.rgb * base.a, from_display(coated), coverage) / max(0.00001, alpha);
    return vec4<f32>(rgb, alpha);
}

fn transition(uv: vec2<f32>, progress: f32) -> vec4<f32> {
    if (progress <= 0.0) { return from_at(uv); }
    if (progress >= 1.0) { return to_at(uv); }
    let aspect = frame.size.x / frame.size.y;
    // Crop the sides on narrower frames. Keep the balloons circular on
    // wider frames by scaling uniformly to cover the entire picture.
    let extent = min(360.0, 640.0 / aspect);
    let xy = (uv - vec2<f32>(0.5)) * vec2<f32>(aspect, 1.0) * extent + vec2<f32>(320.0, 180.0);
    let beat = round(progress * 60.0) - 30.0 + 2.0 * smoothstep(0.944, 0.979, progress);
    let reveal = smoothstep(-36.0, 36.0, xy.y - (430.0 - 21.0 * beat));
    var c = mix(from_at(uv), to_at(uv), reveal);

    let honey = vec3<f32>(0.896, 0.765, 0.227);
    let lime = vec3<f32>(0.330, 0.908, 0.191);
    let rose = vec3<f32>(0.918, 0.155, 0.815);
    let blue = vec3<f32>(0.156, 0.548, 0.924);
    let mint = vec3<f32>(0.341, 0.762, 0.510);
    let scarlet = vec3<f32>(0.922, 0.365, 0.199);
    let grape = vec3<f32>(0.652, 0.159, 0.888);
    let peach = vec3<f32>(0.802, 0.491, 0.324);

    // Small, distant clusters rise before the foreground.
    c = party_balloon(c, xy, beat, vec4<f32>(18, 161, 28, 8.9), honey);
    c = party_balloon(c, xy, beat, vec4<f32>(115, 159, 34, 8.9), scarlet);
    c = party_balloon(c, xy, beat, vec4<f32>(72, 140, 34, 7.6), honey);
    c = party_balloon(c, xy, beat, vec4<f32>(206, 122, 39, 9.1), lime);
    c = party_balloon(c, xy, beat, vec4<f32>(169, 158, 31, 7.8), grape);
    c = party_balloon(c, xy, beat, vec4<f32>(349, 121, 39, 9.1), blue);
    c = party_balloon(c, xy, beat, vec4<f32>(420, 138, 34, 8.8), rose);
    c = party_balloon(c, xy, beat, vec4<f32>(481, 106, 39, 9.1), peach);
    c = party_balloon(c, xy, beat, vec4<f32>(586, 121, 39, 9.1), honey);
    c = party_balloon(c, xy, beat, vec4<f32>(527, 138, 38, 9.1), mint);

    // The second group crosses at several speeds.
    c = party_balloon(c, xy, beat, vec4<f32>(508, 189, 54, 12.3), peach);
    c = party_balloon(c, xy, beat, vec4<f32>(605, 185, 54, 12.3), honey);
    c = party_balloon(c, xy, beat, vec4<f32>(351, 185, 47, 12.5), scarlet);
    c = party_balloon(c, xy, beat, vec4<f32>(440, 199, 55, 12.3), mint);
    c = party_balloon(c, xy, beat, vec4<f32>(284, 153, 44, 12.0), grape);
    c = party_balloon(c, xy, beat, vec4<f32>(174, 187, 54, 12.1), lime);
    c = party_balloon(c, xy, beat, vec4<f32>(255, 230, 47, 12.4), rose);
    c = party_balloon(c, xy, beat, vec4<f32>(63, 168, 80, 18.0), blue);

    // Three much closer balloons hide the cut.
    c = party_balloon(c, xy, beat, vec4<f32>(309, 298, 114, 20.0), rose);
    c = party_balloon(c, xy, beat, vec4<f32>(92, 304, 145, 22.5), honey);
    c = party_balloon(c, xy, beat, vec4<f32>(525, 280, 148, 22.7), lime);
    return c;
}
