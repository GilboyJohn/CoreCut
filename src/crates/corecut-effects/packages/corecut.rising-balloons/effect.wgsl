// SPDX-License-Identifier: AGPL-3.0-or-later

// Work in units of a balloon diameter. Evaluating the nearest column of
// each row keeps the cost independent of the shape and size of the shot.
fn transition(uv: vec2<f32>, progress: f32) -> vec4<f32> {
    let p = clamp(progress, 0.0, 1.0);
    let aspect = frame.size.x / frame.size.y;
    let columns = max(3.0, round(4.0 * aspect));
    let grid = vec2<f32>(columns, columns / aspect);
    let aa = min(0.06, max(0.001, 1.2 * columns / frame.size.x));
    let rise = p * (grid.y + 4.2);
    let front = grid.y + 1.35 - rise;
    let wipe = smoothstep(-0.48, 0.48, uv.y * grid.y - front);
    var result = mix(from_at(uv), to_at(uv), wipe);
    for (var r = 0; r < 3; r++) {
        let row = f32(r);
        let x = uv.x * grid.x + row * 0.5 + 0.065 * sin(6.28 * p + row);
        let cell = floor(x);
        let seed = fract((cell + 7.0 * row) * 0.618034);
        let y = uv.y * grid.y - front - (row - 1.0) * 0.68 + (seed - 0.5) * 0.12;
        let v = vec2<f32>((fract(x) - 0.5) / 0.485, y / 0.6);
        let d = length(v) + 0.11 * v.y;
        let body = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
        let knot = 1.0 - smoothstep(0.08 - aa, 0.08 + aa,
            max(abs(v.x) - 0.55 * (v.y - 0.97), abs(v.y - 0.97)));
        let hue = vec3<f32>(seed) + vec3<f32>(0.0, 0.67, 0.33);
        let pigment = 0.07 + 0.9 * pow(0.5 + 0.5 * cos(6.283185 * hue), vec3<f32>(2.0));
        let highlight = 1.0 - smoothstep(0.03, 0.26, length(v + vec2<f32>(0.29, 0.48)));
        let color = pigment * (1.0 - 0.36 * clamp(d, 0.0, 1.0)) + 0.43 * highlight;
        result = mix(result, vec4<f32>(color, 1.0), max(body, knot));
    }
    return result;
}
