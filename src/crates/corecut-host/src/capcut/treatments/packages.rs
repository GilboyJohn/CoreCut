// SPDX-License-Identifier: AGPL-3.0-or-later

//! Translate draft labels and slider positions into the installed catalogue.
//! No draft-provided code, package directory or network resource is consulted.

use super::*;
use corecut_effects::{Package, ParamType, catalogue::INTENSITY};

pub(in crate::capcut) fn active(raw: &Value) -> bool {
    ["enabled", "visible", "enable"]
        .into_iter()
        .all(|key| source_grade::enabled(raw, key))
}

// A draft can carry inactive rows on every clip. Require an explicit
// opt-in. A whole-clip processor must never spill into untreated audio.
pub(super) fn audio_control(
    group: &str,
    raw: &Value,
    layer: &Layer<'_>,
    clip: &Clip<'_>,
    note: &mut impl FnMut(&str),
) -> Option<(&'static str, Option<f64>)> {
    if !raw
        .get("enable")
        .or_else(|| raw.get("enabled"))
        .is_some_and(|v| v == true || v == 1)
    {
        return None;
    }
    let range = &raw["time_range"];
    if !range.is_null() {
        let start = micros(range.get("start")).unwrap_or_default();
        let end = micros(range.get("duration")).and_then(|duration| start.checked_add(duration));
        let covers = layer
            .source_at(clip.start)
            .zip(layer.source_at(clip.end))
            .zip(end)
            .is_some_and(|((left, right), end)| {
                let tolerance = corecut_doc::TICKS_PER_SECOND / 1_000_000;
                start <= left.saturating_add(tolerance) && end >= right.saturating_sub(tolerance)
            });
        if !covers {
            note("partial voice or loudness processing needs manual review");
            return None;
        }
    }
    let (package, target) = if group == "loudnesses" {
        let Some(db) = raw["target_loudness"]
            .as_f64()
            .filter(|db| (-30.0..=-12.0).contains(db))
        else {
            note("loudness target outside the local range");
            return None;
        };
        ("corecut.loudness", Some(db))
    } else {
        // An ambient sound level is not the strength of a noise filter.
        // Keep the local default rather than interpreting a cache path.
        note("Enhance Voice approximates vocal processing without the source ambience mix");
        ("corecut.enhance-voice", None)
    };
    if !Catalogue::builtin()
        .get(package)
        .is_some_and(|p| p.kind() == Kind::Audio)
    {
        note("unavailable local audio processor");
        return None;
    }
    Some((package, target))
}

// Stable catalogue identities from local drafts. A material's "id" is
// project-specific and must never participate in this lookup.
fn has_resource(raw: &Value, expected: u64) -> bool {
    ["resource_id", "effect_id"].into_iter().any(|key| {
        let id = &raw[key];
        id.as_u64()
            .or_else(|| id.as_str().filter(|s| s.len() <= 20)?.parse::<u64>().ok())
            == Some(expected)
    })
}

fn normalized(s: &str) -> String {
    s.split(|c: char| c.is_whitespace() || matches!(c, '-' | '_'))
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn names(raw: &Value) -> impl Iterator<Item = &str> {
    ["name", "effect_name", "resource_name", "report_name"]
        .into_iter()
        .filter_map(|key| raw[key].as_str())
        .filter(|label| label.len() > 128 || !label.trim().is_empty())
}

pub(super) fn blend(raw: &Value) -> Option<Blend> {
    if has_resource(raw, 6_758_325_170_760_323_597) {
        return Some(Blend::Screen);
    }
    if raw["type"]
        .as_str()
        .is_some_and(|s| !matches!(s, "" | "mix_mode"))
    {
        return None;
    }
    let label = names(raw).next().filter(|s| s.len() <= 128)?;
    match normalized(label).as_str() {
        "normal" => Some(Blend::Normal),
        "screen" => Some(Blend::Screen),
        "multiply" => Some(Blend::Multiply),
        "add" | "linear dodge" | "linear dodge (add)" => Some(Blend::Add),
        "lighten" => Some(Blend::Lighten),
        "darken" => Some(Blend::Darken),
        _ => None,
    }
}

type Setting = (&'static str, f64);

// Use complete names only. In particular a transition named "Flash" is
// different from the single-input video effect by the same name.
fn alias(kind: Kind, label: &str) -> (&str, Option<Setting>) {
    if kind == Kind::Transition {
        if let Some((name @ ("slide" | "push" | "wipe" | "linear wipe"), direction)) =
            label.rsplit_once(' ')
        {
            let wipe = matches!(name, "wipe" | "linear wipe");
            // Wipe stores the starting edge. Slide and Push store motion.
            let value = match (direction, wipe) {
                ("left", false) | ("right", true) => 0.,
                ("right", false) | ("left", true) => 1.,
                ("up", false) | ("down", true) => 2.,
                ("down", false) | ("up", true) => 3.,
                _ => return (label, None),
            };
            return (
                if wipe { "linear wipe" } else { name },
                Some(("direction", value)),
            );
        }
        match label {
            "zoom in" => return ("zoom", Some(("direction", 0.))),
            "zoom out" => return ("zoom", Some(("direction", 1.))),
            "circle wipe" => return ("shape wipe", Some(("shape", 0.))),
            "heart wipe" => return ("shape wipe", Some(("shape", 1.))),
            "star wipe" => return ("shape wipe", Some(("shape", 2.))),
            _ => {}
        }
    }
    let canonical = match (kind, label) {
        (Kind::Transition, "balloon party") => "party rise",
        (Kind::Transition, "balloon wipe") => "rising balloons",
        (Kind::Transition, "crossfade" | "cross fade" | "cross dissolve" | "mix") => "dissolve",
        (Kind::Transition, "black fade" | "fade to black" | "dip to black") => "fade black",
        (Kind::Transition, "white fade" | "fade to white" | "dip to white") => "fade white",
        (Kind::Transition, "blur" | "blur fade" | "blur mix") => "blur dissolve",
        (Kind::Transition, "wipe") => "linear wipe",
        (Kind::Transition, "page turn" | "page flip") => "page curl",
        (Kind::Transition, "pixelate" | "pixel dissolve") => "mosaic",
        (Kind::Transition, "white flash") => "flash transition",
        (Kind::Transition, "film dissolve") => "dissolve",
        (Kind::Transition, "whip") => "whip pan",
        (
            Kind::Filter,
            "black and white" | "black & white" | "b&w" | "b & w" | "grayscale" | "greyscale"
            | "monochrome",
        ) => "mono",
        (Kind::Filter, "teal and orange") => "teal & orange",
        (Kind::Effect, "blur" | "gaussian" | "box blur") => "gaussian blur",
        (Kind::Effect, "mosaic" | "pixelation" | "pixel blur") => "pixelate",
        (Kind::Effect, "camera shake" | "shake camera") => "shake",
        (Kind::Effect, "film noise" | "grain") => "film grain",
        (Kind::Effect, "rgb split" | "chromatic dispersion") => "chromatic aberration",
        (Kind::Effect, "fish eye" | "fisheye lens") => "fisheye",
        (Kind::Effect, "scanlines") => "scan lines",
        (Kind::Audio, "reduce noise" | "denoise" | "noise suppression") => "noise reduction",
        (Kind::Audio, "voice enhancement" | "vocal enhancement") => "enhance voice",
        (Kind::Audio, "loudness normalization" | "normalize volume") => "normalize loudness",
        (Kind::Audio, "phone" | "phone call") => "telephone",
        (Kind::Audio, "lofi") => "lo fi",
        _ => label,
    };
    (canonical, None)
}

fn resolve(raw: &Value, kind: Kind) -> Option<(&'static Package, Option<Setting>)> {
    if !active(raw) || raw["type"] == "mix_mode" || raw["is_ai_transition"] == true {
        return None;
    }
    let catalogue = Catalogue::builtin();
    let find = |id: &str| catalogue.get(id).filter(|p| p.kind() == kind);
    let known = match kind {
        Kind::Transition if has_resource(raw, 7_613_408_063_109_827_848) => {
            Some("corecut.party-rise")
        }
        Kind::Effect if has_resource(raw, 7_399_464_929_830_423_813) => {
            Some("corecut.gaussian-blur")
        }
        _ => None,
    };
    if let Some(id) = known {
        return find(id).map(|package| (package, None));
    }
    let mut labels = names(raw).peekable();
    // A type is only a fallback for an unnamed treatment. An unknown
    // branded filter must not become a generic filter by accident.
    let fallback = raw["type"].as_str().filter(|_| labels.peek().is_none());
    for label in labels.chain(fallback).filter(|s| s.len() <= 128) {
        let folded = normalized(label);
        let (name, setting) = alias(kind, folded.strip_prefix("corecut.").unwrap_or(&folded));
        let slug = name.replace(' ', "-");
        if let Some(package) = find(&format!("corecut.{slug}"))
            .or_else(|| find(&slug))
            .or_else(|| {
                catalogue
                    .packages()
                    .find(|p| p.kind() == kind && normalized(&p.manifest.effect.name) == name)
            })
        {
            return Some((package, setting));
        }
    }
    // Accept fully qualified local IDs too, never source paths or URLs.
    ["effect_id", "resource_id"]
        .into_iter()
        .filter_map(|k| raw[k].as_str())
        .filter(|id| id.len() <= 128 && id.starts_with("corecut."))
        .find_map(find)
        .map(|p| (p, None))
}

pub(in crate::capcut) fn match_package(raw: &Value, kind: Kind) -> Option<&'static str> {
    resolve(raw, kind).map(|(package, _)| package.id())
}

// The source stores normalized slider positions. Only copy controls
// declared by the target package. Numeric enum positions and packed
// colours are not portable between renderers.
fn control(package: &Package, param: &Value, single: bool) -> Option<(String, f64)> {
    let key = param["name"].as_str().unwrap_or_default();
    if key.len() > 128 {
        return None;
    }
    let key = key.trim().to_ascii_lowercase();
    let key = [
        "effects_adjust_",
        "effect_adjust_",
        "transition_adjust_",
        "transitions_adjust_",
    ]
    .iter()
    .find_map(|prefix| key.strip_prefix(prefix))
    .unwrap_or(&key);
    let key = match (package.id(), key) {
        (_, "intensity" | "strength") if package.kind() == Kind::Filter => {
            let v = param["value"].as_f64()?;
            return (0.0..=1.0)
                .contains(&v)
                .then(|| (INTENSITY.into(), v * 100.));
        }
        ("corecut.gaussian-blur", "blur" | "strength" | "intensity") => "radius",
        ("corecut.gaussian-blur", "") if single => "radius",
        ("corecut.pixelate", "pixel" | "pixel_size" | "mosaic") => "size",
        ("corecut.shake", "range" | "amplitude") => "amount",
        (_, "intensity" | "strength") if package.manifest.param(key).is_none() => package
            .manifest
            .effect
            .intensity
            .as_deref()
            .unwrap_or("amount"),
        _ => key,
    };
    let slider = package.manifest.param(key)?;
    if slider.kind == ParamType::Enum {
        let label = param["value_str"].as_str().filter(|s| s.len() <= 128)?;
        let index = slider
            .labels
            .iter()
            .position(|s| s.eq_ignore_ascii_case(label.trim()))?;
        return Some((slider.key.clone(), *slider.values.get(index)?));
    }
    let n = param["value"].as_f64()?;
    if !matches!(slider.kind, ParamType::Float | ParamType::Int)
        || n > 1.
        || n < if slider.min < 0. { -1. } else { 0. }
    {
        return None;
    }
    let value = if package.id() == "corecut.gaussian-blur" && key == "radius" {
        (n * slider.max).round().max(slider.min)
    } else {
        let v = if slider.min < 0. {
            n * if n < 0. { -slider.min } else { slider.max }
        } else {
            slider.min + n * (slider.max - slider.min)
        };
        if slider.kind == ParamType::Int {
            v.round()
        } else {
            v
        }
    };
    Some((slider.key.clone(), value))
}

pub(in crate::capcut) fn effect(
    id: EffectId,
    raw: &Value,
    package: &str,
    note: &mut impl FnMut(&str),
) -> Effect {
    let mut fx = Effect::new(id, package);
    let Some(local) = Catalogue::builtin().get(package) else {
        return fx;
    };
    if local.kind() == Kind::Transition
        && let Some((_, Some((key, value)))) = resolve(raw, Kind::Transition)
    {
        fx.params.insert(key.into(), Animated::fixed(Some(value)));
    }
    if local.kind() == Kind::Filter
        && let Some(intensity) = raw["intensity"].as_f64().or_else(|| raw["value"].as_f64())
        && (0.0..=1.0).contains(&intensity)
    {
        fx.params
            .insert(INTENSITY.into(), Animated::fixed(Some(100. * intensity)));
    }
    if let Some(params) = raw["adjust_params"].as_array() {
        let mut skipped = params.len() > 32;
        for p in params.iter().take(32) {
            if let Some((key, value)) = control(local, p, params.len() == 1) {
                fx.params.insert(key, Animated::fixed(Some(value)));
            } else {
                skipped = true;
            }
        }
        if skipped {
            note("unsupported effect controls were left at local defaults");
        }
    }
    if raw["common_keyframes"]
        .as_array()
        .is_some_and(|v| !v.is_empty())
    {
        note("effect control animation may need manual keyframes");
    }
    fx
}
