// SPDX-License-Identifier: AGPL-3.0-or-later

use super::expand::{Clip, Layer, Material};
use super::*;
use corecut_doc::model::{Blend, Crop, Mask, MaskId, MaskShape, MaskSource, Move};

pub(super) fn color(input: &Value) -> Option<u32> {
    let raw = input.as_str()?;
    let raw = raw.strip_prefix('#').unwrap_or(raw);
    if !matches!(raw.len(), 6 | 8) || !raw.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    u32::from_str_radix(raw.get(..6)?, 16).ok()
}

fn crop(raw: &Value) -> Option<Crop> {
    let c = &raw["crop"];
    let left = c["upper_left_x"].as_f64()?;
    let top = c["upper_left_y"].as_f64()?;
    let right = 1. - c["upper_right_x"].as_f64()?;
    let bottom = 1. - c["lower_right_y"].as_f64()?;
    ([left, top, right, bottom]
        .iter()
        .all(|x| (0.0..1.0).contains(x))
        && left + right < 1.
        && top + bottom < 1.
        && left + top + right + bottom > 0.)
        .then_some(Crop {
            left,
            top,
            right,
            bottom,
        })
}

fn mask(
    id: MaskId,
    raw: &Value,
    effect_mask: bool,
    layer: &Layer<'_>,
    clip: &Clip<'_>,
    frame: &Frame,
    note: &mut impl FnMut(&str),
) -> Option<Mask> {
    let shape = match raw["resource_type"]
        .as_str()
        .or_else(|| raw["type"].as_str())?
    {
        "circle" | "ellipse" => MaskShape::Circle,
        "rectangle" | "rect" => MaskShape::Rectangle,
        "linear" => MaskShape::Linear,
        "mirror" => MaskShape::Mirror,
        "heart" => MaskShape::Heart,
        "star" => MaskShape::Star,
        _ => return None,
    };
    let c = &raw["config"];
    let aspect = frame.width.get() as f64 / frame.height.get() as f64;
    let mut mask = Mask::circle(id);
    mask.source = MaskSource::Shape {
        shape,
        width: Animated::fixed(c["width"].as_f64()?.max(0.) * aspect.max(1.)),
        height: Animated::fixed(c["height"].as_f64()?.max(0.) / aspect.min(1.)),
        roundness: Animated::fixed(c["roundCorner"].as_f64().unwrap_or_default().clamp(0., 1.)),
    };
    // Effect centres are in half-frame units: -1 and +1 are the edges.
    // CoreCut uses full-frame fractions. Keep shape extents and ordinary
    // clip-local masks in their original units, also during animation.
    let unit = if effect_mask { 0.5 } else { 1. };
    mask.x.value = c["centerX"].as_f64().unwrap_or_default() * unit;
    mask.y.value = -c["centerY"].as_f64().unwrap_or_default() * unit;
    mask.rotation.value = c["rotation"].as_f64().unwrap_or_default();
    mask.opacity.value = c["opacity"].as_f64().unwrap_or(1.).clamp(0., 1.);
    mask.invert = c["invert"].as_bool().unwrap_or(false);
    mask.feather.value = c["feather"].as_f64().unwrap_or_default().clamp(0., 1.);
    for k in layer.segment["common_keyframes"]
        .as_array()
        .into_iter()
        .flatten()
    {
        if let Some(key) = k["material_id"].as_str().filter(|s| !s.is_empty())
            && raw["constant_material_id"] != key
            && raw["id"] != key
        {
            continue;
        }
        let MaskSource::Shape {
            width,
            height,
            roundness,
            ..
        } = &mut mask.source
        else {
            continue;
        };
        let Some(property) = k["property_type"]
            .as_str()
            .and_then(|p| p.strip_prefix("KFTypeCommonMask"))
        else {
            continue;
        };
        let target = match property {
            "PositionX" => &mut mask.x,
            "PositionY" => &mut mask.y,
            "Width" => width,
            "Height" => height,
            "Rotation" => &mut mask.rotation,
            "Feather" => &mut mask.feather,
            "Opacity" => &mut mask.opacity,
            "RoundCorner" => roundness,
            _ => {
                note("unsupported mask keyframe property");
                continue;
            }
        };
        animation::keys(
            target,
            k,
            layer,
            clip,
            |v| match property {
                "PositionX" => v * unit,
                "PositionY" => -v * unit,
                "Width" => v.max(0.) * aspect.max(1.),
                "Height" => v.max(0.) / aspect.min(1.),
                "Feather" | "Opacity" | "RoundCorner" => v.clamp(0., 1.),
                _ => v,
            },
            note,
        );
    }
    // The soft edge of a circular effect follows its diameter. A full
    // frame feather of the same numeric amount can exceed a small mask's
    // entire diameter and leave even its centre only partly treated.
    if effect_mask
        && let MaskSource::Shape {
            shape: MaskShape::Circle,
            width,
            height,
            ..
        } = &mask.source
    {
        let diameter = animation::combine(width, height, f64::min);
        mask.feather = animation::combine(&mask.feather, &diameter, |v, d| v * (3.5 * d).min(1.));
    }
    Some(mask)
}

type Pending = (Tick, &'static str, TickLen);

pub(super) fn apply(
    doc: &mut corecut_doc::Draft<Model>,
    item: &mut Item,
    clip: &Clip<'_>,
    frame: &Frame,
    note: &mut impl FnMut(&str),
) -> Result<Option<Pending>, String> {
    item.picture.crop = crop(clip.material.raw);
    let mut pending = None;
    let mut reveal = None;
    let mut adjusted = None;
    let mut grades = source_grade::for_clip(doc, item, clip, frame, note)?;
    let mut keys = Vec::new();
    for (depth, l) in clip.layers.iter().rev().enumerate() {
        let main = (depth == 0).then_some(clip.material);
        for Material { group, raw } in l.refs.iter().copied().chain(main) {
            let clip_mask = matches!(group, "common_mask" | "masks");
            if clip_mask || raw["enable_mask"] == true {
                let configs = if clip_mask {
                    std::slice::from_ref(raw)
                } else {
                    raw["effect_mask"].as_array().map_or(&[][..], Vec::as_slice)
                };
                if configs.is_empty() {
                    note("missing effect mask configuration");
                }
                for c in configs {
                    let id = doc.mint::<MaskId>().map_err(|e| e.to_string())?;
                    if let Some(mask) = mask(id, c, !clip_mask, l, clip, frame, note) {
                        item.masks.push(Entry::Known(mask));
                        note("editable mask geometry and feathering may differ");
                        if matches!(item.content, Content::Layer) {
                            note(
                                "review masked effects frame by frame before sharing, especially privacy blurs",
                            );
                        }
                    } else {
                        note("unsupported mask shape or configuration");
                    }
                }
            }
            if group == "material_animations" {
                for a in raw["animations"].as_array().into_iter().flatten() {
                    let Some(len) = micros(a.get("duration")).and_then(TickLen::new) else {
                        note("missing animation duration");
                        continue;
                    };
                    if animation::is_bounce(a) {
                        if depth == 0
                            && reveal.is_none()
                            && let Content::Title(title) = &item.content
                        {
                            let aspect =
                                f64::from(frame.width.get()) / f64::from(frame.height.get());
                            let width = animation::text_reveal(title, clip, a, len.get(), aspect);
                            if width.keys.iter().any(|key| key.value < aspect.max(1.)) {
                                reveal = Some(MaskSource::Shape {
                                    shape: MaskShape::Rectangle,
                                    width,
                                    height: Animated::fixed(1.1 / aspect.min(1.)),
                                    roundness: Animated::fixed(0.),
                                });
                            }
                        }
                        continue; // Position, scale and opacity are handled by geometry.
                    }
                    let name = match a["name"].as_str() {
                        Some("Slide Left") => "slide-left",
                        Some("Slide Right") => "slide-right",
                        Some("Slide Up") => "slide-up",
                        Some("Slide Down") => "slide-down",
                        Some("Zoom In") => "zoom-in",
                        Some("Zoom Out") => "zoom-out",
                        Some("Pop" | "Pop Up") => "pop",
                        Some("Swing") => "swing",
                        Some("Spin") => "spin",
                        Some("Flip") => "flip",
                        Some("Fade In" | "Fade Out" | "Fade") => "fade",
                        _ => {
                            note("unsupported material animation");
                            continue;
                        }
                    };
                    let slot = if a["type"] == "out" || a["name"] == "Fade Out" {
                        &mut item.picture.motion.exit
                    } else {
                        &mut item.picture.motion.enter
                    };
                    *slot = Some(Move {
                        name: name.into(),
                        len: len.min(item.len),
                    });
                    note("material animation approximated by local motion");
                }
                continue;
            }
            if group == "effects" && raw["name"] == "Screen" {
                item.picture.blend = Blend::Screen;
                continue;
            }
            if group == "chromas" {
                let Some(color) = color(&raw["color"]) else {
                    note("invalid chroma key color");
                    continue;
                };
                let mut fx = Effect::new(
                    doc.mint::<EffectId>().map_err(|e| e.to_string())?,
                    "corecut.chroma-key",
                );
                let amount = |key: &str| raw[key].as_f64().unwrap_or_default().clamp(0., 1.);
                for (name, v) in [
                    // A key is an explicit RGB sample. The shader expects
                    // RRGGBBAA and reserves zero alpha for auto detection.
                    ("color", f64::from((color << 8) | 0xff)),
                    ("strength", 100. + 50. * amount("intensity_value")),
                    ("feather", 8. * amount("edge_smooth_value")),
                    ("spill", 100. * amount("spill_value")),
                ] {
                    fx.params.insert(name.into(), Animated::fixed(Some(v)));
                }
                if grades.is_empty() {
                    item.effects.push(Entry::Known(fx));
                } else {
                    keys.push(Entry::Known(fx));
                }
                note("chroma key approximated by local controls");
                continue;
            }
            if matches!(group, "video_trackings" | "vocal_beautifys") {
                note("tracking and voice metadata may need manual adjustment");
            }
            let Some(kind) = (Material { group, raw }).kind() else {
                continue;
            };
            if kind == Kind::Transition && std::ptr::eq(raw, clip.material.raw) {
                continue;
            }
            if let Some((key, value)) = adjustment(raw) {
                if !source_grade::enabled(l.segment, "enable_adjust")
                    || !source_grade::enabled(raw, "enabled")
                {
                    continue;
                }
                if adjusted.is_none() {
                    adjusted = Some(Effect::new(
                        doc.mint::<EffectId>().map_err(|e| e.to_string())?,
                        "corecut.adjust",
                    ));
                }
                if let Some(effect) = adjusted.as_mut() {
                    effect
                        .params
                        .insert(key.into(), Animated::fixed(Some(value)));
                }
                continue;
            }
            let Some(package) = match_package(raw, kind) else {
                note(match kind {
                    Kind::Transition => "unmatched transitions",
                    Kind::Audio => "unmatched audio effects",
                    Kind::Filter => "unmatched filters",
                    _ => "unmatched effects or adjustments",
                });
                continue;
            };
            if kind == Kind::Transition {
                if l.end != clip.end || clip.material.group == "audios" {
                    continue;
                }
                if package == "corecut.party-rise" && raw["name"] != "Party Rise" {
                    note("Balloon Party uses the original CoreCut Party Rise animation");
                } else if package == "corecut.rising-balloons" && raw["name"] != "Rising Balloons" {
                    note("balloon transitions use CoreCut’s original Rising Balloons animation");
                }
                if let Some(len) = micros(raw.get("duration")).and_then(TickLen::new) {
                    pending = Some((Tick::new(clip.end), package, len.min(item.len)));
                } else {
                    note("missing transition duration");
                }
            } else {
                let mut fx =
                    Effect::new(doc.mint::<EffectId>().map_err(|e| e.to_string())?, package);
                if package == "corecut.gaussian-blur"
                    && let Some(v) = raw["adjust_params"][0]["value"].as_f64()
                {
                    fx.params.insert(
                        "radius".into(),
                        Animated::fixed(Some((v.clamp(0., 1.) * 50.).round())),
                    );
                }
                if kind == Kind::Audio {
                    item.filters.push(Entry::Known(fx));
                } else {
                    item.effects.push(Entry::Known(fx));
                }
            }
        }
    }
    // Adding a reveal to an authored mask stack could expose hidden areas.
    // In that case retain only the bounce's position, scale and opacity.
    if item.masks.is_empty()
        && let Some(source) = reveal
    {
        let mut mask = Mask::circle(doc.mint::<MaskId>().map_err(|e| e.to_string())?);
        mask.name = "Text reveal".into();
        mask.source = source;
        item.masks.push(Entry::Known(mask));
    }
    // A picked screen color refers to ungraded pixels, irrespective of
    // the order of material IDs in the draft.
    if !grades.is_empty() {
        keys.append(&mut grades);
        keys.append(&mut item.effects);
        item.effects = keys;
    }
    if let Some(fx) = adjusted {
        item.effects.push(Entry::Known(fx));
    }
    if pending.is_some()
        || !item.effects.is_empty()
        || !item.filters.is_empty()
        || matches!(item.content, Content::Transition(_))
    {
        note("local preset substitutions (review appearance and timing)");
    }
    Ok(pending)
}
