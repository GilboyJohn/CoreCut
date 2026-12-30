// SPDX-License-Identifier: AGPL-3.0-or-later

//! Source colour controls are per segment. A shared file can occur in
//! several timelines with different treatments, including no grade at all.

use super::expand::{Clip, Material};
use super::*;

pub(super) const PACKAGE: &str = "corecut.source-grade";

pub(super) fn enabled(raw: &Value, field: &str) -> bool {
    raw.get(field).is_none_or(|v| v == true || v == 1)
}

/// The draft's HDR mode alone does not identify the source transfer.
/// It only tells the importer when to check the actual video stream.
pub(super) fn hdr_requested(segment: &Value, frame: &Frame) -> bool {
    let hdr = &segment["hdr_settings"];
    frame.color == ColorSpace::Sdr
        && enabled(segment, "visible")
        && hdr["mode"].as_f64() == Some(4.)
        && hdr["nits"].as_f64() == Some(1000.)
        && hdr
            .get("intensity")
            .is_none_or(|v| v.as_f64().is_some_and(|n| n > 0. && n <= 1.))
}

fn control(raw: &Value, key: &str, limit: f64) -> Option<f64> {
    match raw.get(key) {
        None => Some(0.),
        Some(v) => v.as_f64().filter(|n| n.abs() <= limit),
    }
}

fn hsl(raw: &Value, note: &mut impl FnMut(&str)) -> Option<(usize, [f64; 3])> {
    let [Some(hue), Some(saturation), Some(lightness)] =
        ["hue", "saturation", "lightness"].map(|key| control(raw, key, 100.))
    else {
        note("invalid HSL adjustment values were skipped");
        return None;
    };
    if [hue, saturation, lightness] == [0.; 3] {
        return None;
    }
    let Some(band @ 1..=8) = raw["hsl_color_type"].as_u64() else {
        note("unsupported HSL color bands were skipped");
        return None;
    };
    Some((band as usize - 1, [hue, saturation, lightness]))
}

fn highlights(raw: &Value, note: &mut impl FnMut(&str)) -> Option<[f64; 3]> {
    let intensity = match raw.get("intensity") {
        None => 1.,
        Some(v) => match v.as_f64() {
            Some(0.) => return None,
            Some(n) if (0.0..=1.0).contains(&n) => n,
            _ => {
                note("invalid color wheel intensity was skipped");
                return None;
            }
        },
    };
    let highlight = &raw["highlight"];
    // Visit only the fixed channel names. A compound can reference the
    // same material many times, including user-provided extra fields.
    if ["shadow", "midtone", "offset"].iter().any(|band| {
        ["red", "green", "blue", "luma", "saturation"]
            .iter()
            .any(|key| control(&raw[*band], key, 1.) != Some(0.))
    }) || ["luma", "saturation"]
        .iter()
        .any(|key| control(highlight, key, 1.) != Some(0.))
    {
        note("only RGB highlight offsets are supported for log color wheels");
    }
    let [Some(r), Some(g), Some(b)] =
        ["red", "green", "blue"].map(|key| control(highlight, key, 1.))
    else {
        note("invalid highlight color offsets were skipped");
        return None;
    };
    let rgb = [r, g, b].map(|n| n * intensity);
    (rgb != [0.; 3]).then_some(rgb)
}

/// Keep source conversion and the wheel together with the first HSL
/// adjustment. Additional colors must not repeat the conversion or wheel.
pub(super) fn for_clip(
    doc: &mut corecut_doc::Draft<Model>,
    item: &Item,
    clip: &Clip<'_>,
    frame: &Frame,
    note: &mut impl FnMut(&str),
) -> Result<Vec<Entry<Effect>>, String> {
    let mut result = Vec::new();
    let hlg = match &item.content {
        Content::Media(cut) => {
            let Some(media) = doc.media.get(cut.media) else {
                return Ok(result);
            };
            if !matches!(media.kind, MediaKind::Video | MediaKind::Image) {
                return Ok(result);
            }
            media.kind == MediaKind::Video
                && media.color == ColorSpace::Hlg
                && hdr_requested(clip.leaf().segment, frame)
        }
        Content::Layer => false,
        _ => return Ok(result),
    };
    const CENTERS: [f64; 8] = [0., 30., 60., 120., 180., 240., 270., 300.];
    for (depth, layer) in clip.layers.iter().rev().enumerate() {
        let convert = depth == 0 && hlg;
        let mut bands = [None; 8];
        let mut rgb = None;
        let use_hsl = enabled(layer.segment, "enable_hsl");
        let use_wheels = enabled(layer.segment, "enable_color_wheels");
        for &Material { group, raw } in &layer.refs {
            if group == "hsl"
                && use_hsl
                && enabled(raw, "enabled")
                && let Some((index, values)) = hsl(raw, note)
            {
                bands[index] = Some(values);
            } else if group == "log_color_wheels"
                && use_wheels
                && enabled(raw, "enabled")
                && let Some(offsets) = highlights(raw, note)
            {
                rgb = Some(offsets);
            }
        }
        let mut colors = CENTERS
            .into_iter()
            .zip(bands)
            .filter_map(|(center, values)| values.map(|v| (center, v)));
        let mut first = true;
        loop {
            let color = colors.next();
            if color.is_none() && !(first && (convert || rgb.is_some())) {
                break;
            }
            let mut fx = Effect::new(doc.mint::<EffectId>().map_err(|e| e.to_string())?, PACKAGE);
            let mut set = |name: &str, value| {
                fx.params.insert(name.into(), Animated::fixed(Some(value)));
            };
            if first && convert {
                set(
                    "hlg",
                    layer.segment["hdr_settings"]["intensity"]
                        .as_f64()
                        .unwrap_or(1.),
                );
            }
            if first && let Some([r, g, b]) = rgb {
                set("red", r);
                set("green", g);
                set("blue", b);
            }
            if let Some((center, [hue, saturation, lightness])) = color {
                set("hue_center", center);
                set("hue_shift", hue);
                set("saturation", saturation);
                set("lightness", lightness);
            }
            result.push(Entry::Known(fx));
            first = false;
        }
    }
    if !result.is_empty() {
        note(
            "Source Grade approximates imported colors. Compare highlights and color ranges with the original before export.",
        );
    }
    Ok(result)
}
