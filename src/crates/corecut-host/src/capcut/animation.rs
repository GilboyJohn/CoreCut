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

fn combine(a: &Curve, b: &Curve, op: impl Fn(f64, f64) -> f64) -> Curve {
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

fn product(a: &Curve, b: &Curve) -> Curve {
    combine(a, b, |x, y| x * y)
}
fn sum(a: &Curve, b: &Curve) -> Curve {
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

fn geometry(
    layer: &Layer<'_>,
    clip: &Clip<'_>,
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
    // A horizontal bounce is not a constant-speed slide. Preserve the
    // underlying position animation, including inside a trimmed compound.
    // These are editable offsets in frame units, not package resources.
    if let Some(a) = layer
        .refs
        .iter()
        .filter(|m| m.group == "material_animations")
        .flat_map(|m| m.raw["animations"].as_array().into_iter().flatten())
        .find(|a| is_bounce(a))
        && let Some(duration) = micros(a.get("duration")).filter(|n| *n > 0)
    {
        let direction = if a["name"] == "Bounce Left" {
            1.0
        } else {
            -1.0
        };
        let start = micros(a.get("start")).unwrap_or(0).max(0);
        let mut offset = Curve::fixed(0.);
        for (percent, x) in [
            (0, 1.),
            (22, 0.33),
            (45, -0.055),
            (62, 0.025),
            (81, -0.009),
            (100, 0.),
        ] {
            let Some(at) = corecut_doc::rescale(duration, percent, 100)
                .and_then(|delta| start.checked_add(delta))
                .and_then(|t| layer.at(t))
                .map(|t| t.min(layer.end) - clip.start)
            else {
                continue;
            };
            let key = Key::linear(Tick::new(at), x * direction);
            if let Some(last) = offset.keys.last_mut().filter(|k| k.at == key.at) {
                *last = key;
            } else {
                offset.keys.push(key);
            }
        }
        fit(&mut offset, clip.end - clip.start);
        p.offset_x = sum(&p.offset_x, &offset);
        note("bounce entrance converted to editable local position keys");
    }
    if s["visible"] == false {
        p.opacity = Animated::fixed(0.);
        note("hidden pictures imported with zero opacity");
    }
    p
}

pub(super) fn is_bounce(raw: &Value) -> bool {
    matches!(raw["name"].as_str(), Some("Bounce Left" | "Bounce Right")) && raw["type"] != "out"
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
    for (depth, layer) in clip.layers.iter().rev().enumerate() {
        let s = layer.segment;
        let mut volume = Animated::fixed(s["volume"].as_f64().unwrap_or(1.).max(0.));
        let picture = geometry(layer, clip, &mut volume, note);
        if depth == 0 {
            item.picture = picture;
        } else if clip.material.group != "audios" {
            inherit(
                &mut item.picture,
                picture,
                frame.width.get() as f64 / frame.height.get() as f64,
            );
        }
        item.sound.muted |= s["is_muted"].as_bool().unwrap_or(false);
        for fade in layer.refs.iter().filter(|m| m.group == "audio_fades") {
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
