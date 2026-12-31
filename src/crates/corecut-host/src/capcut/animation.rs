// SPDX-License-Identifier: AGPL-3.0-or-later

//! Map source- and clip-relative automation to the visible portion of an
//! editable clip. No renderer-specific group or flattened movie is required.

use super::expand::{Clip, Layer, ticks};
use super::*;
use corecut_doc::model::{Key, Picture, TICK_LIMIT};

type Curve = Animated<f64>;

fn sample(a: &Curve, at: Tick) -> f64 {
    let i = a.keys.partition_point(|p| p.at <= at);
    if i == 0 {
        return a.keys.first().map_or(a.value, |p| p.value);
    }
    let left = &a.keys[i - 1];
    let Some(right) = a.keys.get(i) else {
        return left.value;
    };
    let t = (at.get() - left.at.get()) as f64 / (right.at.get() - left.at.get()) as f64;
    left.value + (right.value - left.value) * t
}

pub(super) fn combine(a: &Curve, b: &Curve, op: impl Fn(f64, f64) -> f64) -> Curve {
    let mut result = Animated::fixed(op(a.value, b.value));
    let mut times: Vec<_> = a.keys.iter().chain(&b.keys).map(|k| k.at).collect();
    times.sort_unstable();
    times.dedup();
    result.keys = times
        .into_iter()
        .map(|t| Key::linear(t, op(sample(a, t), sample(b, t))))
        .collect();
    result
}

pub(super) fn product(a: &Curve, b: &Curve) -> Curve {
    combine(a, b, |x, y| x * y)
}
pub(super) fn sum(a: &Curve, b: &Curve) -> Curve {
    combine(a, b, |x, y| x + y)
}

fn fit(curve: &mut Curve, span: i64) {
    if curve.keys.is_empty() {
        return;
    }
    let start = Tick::ZERO;
    let end = Tick::new(span);
    let first = sample(curve, start);
    let last = sample(curve, end);
    let before = curve.keys[0].at < start;
    let after = curve.keys.last().is_some_and(|p| p.at > end);
    curve.keys.retain(|k| k.at >= start && k.at <= end);
    if before && curve.keys.first().is_none_or(|k| k.at > start) {
        curve.keys.insert(0, Key::linear(start, first));
    }
    if after && curve.keys.last().is_none_or(|k| k.at < end) {
        curve.keys.push(Key::linear(end, last));
    }
    curve.value = first;
}

pub(super) fn keys(
    curve: &mut Curve,
    input: &Value,
    layer: &Layer<'_>,
    clip: &Clip<'_>,
    map: impl Fn(f64) -> f64,
    note: &mut impl FnMut(&str),
) {
    let prop = input["property_type"].as_str().unwrap_or_default();
    let volume = prop == "KFTypeVolume";
    let entries = input["keyframe_list"].as_array().into_iter().flatten();
    let mut points = Vec::new();
    for k in entries {
        let Some((at, v)) = k["time_offset"]
            .as_i64()
            .and_then(|us| ticks(us, layer.rate))
            .zip(k["values"][0].as_f64())
        else {
            note("incomplete keyframe data");
            continue;
        };
        if k["curveType"]
            .as_str()
            .is_some_and(|s| s != "Line" && s != "Linear")
        {
            note("nonlinear keyframe easing approximated with linear interpolation");
        }
        let value = map(v);
        if !value.is_finite() {
            note("out-of-range keyframe excluded");
            continue;
        }
        points.push((at, value));
    }
    points.sort_by_key(|p| p.0);
    let Some(&(first, _)) = points.first() else {
        return;
    };
    // A split source may retain automation belonging wholly to another cut.
    if volume
        && (layer.source_end.is_some_and(|end| first > end)
            || points.last().is_some_and(|p| p.0 < layer.source))
    {
        note("volume keys entirely outside the source trim were excluded");
        return;
    }
    let source_anchored = volume
        || (layer.source > 0
            && first.abs_diff(layer.source) <= 706
            && (matches!(prop, "KFTypePositionX" | "KFTypePositionY")
                || layer
                    .source_end
                    .is_some_and(|end| points.last().is_some_and(|p| p.0.abs_diff(end) <= 706))));
    for (at, v) in points {
        let global = if source_anchored {
            layer.from_source(at)
        } else {
            layer.at(at)
        };
        if let Some(t) = global
            .and_then(|g| g.checked_sub(clip.start))
            .filter(|t| (-TICK_LIMIT..=TICK_LIMIT).contains(t))
        {
            curve.keys.push(Key::linear(Tick::new(t), v));
        }
    }
    // A coincident pair expresses a jump. Preserve both values in order,
    // one document tick apart, keeping the final value at the requested time.
    curve.keys.sort_by_key(|k| k.at);
    for i in (1..curve.keys.len()).rev() {
        if curve.keys[i - 1].at >= curve.keys[i].at {
            curve.keys[i - 1].at = Tick::new(curve.keys[i].at.get() - 1);
            note("coincident keys separated by a document tick");
        }
    }
    curve.keys.retain(|k| k.at.get() >= -TICK_LIMIT);
    if clip.layers.len() > 1 || clip.start > layer.anchor || clip.end < layer.end {
        fit(curve, clip.end - clip.start);
    }
}

// A subtitle in a faded compound can store the final transparent sample
// in clip.alpha. Its own fill is opaque and its exit is a separate motion.
// Multiplying that cached zero by the parent's curve hides the entire line.
// Require both fades and an explicitly visible, opaque caption. Ordinary
// zero-opacity clips, hidden layers and authored opacity keys must survive.
fn cached_subtitle_exit(layer: &Layer<'_>, clip: &Clip<'_>) -> bool {
    let text = clip.material.raw;
    if clip.layers.len() < 2
        || !std::ptr::eq(layer, clip.leaf())
        || !matches!(clip.material.group, "texts" | "captions")
        || !matches!(text["type"].as_str(), Some("subtitle" | "caption"))
        || layer.segment["visible"] != true
        || text["text_alpha"].as_f64() != Some(1.)
        || text["global_alpha"].as_f64() != Some(1.)
    {
        return false;
    }
    let exit = layer
        .refs
        .iter()
        .filter(|m| m.group == "material_animations" && treatments::active(m.raw))
        .flat_map(|m| m.raw["animations"].as_array().into_iter().flatten())
        .any(|a| {
            treatments::active(a)
                && preset(a) == "fade-out"
                && micros(a.get("duration")).is_some_and(|d| d > 0)
        });
    exit && clip.layers[..clip.layers.len() - 1].iter().any(|parent| {
        parent.segment["common_keyframes"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|c| c["property_type"] == "KFTypeAlpha")
            .filter_map(|c| c["keyframe_list"].as_array())
            .any(|keys| {
                keys.last()
                    .is_some_and(|k| k["values"][0].as_f64() == Some(0.))
                    && keys
                        .iter()
                        .any(|k| k["values"][0].as_f64().is_some_and(|v| v > 0.))
            })
    })
}

fn motion_curve(
    layer: &Layer<'_>,
    clip: &Clip<'_>,
    animation: &Value,
    duration: i64,
    points: &[(i64, f64)],
) -> Curve {
    let start = micros(animation.get("start")).unwrap_or(0).max(0);
    let mut result = Curve::fixed(points.last().map_or(0., |p| p.1));
    for &(percent, value) in points {
        let Some(at) = corecut_doc::rescale(duration, percent, 100)
            .and_then(|delta| start.checked_add(delta))
            .and_then(|t| layer.at(t))
            .map(|t| t.min(layer.end) - clip.start)
        else {
            continue;
        };
        let key = Key::linear(Tick::new(at), value);
        if let Some(last) = result.keys.last_mut().filter(|k| k.at == key.at) {
            *last = key;
        } else {
            result.keys.push(key);
        }
    }
    fit(&mut result, clip.end - clip.start);
    result
}

fn line_width(title: &Title, aspect: f64) -> f64 {
    let letters = title
        .content
        .lines()
        .map(|s| s.chars().count())
        .max()
        .unwrap_or(0);
    (letters as f64 * title.font_size * 0.72 / aspect).min(1.)
}

// Native titles deliberately ignore nonuniform stretch. Reveal a growing
// portion of the original lettering instead, opening to the entire canvas
// so a longer line typed after import cannot remain clipped.
pub(super) fn text_reveal(
    title: &Title,
    clip: &Clip<'_>,
    animation: &Value,
    duration: i64,
    aspect: f64,
) -> Curve {
    let wide = aspect.max(1.);
    let width = line_width(title, aspect) * wide;
    motion_curve(
        clip.leaf(),
        clip,
        animation,
        duration,
        &[
            (0, 0.),
            (9, width * 0.15),
            (20, width * 0.33),
            (35, width * 0.67),
            (50, width * 0.93),
            (60, width * 1.08),
            (75, wide * 1.1),
            (100, wide * 1.1),
        ],
    )
}

fn geometry(
    layer: &Layer<'_>,
    clip: &Clip<'_>,
    title: Option<(&Title, f64)>,
    volume: &mut Curve,
    note: &mut impl FnMut(&str),
) -> Picture {
    let s = layer.segment;
    let raw = &s["clip"];
    let mut p = Picture::default();
    let curves = s["common_keyframes"]
        .as_array()
        .map_or(&[][..], Vec::as_slice);
    let has = |property: &str| {
        curves.iter().any(|v| {
            v["property_type"] == property
                && v["keyframe_list"]
                    .as_array()
                    .is_some_and(|list| !list.is_empty())
        })
    };
    let stretch = s.pointer("/uniform_scale/on").and_then(Value::as_bool) == Some(false)
        || (s.pointer("/uniform_scale/on").is_none() && has("KFTypeScaleY"));
    let paired_scale = !stretch && has("KFTypeScaleX");
    let scale = |axis: &str| {
        number(raw, &["scale", axis])
            .filter(|s| *s > 0.)
            .unwrap_or(1.)
    };
    if stretch {
        p.stretch_x.value = scale("x");
        p.stretch_y.value = scale("y");
    } else {
        p.scale.value = scale("x");
    }
    p.flip_h = raw["flip"]["horizontal"].as_bool().unwrap_or(false);
    p.flip_v = raw["flip"]["vertical"].as_bool().unwrap_or(false);
    p.offset_x.value = number(raw, &["transform", "x"]).unwrap_or_default() / 2.;
    p.offset_y.value = -number(raw, &["transform", "y"]).unwrap_or_default() / 2.;
    p.rotation.value = raw["rotation"].as_f64().unwrap_or_default();
    p.opacity.value = raw["alpha"].as_f64().unwrap_or(1.).clamp(0., 1.);
    if raw["alpha"].as_f64() == Some(0.) && !has("KFTypeAlpha") && cached_subtitle_exit(layer, clip)
    {
        p.opacity.value = 1.;
        note("nested subtitle opacity restored before its exit and compound fades");
    }
    for c in curves {
        let prop = c["property_type"].as_str().unwrap_or_default();
        let (target, factor) = match prop {
            "KFTypeVolume" => (&mut *volume, 1.),
            "KFTypePositionX" => (&mut p.offset_x, 0.5),
            "KFTypePositionY" => (&mut p.offset_y, -0.5),
            "KFTypeRotation" => (&mut p.rotation, 1.),
            "KFTypeAlpha" => (&mut p.opacity, 1.),
            "KFTypeScaleX" if !stretch => (&mut p.scale, 1.),
            // Some versions save identical X and Y curves even with the
            // aspect lock on. Applying Y as stretch as well squares height.
            "KFTypeScaleY" if paired_scale => continue,
            "KFTypeScaleY" if !stretch => (&mut p.scale, 1.),
            "KFTypeScaleX" => (&mut p.stretch_x, 1.),
            "KFTypeScaleY" => (&mut p.stretch_y, 1.),
            p if p.starts_with("KFTypeCommonMask") => continue,
            _ => {
                note("unsupported keyframe properties");
                continue;
            }
        };
        keys(
            target,
            c,
            layer,
            clip,
            |v| match prop {
                "KFTypeAlpha" => v.clamp(0., 1.),
                "KFTypeVolume" => v.max(0.),
                "KFTypeScaleX" | "KFTypeScaleY" => v.max(0.000001),
                _ => v * factor,
            },
            note,
        );
    }
    // Preserve underlying animation, including inside a trimmed compound.
    if let Some(a) = layer
        .refs
        .iter()
        .filter(|m| m.group == "material_animations" && treatments::active(m.raw))
        .flat_map(|m| m.raw["animations"].as_array().into_iter().flatten())
        .find(|a| is_bounce(a))
        && let Some(duration) = micros(a.get("duration")).filter(|n| *n > 0)
    {
        let direction = if preset(a) == "bounce-left" {
            1.0
        } else {
            -1.0
        };
        let curve = |points: &[(i64, f64)]| motion_curve(layer, clip, a, duration, points);
        let offset = if let Some((title, aspect)) = title {
            // Text builds out from the line centre, leading with one side.
            // Approximate the glyph stagger with editable whole-line keys.
            // Bound the drift by the line width instead of the full frame.
            let lead = line_width(title, aspect) * direction;
            let reveal = curve(&[(0, 0.), (9, 1.), (100, 1.)]);
            let pop = curve(&[
                (0, 0.7),
                (9, 0.85),
                (20, 1.04),
                (36, 1.),
                (55, 1.03),
                (75, 1.),
                (100, 1.),
            ]);
            p.opacity = product(&p.opacity, &reveal);
            p.scale = product(&p.scale, &pop);
            note("text bounce approximated with editable whole-line motion");
            curve(&[
                (0, 0.),
                (9, -0.08 * lead),
                (20, -0.15 * lead),
                (32, -0.12 * lead),
                (50, -0.025 * lead),
                (62, 0.008 * lead),
                (75, 0.),
                (100, 0.),
            ])
        } else {
            note("bounce entrance converted to editable local position keys");
            curve(&[
                (0, direction),
                (22, 0.33 * direction),
                (45, -0.055 * direction),
                (62, 0.025 * direction),
                (81, -0.009 * direction),
                (100, 0.),
            ])
        };
        p.offset_x = sum(&p.offset_x, &offset);
    }
    if s["visible"] == false {
        p.opacity = Animated::fixed(0.);
        note("hidden pictures imported with zero opacity");
    }
    p
}

// Numeric resource IDs stay the same when an editor localizes its labels.
// Only the two known animation resources are identified this way. Never
// interpret a path, arbitrary numeric string, or URL as a motion package.
fn preset(raw: &Value) -> String {
    let id = &raw["resource_id"];
    match id
        .as_str()
        .filter(|v| v.len() <= 20)
        .and_then(|v| v.parse().ok())
        .or_else(|| id.as_u64())
    {
        Some(7314651687149376001) => return "bounce-left".into(),
        Some(6724919382104871427) => return "fade-out".into(),
        _ => {}
    }
    ["name", "effect_name", "resource_name"]
        .into_iter()
        .filter_map(|key| raw[key].as_str())
        .find(|s| s.len() <= 128 && !s.trim().is_empty())
        .unwrap_or_default()
        .split(|c: char| c.is_whitespace() || matches!(c, '_' | '-'))
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("-")
        .to_ascii_lowercase()
}

fn is_exit(a: &Value, name: &str) -> bool {
    match a["type"].as_str() {
        Some("out" | "exit") => true,
        Some("in" | "enter") => false,
        _ => {
            matches!(name, "fade-out" | "pop-out" | "rotate-out") || name.starts_with("slide-out-")
        }
    }
}

pub(super) fn is_bounce(raw: &Value) -> bool {
    matches!(preset(raw).as_str(), "bounce-left" | "bounce-right")
        && !matches!(raw["type"].as_str(), Some("out" | "exit" | "loop"))
        && treatments::active(raw)
}

// A compound may cut across a fade. Restarting that fade on every child
// produces flashes. Project the actual ramp onto the child's visible span.
fn timed_fade(picture: &mut Picture, start: i64, end: i64, clip: &Clip<'_>, out: bool) {
    let (first, last) = if out { (1., 0.) } else { (0., 1.) };
    let mut curve = Curve {
        value: first,
        keys: vec![
            Key::linear(Tick::new(start - clip.start), first),
            Key::linear(Tick::new(end - clip.start), last),
        ],
    };
    fit(&mut curve, clip.end - clip.start);
    picture.opacity = product(&picture.opacity, &curve);
}

// Reuse the editor's timed caption renderer. Indices are Unicode scalars
// while reveal steps are graphemes, so an emoji or an accent stays whole.
// Limit baked intervals to keep very long pastes cheap to scrub.
fn reveal_words(
    title: &mut Title,
    name: &str,
    offset: i64,
    duration: i64,
    visible: i64,
    note: &mut impl FnMut(&str),
) {
    use corecut_doc::model::{TimedWord, WordLook, WordLooks, WordMotion, WordMotionKind};
    use unicode_segmentation::UnicodeSegmentation;
    const LIMIT: usize = 128;
    if !title.words.is_empty() || title.word_looks.is_some() {
        note("existing word timing kept instead of adding another text reveal");
        return;
    }
    let each = matches!(
        name,
        "typewriter" | "typing" | "type-writer" | "letter-by-letter"
    );
    let mut ranges = Vec::<(u32, u32)>::new();
    let mut pos = 0;
    for glyph in title.content.graphemes(true) {
        let from = pos;
        pos += glyph.chars().count() as u32;
        if glyph.trim().is_empty() {
            continue;
        }
        if !each
            && let Some(last) = ranges.last_mut()
            && last.1 == from
        {
            last.1 = pos;
        } else {
            if ranges.len() == LIMIT {
                note("text reveal over 128 steps kept as a static title");
                return;
            }
            ranges.push((from, pos));
        }
    }
    if ranges.is_empty() {
        return;
    }
    let time = |i| {
        let seconds = (offset as f64 + duration as f64 * (i as f64 / ranges.len() as f64))
            .clamp(0., visible as f64);
        seconds / corecut_doc::TICKS_PER_SECOND as f64
    };
    let motion = match name {
        "word-pop" | "pop-by-word" => Some(WordMotionKind::Pop),
        "bounce-by-word" => Some(WordMotionKind::Bounce),
        "word-fade" => Some(WordMotionKind::Fade),
        _ => None,
    };
    title.words = ranges
        .iter()
        .enumerate()
        .map(|(i, &(from, to))| TimedWord {
            from,
            to,
            start: time(i),
            end: time(i + 1),
            keyword: false,
        })
        .collect();
    title.word_looks = Some(Box::new(WordLooks {
        upcoming: WordLook {
            opacity: Some(0.),
            ..Default::default()
        },
        motion: motion.map(|kind| WordMotion {
            kind,
            seconds: (duration as f64 / corecut_doc::TICKS_PER_SECOND as f64 / ranges.len() as f64)
                .min(0.25),
        }),
        ..Default::default()
    }));
    note("text reveal uses editable, evenly spaced caption timing");
}

pub(super) fn apply_preset(
    item: &mut Item,
    a: &Value,
    len: TickLen,
    layer: &Layer<'_>,
    clip: &Clip<'_>,
    note: &mut impl FnMut(&str),
) {
    use corecut_core::motion::{Cycle, Move};
    use corecut_doc::model;
    let name = preset(a);
    let Some(span) = layer
        .at(len.get())
        .and_then(|v| v.checked_sub(layer.anchor))
        .and_then(|d| TickLen::new(d.min(layer.end - layer.anchor)))
    else {
        note("out-of-range animation timing");
        return;
    };
    if matches!(a["type"].as_str(), Some("loop" | "cycle")) {
        let repeat = match name.as_str() {
            "shake" | "shake-loop" => "jitter",
            "breathing" => "breathe",
            "blink" | "flash" => "flicker",
            "swing" => "sway",
            _ => &name,
        };
        let Some(cycle) = Cycle::parse(repeat) else {
            note("unsupported looping animation");
            return;
        };
        if item.picture.motion.repeat.is_some() {
            note("additional looping animation needs review");
            return;
        }
        item.picture.motion.repeat = Some(model::Loop {
            name: cycle.name().into(),
            lap: span,
            amount: 1.,
        });
        note("loop approximated by local motion");
        return;
    }
    let out = is_exit(a, &name);
    if !out
        && matches!(
            name.as_str(),
            "typewriter"
                | "typing"
                | "type-writer"
                | "letter-by-letter"
                | "word-by-word"
                | "word-pop"
                | "pop-by-word"
                | "bounce-by-word"
                | "word-fade"
        )
        && std::ptr::eq(layer, clip.leaf())
        && let Content::Title(title) = &mut item.content
    {
        let start = micros(a.get("start"))
            .filter(|&x| x > 0)
            .and_then(|x| layer.at(x))
            .filter(|&x| x < layer.end)
            .unwrap_or(layer.anchor)
            - clip.start;
        reveal_words(title, &name, start, span.get(), item.len.get(), note);
        if start > 0 {
            timed_fade(
                &mut item.picture,
                clip.start + start - 1,
                clip.start + start,
                clip,
                false,
            );
        }
        return;
    }
    let slug = match name.as_str() {
        "fade-in" | "fade-out" => "fade",
        "pop-up" | "pop-in" | "pop-out" | "bounce-in" => "pop",
        "zoom-1" => "zoom-in",
        "zoom-2" => "zoom-out",
        "float-up" | "rise-up" => "rise",
        "rotate" | "rotate-in" | "rotate-out" => "spin",
        "flip-horizontal" => "flip",
        "fall" | "drop-in" => "drop",
        other => other
            .strip_prefix("slide-in-")
            .or_else(|| other.strip_prefix("slide-out-"))
            .map_or(other, |dir| match dir {
                "left" => "slide-left",
                "right" => "slide-right",
                "up" => "slide-up",
                "down" => "slide-down",
                _ => other,
            }),
    };
    let Some(motion) = Move::parse(slug) else {
        note("unsupported material animation");
        return;
    };
    // Some drafts use zero as an exit sentinel. A positive start is a
    // genuine offset from the untrimmed layer, including nested retiming.
    let default_start = if out {
        layer.end - span.get()
    } else {
        layer.anchor
    };
    let start = micros(a.get("start"))
        .filter(|&v| v > 0)
        .and_then(|d| layer.at(d))
        .filter(|&v| v < layer.end && v.abs_diff(default_start) > 2 * 706)
        .unwrap_or(default_start);
    let end = start.saturating_add(span.get()).min(layer.end);
    if (!out && end <= clip.start) || (out && start >= clip.end) {
        return;
    }
    let slot = if out {
        &mut item.picture.motion.exit
    } else {
        &mut item.picture.motion.enter
    };
    if motion == Move::Fade
        && (slot.is_some()
            || (out && end != clip.end)
            || (!out && start != clip.start)
            || start < clip.start
            || end > clip.end)
    {
        timed_fade(&mut item.picture, start, end, clip, out);
        note("timed fade converted to editable opacity keys");
        return;
    }
    if slot.is_some() {
        note("additional entrance or exit animation needs review");
        return;
    }
    *slot = Some(model::Move {
        name: motion.name().into(),
        len: span.min(item.len),
    });
    note("material animation approximated by local motion");
}

fn inherit(p: &mut Picture, parent: Picture, aspect: f64) {
    // Aspect-normalized coordinates keep a rotation circular in pixel space.
    let x = product(&p.offset_x, &product(&parent.scale, &parent.stretch_x));
    let y = product(&p.offset_y, &product(&parent.scale, &parent.stretch_y));
    let x = product(&x, &Animated::fixed(if parent.flip_h { -1. } else { 1. }));
    let y = product(&y, &Animated::fixed(if parent.flip_v { -1. } else { 1. }));
    let turn = &parent.rotation;
    let dx = sum(
        &combine(&x, turn, |v, r| v * r.to_radians().cos()),
        &combine(&y, turn, |v, r| -v * r.to_radians().sin() / aspect),
    );
    let dy = sum(
        &combine(&y, turn, |v, r| v * r.to_radians().cos()),
        &combine(&x, turn, |v, r| v * r.to_radians().sin() * aspect),
    );
    p.offset_x = sum(&dx, &parent.offset_x);
    p.offset_y = sum(&dy, &parent.offset_y);
    p.rotation = sum(&p.rotation, turn);
    p.scale = product(&p.scale, &parent.scale);
    p.stretch_x = product(&p.stretch_x, &parent.stretch_x);
    p.stretch_y = product(&p.stretch_y, &parent.stretch_y);
    p.opacity = product(&p.opacity, &parent.opacity);
    p.flip_h ^= parent.flip_h;
    p.flip_v ^= parent.flip_v;
}

pub(super) fn apply(item: &mut Item, clip: &Clip<'_>, frame: &Frame, note: &mut impl FnMut(&str)) {
    let aspect = frame.width.get() as f64 / frame.height.get() as f64;
    for (depth, layer) in clip.layers.iter().rev().enumerate() {
        let s = layer.segment;
        let mut volume = Animated::fixed(s["volume"].as_f64().unwrap_or(1.).max(0.));
        let title = match &item.content {
            Content::Title(title) if depth == 0 => Some((title, aspect)),
            _ => None,
        };
        let picture = geometry(layer, clip, title, &mut volume, note);
        if depth == 0 {
            item.picture = picture;
        } else if clip.material.group != "audios" {
            inherit(&mut item.picture, picture, aspect);
        }
        item.sound.muted |= s["is_muted"].as_bool().unwrap_or(false);
        if s["is_tone_modify"] == true || s["preserve_pitch"] == false {
            item.sound.keep_pitch = false;
        }
        for fade in layer
            .refs
            .iter()
            .filter(|m| m.group == "audio_fades" && treatments::active(m.raw))
        {
            for (name, inward) in [("fade_in_duration", true), ("fade_out_duration", false)] {
                let Some(d) = micros(fade.raw.get(name))
                    .filter(|d| *d > 0)
                    .and_then(|d| layer.at(d))
                else {
                    continue;
                };
                let length = (d - layer.anchor).min(layer.end - layer.anchor);
                if length <= 0 {
                    continue;
                }
                if depth == 0 && layer.anchor == clip.start && layer.end == clip.end {
                    if inward {
                        item.sound.fade_in = TickDur::new(length);
                    } else {
                        item.sound.fade_out = TickDur::new(length);
                    }
                } else {
                    let (a, b, first, last) = if inward {
                        (layer.anchor, layer.anchor + length, 0., 1.)
                    } else {
                        (layer.end - length, layer.end, 1., 0.)
                    };
                    if clip.end <= a && !inward || clip.start >= b && inward {
                        continue;
                    }
                    let mut ramp = Curve {
                        value: 1.,
                        keys: vec![
                            Key::linear(Tick::new(a - clip.start), first),
                            Key::linear(Tick::new(b - clip.start), last),
                        ],
                    };
                    fit(&mut ramp, item.len.get());
                    volume = product(&volume, &ramp);
                }
            }
        }
        item.sound.volume = product(&item.sound.volume, &volume);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use corecut_doc::TICKS_PER_SECOND as SECOND;
    use serde_json::json;

    #[test]
    fn text_bounce_builds_around_the_authored_position_and_settles() {
        let edit = json!({
            "materials":{
                "texts":[{"id":"title","text":"Example","text_size":72}],
                "material_animations":[{"id":"entrance","animations":[
                    {"name":"Bounce Left","type":"in","duration":500_000}
                ]}]
            },
            "tracks":[{"type":"text","segments":[{
                "material_id":"title","extra_material_refs":["entrance"],
                "target_timerange":{"start":0,"duration":2_000_000},
                "clip":{"alpha":0.8,"transform":{"x":0.25}}
            }]}]
        });
        let result = import_draft(&Draft {
            name: "Text motion".into(),
            folder: ".".into(),
            timelines: vec![DraftTimeline {
                name: "Main".into(),
                edit,
            }],
        })
        .unwrap();
        let item = result.document.items.iter().next().unwrap().1;
        let p = &item.picture;
        let early = Tick::new(SECOND / 10);
        let settled = Tick::new(SECOND / 2);
        assert_eq!(sample(&p.opacity, Tick::ZERO), 0.);
        assert_eq!(sample(&p.opacity, early), 0.8);
        assert!((0.0..0.125).contains(&sample(&p.offset_x, early)));
        assert_eq!(sample(&p.scale, early), 1.04);
        assert_eq!(sample(&p.scale, settled), 1.);
        assert!(p.stretch_x.keys.is_empty());
        let [Entry::Known(mask)] = &item.masks[..] else {
            panic!("expected one editable reveal");
        };
        let corecut_doc::model::MaskSource::Shape { width, .. } = &mask.source else {
            panic!("expected a shape mask");
        };
        assert!((0.0..0.3).contains(&sample(width, early)));
        assert!(sample(width, settled) > 16. / 9.);
        assert_eq!(sample(&p.offset_x, settled), 0.125);
    }

    #[test]
    fn nested_captions_keep_their_visible_interval_and_both_exit_fades() {
        let caption = |start: i64| {
            json!({
                "material_id":"line", "visible":true, "clip":{"alpha":0.},
                "target_timerange":{"start":start,"duration":1_000_000},
                "extra_material_refs":["exit"]
            })
        };
        let mut opening = caption(0);
        opening["extra_material_refs"] = json!(["exit", "entrance", "matte"]);
        let mut hidden = caption(1_000_000);
        hidden["visible"] = json!(false);
        let mut keyed = caption(2_000_000);
        keyed["common_keyframes"] = json!([{"property_type":"KFTypeAlpha",
            "keyframe_list":[{"time_offset":0,"values":[0.4]}]}]);
        let mut transparent = caption(3_000_000);
        transparent["extra_material_refs"] = json!([]);
        let nested = json!({"tracks":[{"type":"text","segments":[
            opening, hidden, keyed, transparent, caption(4_000_000)
        ]}]});
        let edit = json!({
            "materials":{
                "texts":[{"id":"line","type":"subtitle","text":"Example",
                    "global_alpha":1.,"text_alpha":1.}],
                "common_mask":[{"id":"matte","resource_type":"circle",
                    "config":{"width":0.5,"height":0.5}}],
                "material_animations":[
                    {"id":"exit","animations":[{"name":"Fade Out","type":"out","duration":100_000}]},
                    {"id":"entrance","animations":[{"name":"Bounce Left","type":"in","duration":200_000}]}
                ],
                "drafts":[{"id":"compound","draft":nested}]
            },
            "tracks":[{"type":"video","segments":[{
                "material_id":"compound","clip":{"alpha":0.},
                "target_timerange":{"start":0,"duration":5_000_000},
                "common_keyframes":[{"property_type":"KFTypeAlpha","keyframe_list":[
                    {"time_offset":4_500_000,"values":[1.]},
                    {"time_offset":5_000_000,"values":[0.]}
                ]}]
            }]}]
        });
        let mut hidden_parent = edit.clone();
        hidden_parent["tracks"][0]["segments"][0]["visible"] = json!(false);
        let result = import_draft(&Draft {
            name: "Nested captions".into(),
            folder: ".".into(),
            timelines: vec![
                DraftTimeline {
                    name: "Main".into(),
                    edit,
                },
                DraftTimeline {
                    name: "Hidden".into(),
                    edit: hidden_parent,
                },
            ],
        })
        .unwrap();
        let doc = result.document;
        let (mut lines, hidden): (Vec<_>, Vec<_>) = doc
            .items
            .iter()
            .map(|(_, item)| item)
            .partition(|item| doc.lanes.get(item.lane).unwrap().sequence == doc.view.tabs[0]);
        assert_eq!(hidden.len(), 5);
        for line in hidden {
            assert_eq!(sample(&line.picture.opacity, Tick::new(SECOND / 4)), 0.);
        }
        lines.sort_by_key(|item| item.start);
        assert_eq!(lines.len(), 5, "{:?}", result.notes);
        let [Entry::Known(mask)] = &lines[0].masks[..] else {
            panic!("the reveal must not be added to the authored matte")
        };
        assert!(matches!(
            mask.source,
            corecut_doc::model::MaskSource::Shape {
                shape: corecut_doc::model::MaskShape::Circle,
                ..
            }
        ));
        assert_eq!(sample(&lines[0].picture.opacity, Tick::ZERO), 0.);
        for (line, opacity) in lines.iter().zip([1., 0., 0.4, 0., 1.]) {
            assert_eq!(
                sample(&line.picture.opacity, Tick::new(SECOND / 4)),
                opacity
            );
        }
        let last = &lines[4].picture;
        assert_eq!(sample(&last.opacity, Tick::new(SECOND * 3 / 4)), 0.5);
        assert_eq!(sample(&last.opacity, Tick::new(SECOND)), 0.);
        assert_eq!(last.motion.exit.as_ref().unwrap().len.get(), SECOND / 10);
    }
}
