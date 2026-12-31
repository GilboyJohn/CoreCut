// SPDX-License-Identifier: AGPL-3.0-or-later
struct Params {
    hlg: f32,
    hue_center: f32,
    hue_shift: f32,
    saturation: f32,
    lightness: f32,
    red: f32,
    green: f32,
    blue: f32,
}

// The upload has already mapped 1000-nit HLG to SDR by the brightest
// Rec. 2020 channel. Recover that channel in linear light, before display
// clipping. A Rec. 709 peak would flatten warm highlights above 1.0.
fn source_peak(rgb: vec3<f32>) -> f32 {
    let wide = vec3<f32>(
        dot(rgb, vec3<f32>(0.627404, 0.329283, 0.043313)),
        dot(rgb, vec3<f32>(0.069097, 0.919540, 0.011363)),
        dot(rgb, vec3<f32>(0.016391, 0.088013, 0.895596)),
    );
    return pow(clamp(max(wide.r, max(wide.g, wide.b)), 0.0, 1.0), 1.0 / 2.4);
}

// Approximate the lower midtone level of a phone HLG clip in an SDR
// draft. Keep black and white fixed. Open up the tightly packed upper
// range of the existing tone map and preserve the ratios between channels.
fn match_hlg(level: vec3<f32>, peak: f32) -> vec3<f32> {
    let shadow = 1.0 - smoothstep(0.28, 0.75, peak);
    let shoulder = sqrt(max(0.0, 1.0 - pow(peak, 22.0)));
    let adjusted = level * (1.0 - 0.34 * shoulder + 0.17 * shadow);
    return saturation(adjusted, 1.0 + 0.10 * (1.0 - smoothstep(0.5, 0.95, luma(adjusted))));
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
    let src = sample(uv);
    var level = src.rgb;
    if (params.hlg > 0.0) {
        level = mix(level, match_hlg(level, source_peak(from_display(src.rgb))), params.hlg);
    }
    let highlights = vec3<f32>(params.red, params.green, params.blue);
    level += smoothstep(0.5, 1.0, luma(level)) * highlights;
    if (params.hue_shift != 0.0 || params.saturation != 0.0 || params.lightness != 0.0) {
        let s = params.saturation * 0.01;
        let sat = 1.0 + select(s, 0.32 * s, s > 0.0);
        level = hsl_band(level, params.hue_center, 30.0, -0.30 * params.hue_shift,
                         sat, 1.0 + 0.005 * params.lightness);
    }
    return vec4<f32>(level, src.a);
}
