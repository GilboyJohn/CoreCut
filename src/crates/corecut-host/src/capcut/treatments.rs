// SPDX-License-Identifier: AGPL-3.0-or-later

use super::expand::{Clip, Layer, Material};
use super::*;
use corecut_doc::model::{Blend, Crop, Mask, MaskId, MaskShape, MaskSource};

mod packages;
pub(super) use packages::{active, effect, match_package};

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

type Pending<'a> = (Tick, &'static str, TickLen, &'a Value);

pub(super) fn apply<'a>(
    doc: &mut corecut_doc::Draft<Model>,
    item: &mut Item,
    clip: &Clip<'a>,
    frame: &Frame,
    note: &mut impl FnMut(&str),
) -> Result<Option<Pending<'a>>, String> {
    item.picture.crop = crop(clip.material.raw);
    let mut pending = None;
    let mut reveal = None;
    let mut grades = source_grade::for_clip(doc, item, clip, frame, note)?;
    let mut keys = Vec::new();
    for (depth, l) in clip.layers.iter().rev().enumerate() {
        let main = (depth == 0).then_some(clip.material);
        // One settings panel per source layer. A compound's adjustment
        // must not overwrite a differently graded clip inside it.
        let mut adjusted = None;
        let mut seen = HashSet::new();
        for Material { group, raw } in l.refs.iter().copied().chain(main) {
            // Two references to the same table row describe one treatment.
            // Separate rows with the same name may intentionally be stacked.
            if !seen.insert(std::ptr::from_ref(raw)) {
                continue;
            }
            if !active(raw) {
                continue;
            }
            let kind = (Material { group, raw }).kind();
            let control = match kind {
                Some(Kind::Effect | Kind::Filter) => adjustment(raw),
                _ => None,
            };
            if control.is_some() && !source_grade::enabled(l.segment, "enable_adjust") {
                continue;
            }
            let clip_mask = matches!(group, "common_mask" | "masks");
            if clip_mask || raw["enable_mask"] == true {
                // A mask belonging to an unavailable treatment is not a
                // request to cut a hole in the underlying media itself.
                if let Some(kind @ (Kind::Effect | Kind::Filter)) = kind
                    && control.is_none()
                    && match_package(raw, kind).is_none()
                {
                    note(
                        "unmatched masked effect skipped with its mask; check privacy before sharing",
                    );
                    continue;
                }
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
                        } else if !clip_mask {
                            note(
                                "attached effect masks apply to the whole clip; review the composite before sharing",
                            );
                        }
                    } else {
                        note("unsupported mask shape or configuration");
                    }
                }
            }
            if group == "material_animations" {
                for a in raw["animations"].as_array().into_iter().flatten() {
                    if !active(a) {
                        continue;
                    }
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
                    animation::apply_preset(item, a, len, l, clip, note);
                }
                continue;
            }
            if group == "effects" {
                if let Some(blend) = packages::blend(raw) {
                    item.picture.blend = blend;
                    if raw["value"].as_f64().is_some_and(|v| v != 1.) {
                        note("partial blend strength needs manual adjustment");
                    }
                    continue;
                }
                if raw["type"] == "mix_mode" {
                    note("unsupported blend mode");
                    continue;
                }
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
                keys.push(Entry::Known(fx));
                note("chroma key approximated by local controls");
                continue;
            }
            if group == "video_trackings" && source_grade::enabled(raw, "enable_video_tracking") {
                note("video tracking may need manual adjustment");
            }
            if matches!(group, "vocal_beautifys" | "loudnesses") {
                if let Content::Media(cut) = &item.content
                    && doc.media.get(cut.media).is_some_and(|m| m.has_sound)
                    && let Some((package, target)) =
                        packages::audio_control(group, raw, l, clip, note)
                {
                    let mut fx =
                        Effect::new(doc.mint::<EffectId>().map_err(|e| e.to_string())?, package);
                    if let Some(db) = target {
                        fx.params.insert("target".into(), Animated::fixed(Some(db)));
                    }
                    item.filters.push(Entry::Known(fx));
                }
                continue;
            }
            let Some(kind) = kind else {
                continue;
            };
            if kind == Kind::Transition && std::ptr::eq(raw, clip.material.raw) {
                continue;
            }
            if let Some((key, value)) = control {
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
                // A transition on a retimed child timeline uses that
                // timeline's clock, not the speed of its outgoing media.
                if let Some(len) = micros(raw.get("duration"))
                    .and_then(|duration| l.at(duration))
                    .and_then(|end| end.checked_sub(l.anchor))
                    .and_then(TickLen::new)
                {
                    if pending.is_some() {
                        note("only one transition can be applied at the same cut");
                    }
                    if raw["is_overlap"] == false {
                        note("non-overlapping transitions use the local cut timing");
                    }
                    pending = Some((Tick::new(clip.end), package, len.min(item.len), raw));
                } else {
                    note("missing transition duration");
                }
            } else {
                let fx = effect(
                    doc.mint::<EffectId>().map_err(|e| e.to_string())?,
                    raw,
                    package,
                    note,
                );
                if kind == Kind::Audio {
                    item.filters.push(Entry::Known(fx));
                } else {
                    item.effects.push(Entry::Known(fx));
                }
            }
        }
        if let Some(fx) = adjusted {
            item.effects.push(Entry::Known(fx));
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
    if !grades.is_empty() || !keys.is_empty() {
        keys.append(&mut grades);
        keys.append(&mut item.effects);
        item.effects = keys;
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

#[cfg(test)]
mod tests {
    use super::*;
    use corecut_doc::TICKS_PER_SECOND as SECOND;
    use serde_json::json;

    fn convert(edit: Value) -> Imported {
        import_with_probe(
            &Draft {
                name: "Treatment samples".into(),
                folder: ".".into(),
                timelines: vec![DraftTimeline {
                    name: "Cut".into(),
                    edit,
                }],
            },
            |_| None,
        )
        .unwrap()
    }

    // Exercise the same labels on the right kind of track. For example,
    // "Flash" must resolve to a different package on a cut than on a clip.
    #[test]
    fn all_local_treatment_labels_survive_import_and_reopen() {
        let mut materials = json!({
            "videos":[{"id":"photo","type":"photo","path":"sample.png"}],
            "audios":[{"id":"tone","type":"sound","path":"tone.wav"}],
            "filters":[], "audio_effects":[], "transitions":[], "video_effects":[]
        });
        let mut video = Vec::new();
        let mut sound = Vec::new();
        let mut expected = Vec::new();
        for p in Catalogue::builtin().packages() {
            let group = match p.kind() {
                Kind::Effect => "video_effects",
                Kind::Filter => "filters",
                Kind::Transition => "transitions",
                Kind::Audio => "audio_effects",
                Kind::Generator => continue,
            };
            let id = format!("t{}", expected.len());
            materials[group].as_array_mut().unwrap().push(json!({
                "id":id, "name":p.manifest.effect.name, "duration":200_000
            }));
            let (track, source) = if p.kind() == Kind::Audio {
                (&mut sound, "tone")
            } else {
                (&mut video, "photo")
            };
            let start = track.len();
            track.push(json!({
                "material_id":source, "extra_material_refs":[id],
                "target_timerange":{"start":start * 1_000_000, "duration":1_000_000}
            }));
            // A transition is stored on the next clip.
            let offset = start + usize::from(p.kind() == Kind::Transition);
            expected.push((offset as i64 * SECOND, p.id()));
        }
        assert!(!expected.is_empty());
        video.push(json!({"material_id":"photo","target_timerange":{
            "start":video.len() * 1_000_000, "duration":1_000_000
        }}));
        let result = convert(json!({"fps":30, "materials":materials,"tracks":[
            {"type":"video","segments":video}, {"type":"audio","segments":sound}
        ]}));
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("catalogue.corecut");
        corecut_doc::save::save_document(&path, &result.document).unwrap();
        let reopened = corecut_doc::save::open(&path).unwrap().document;
        let mut actual = Vec::new();
        for (_, item) in reopened.items.iter() {
            actual.extend(item.packages().map(|key| (item.start.get(), key)));
        }
        expected.sort_unstable();
        actual.sort_unstable();
        assert_eq!(actual, expected);
    }

    #[test]
    fn treatment_names_and_resource_ids_are_exact_and_kind_scoped() {
        for (kind, raw, package) in [
            (
                Kind::Transition,
                json!({"name":"Local title", "resource_id":"7613408063109827848"}),
                "corecut.party-rise",
            ),
            (
                Kind::Effect,
                json!({"effect_id":7399464929830423813_u64}),
                "corecut.gaussian-blur",
            ),
            (Kind::Effect, json!({"name":"Mosaic"}), "corecut.pixelate"),
            (Kind::Transition, json!({"name":"Mosaic"}), "corecut.mosaic"),
            (
                Kind::Transition,
                json!({"name":"Flash"}),
                "corecut.flash-transition",
            ),
            (Kind::Effect, json!({"name":"Flash"}), "corecut.flash"),
            (Kind::Audio, json!({"name":"Bullhorn"}), "corecut.megaphone"),
            (
                Kind::Effect,
                json!({"name":"Unavailable", "effect_name":"Camera__SHAKE"}),
                "corecut.shake",
            ),
            (
                Kind::Filter,
                json!({"resource_name":" black & white "}),
                "corecut.mono",
            ),
            (
                Kind::Transition,
                json!({"effect_id":"corecut.ripple"}),
                "corecut.ripple",
            ),
        ] {
            assert_eq!(match_package(&raw, kind), Some(package), "{raw}");
        }
        for raw in [
            json!({"name":"Blur Pro", "type":"blur"}),
            json!({"id":"7399464929830423813"}),
            json!({"resource_id":"7613408063109827848"}),
            json!({"name":"Blur", "visible":false}),
            json!({"effect_id":"corecut.mono"}),
            json!({"path":"corecut.shake"}),
        ] {
            assert_eq!(match_package(&raw, Kind::Effect), None, "{raw}");
        }
        assert_eq!(
            packages::blend(&json!({"resource_id":"6758325170760323597"})),
            Some(Blend::Screen)
        );
        assert_eq!(
            packages::blend(&json!({"type":"mix_mode","name":"Soft light"})),
            None
        );
    }

    #[test]
    fn import_preserves_distinct_effects_controls_and_transition_direction() {
        let result = convert(json!({"materials":{
            "videos":[{"id":"photo","type":"photo","path":"sample.png"}],
            "effects":[{"id":"blend","type":"mix_mode","name":"Multiply"}],
            "filters":[{"id":"look","name":"Mono","value":0.4}],
            "video_effects":[
                {"id":"one","name":"Blur","adjust_params":[
                    {"name":"future_control","value":0.98},
                    {"name":"effects_adjust_blur","value":0.16}]},
                {"id":"two","name":"Blur","adjust_params":[{"value":0.5}]},
                {"id":"off","name":"Glow","enabled":false,"enable_mask":true,
                    "effect_mask":[{"resource_type":"rectangle","config":{"width":1,"height":1}}]}],
            "transitions":[{"id":"cut","name":"Wipe_Left","duration":300000,"adjust_params":[
                {"name":"transition_adjust_softness","value":0.35}]}]
        },"tracks":[{"type":"video","segments":[
            {"material_id":"photo","target_timerange":{"start":0,"duration":1000000},
             "extra_material_refs":["one","one","look","two","off","blend","cut"]},
            {"material_id":"photo","target_timerange":{"start":1000000,"duration":1000000}}
        ]}]}));
        assert_eq!(result.document.items.len(), 2, "{:?}", result.notes);
        for (_, item) in result.document.items.iter() {
            if item.start == Tick::ZERO {
                let fx = item
                    .effects
                    .iter()
                    .filter_map(Entry::known)
                    .collect::<Vec<_>>();
                assert_eq!(fx.len(), 3);
                assert_eq!(fx[0].params["radius"].value, Some(8.));
                assert_eq!(fx[1].params["intensity"].value, Some(40.));
                assert_eq!(fx[2].params["radius"].value, Some(25.));
                assert_eq!(item.picture.blend, Blend::Multiply);
                assert!(item.masks.is_empty());
            } else {
                let cut = item.cut_in.as_ref().unwrap();
                assert_eq!(cut.len.get(), 3 * SECOND / 10);
                assert_eq!(cut.effect.package, "corecut.linear-wipe");
                assert_eq!(cut.effect.params["direction"].value, Some(1.));
                assert_eq!(cut.effect.params["softness"].value, Some(35.));
            }
        }
        assert!(
            result
                .notes
                .iter()
                .any(|n| n.contains("unsupported effect controls"))
        );
    }

    #[test]
    fn a_retimed_compound_keeps_both_grades_and_scales_its_inner_transition() {
        let child = json!({"materials":{
            "videos":[{"id":"still","type":"photo","path":"landscape.jpg"}],
            "effects":[{"id":"inside","type":"brightness","value":0.4}],
            "video_trackings":[{"id":"inactive","enable_video_tracking":false}],
            "video_effects":[{"id":"unknown","name":"Unsupported masked effect","enable_mask":true,
                "effect_mask":[{"resource_type":"circle","config":{"width":0.3,"height":0.3}}]}],
            "transitions":[{"id":"cut","name":"Zoom out","duration":600000}]
        },"tracks":[{"type":"video","segments":[
            {"material_id":"still","target_timerange":{"start":0,"duration":2000000},
             "extra_material_refs":["inside","inside","cut","inactive","unknown"]},
            {"material_id":"still","target_timerange":{"start":2000000,"duration":2000000}}
        ]}]});
        let result = convert(json!({"materials":{
            "drafts":[{"id":"compound","draft":child}],
            "effects":[{"id":"outside","type":"brightness","value":-0.2}]
        },"tracks":[{"type":"video","segments":[{
            "material_id":"compound","extra_material_refs":["outside"],"speed":2,
            "source_timerange":{"start":0,"duration":4000000},
            "target_timerange":{"start":0,"duration":2000000}
        }]}]}));
        assert_eq!(result.document.items.len(), 2, "{:?}", result.notes);
        for (_, item) in result.document.items.iter() {
            if item.start == Tick::ZERO {
                let values: Vec<_> = item
                    .effects
                    .iter()
                    .filter_map(Entry::known)
                    .map(|fx| fx.params["brightness"].value.unwrap())
                    .collect();
                assert_eq!(values, [40., -20.]);
                assert!(item.masks.is_empty());
            } else {
                let cut = item.cut_in.as_ref().unwrap();
                assert_eq!(cut.len.get(), 3 * SECOND / 10);
                assert_eq!(cut.effect.package, "corecut.zoom-transition");
                assert_eq!(cut.effect.params["direction"].value, Some(1.));
            }
        }
        assert!(!result.notes.iter().any(|n| n.contains("video tracking")));
        assert!(
            result
                .notes
                .iter()
                .any(|n| n.contains("unmatched masked effect"))
        );
    }

    #[test]
    fn active_audio_processing_never_extends_beyond_its_source_range() {
        let result = convert(json!({"materials":{
            "audios":[{"id":"sound","path":"sample.wav","duration":3000000}],
            "vocal_beautifys":[
                {"id":"voice","enable":true,"time_range":{"start":500000,"duration":1600000}},
                {"id":"disabled","enable":false}],
            "loudnesses":[
                {"id":"level","enable":true,"target_loudness":-18},
                {"id":"partial","enable":true,"target_loudness":-24,
                 "time_range":{"start":1200000,"duration":300000}},
                {"id":"unset","target_loudness":-12}]
        },"tracks":[{"type":"audio","segments":[{
            "material_id":"sound","extra_material_refs":["disabled","voice","level","partial","unset"],
            "source_timerange":{"start":1000000,"duration":1000000},
            "target_timerange":{"start":0,"duration":1000000}
        }]}]}));
        let item = result.document.items.iter().next().unwrap().1;
        let fx = item
            .filters
            .iter()
            .filter_map(Entry::known)
            .collect::<Vec<_>>();
        assert_eq!(fx.len(), 2, "{:?}", result.notes);
        assert_eq!(fx[0].package, "corecut.enhance-voice");
        assert_eq!(fx[1].package, "corecut.loudness");
        assert_eq!(fx[1].params["target"].value, Some(-18.));
        assert!(result.notes.iter().any(|n| n.contains("partial voice")));
    }
}
