// SPDX-License-Identifier: AGPL-3.0-or-later

//! Resolve compounds before creating any document rows. A clip borrows the
//! material table of the edit that owns it, falling back to its ancestors.
//! References may repeat. Only the current branch participates in cycle checks.

use super::*;
use corecut_doc::model::Speed;
use corecut_doc::{Rate, Snap, TICKS_PER_SECOND};
use std::collections::BTreeMap;
use std::rc::Rc;

const DEPTH: usize = 24;
const MAX_SEGMENTS: usize = 50_000;
const MAX_WORK: usize = 2_000_000;
const ROUNDING: i64 = (TICKS_PER_SECOND + 999_999) / 1_000_000;
const LIMIT: i64 = corecut_doc::model::TICK_LIMIT;

// A small source can reference the same large table or title many times.
// Charge expanded work before allocating the corresponding document rows.
#[derive(Default)]
pub(super) struct Budget {
    visits: usize,
    pub unresolved: usize,
    lanes: usize,
    work: usize,
    bytes: usize,
}

impl Budget {
    fn spend(&mut self, cost: usize) -> Result<(), String> {
        self.work = self.work.saturating_add(cost);
        if self.work > MAX_WORK {
            return Err("Draft compound expansion exceeds the supported size.".into());
        }
        Ok(())
    }

    fn placement(&mut self, layers: &[Rc<Layer<'_>>], main: Material<'_>) -> Result<(), String> {
        for (i, l) in layers.iter().rev().enumerate() {
            let curves = l.segment["common_keyframes"]
                .as_array()
                .map_or(&[][..], Vec::as_slice);
            if curves.len() > 256 {
                return Err("Too many automation curves on one clip.".into());
            }
            let points = curves
                .iter()
                .map(|c| 1 + c["keyframe_list"].as_array().map_or(0, Vec::len))
                .sum::<usize>();
            self.spend(points + l.refs.len())?;
            for m in l.refs.iter().copied().chain((i == 0).then_some(main)) {
                let count = if matches!(m.group, "common_mask" | "masks") {
                    1
                } else {
                    m.raw["effect_mask"].as_array().map_or(0, Vec::len)
                };
                self.spend(count.saturating_mul(points + 1))?;
                self.spend(m.raw["animations"].as_array().map_or(0, Vec::len))?;
                self.spend(m.raw["adjust_params"].as_array().map_or(0, Vec::len))?;
                for key in [
                    "content",
                    "text",
                    "path",
                    "file_Path",
                    "local_path",
                    "file_path",
                    "font_name",
                    "font_title",
                    "name",
                    "effect_name",
                    "resource_name",
                    "report_name",
                ] {
                    self.bytes = self
                        .bytes
                        .saturating_add(m.raw[key].as_str().map_or(0, str::len));
                }
                if self.bytes > 64 * 1024 * 1024 {
                    return Err("Expanded draft material text is too large.".into());
                }
            }
        }
        Ok(())
    }
}

#[derive(Clone, Copy)]
pub(super) struct Material<'a> {
    pub group: &'a str,
    pub raw: &'a Value,
}

impl Material<'_> {
    pub fn kind(self) -> Option<Kind> {
        match self.group {
            "effects" | "filters" => Some(Kind::Filter),
            "video_effects" | "adjustments" => Some(Kind::Effect),
            "transitions" => Some(Kind::Transition),
            "audio_effects" => Some(Kind::Audio),
            _ => None,
        }
    }
}

fn integer(input: &Value) -> Option<i64> {
    input
        .as_i64()
        .or_else(|| input.as_f64().map(|v| v.round() as i64))
}

pub(super) fn ticks(us: i64, rate: Rate) -> Option<i64> {
    let value = rounded(us, TICKS_PER_SECOND, 1_000_000)?;
    if !(-LIMIT..=LIMIT).contains(&value) {
        return None;
    }
    // A microsecond timestamp written by the editor may fall just short
    // of a whole frame. Do not quantize genuine sub-frame audio edits.
    let frame = rate.snap(Tick::new(value), Snap::Nearest)?.get();
    Some(if frame.abs_diff(value) <= ROUNDING as u64 {
        frame
    } else {
        value
    })
}

fn rounded(value: i64, num: i64, den: i64) -> Option<i64> {
    let n = i128::from(value) * i128::from(num);
    let d = i128::from(den);
    (d > 0).then(|| (n + d / 2).div_euclid(d))?.try_into().ok()
}

fn speed(num: i64, den: i64, note: &mut impl FnMut(&str)) -> Option<Speed> {
    if num <= 0 || den <= 0 {
        return None;
    }
    let (mut a, mut b) = (num, den);
    while b > 0 {
        (a, b) = (b, a % b);
    }
    if let (Ok(n), Ok(d)) = ((num / a).try_into(), (den / a).try_into()) {
        return Speed::new(n, d).filter(|s| s.is_allowed());
    }
    note("rates too precise for the editor were rounded");
    commands::speed_from_decimal(num as f64 / den as f64)
}

fn compose(a: Speed, b: Speed, note: &mut impl FnMut(&str)) -> Option<Speed> {
    speed(
        i64::from(a.num()) * i64::from(b.num()),
        i64::from(a.den()).checked_mul(i64::from(b.den()))?,
        note,
    )
}

pub(super) struct Layer<'a> {
    pub segment: &'a Value,
    pub refs: Vec<Material<'a>>,
    pub missing_refs: bool,
    pub rate: Rate,
    // Absolute tick of the untrimmed target start on the top-level edit.
    pub anchor: i64,
    pub end: i64,
    pub source: i64,
    pub source_end: Option<i64>,
    pub pace: Speed,
    pub tempo: Speed,
}

impl Layer<'_> {
    pub fn at(&self, offset: i64) -> Option<i64> {
        self.anchor.checked_add(rounded(
            offset,
            i64::from(self.tempo.den()),
            i64::from(self.tempo.num()),
        )?)
    }

    pub fn from_source(&self, at: i64) -> Option<i64> {
        if at.abs_diff(self.source) <= ROUNDING as u64 {
            return Some(self.anchor);
        }
        if self
            .source_end
            .is_some_and(|end| end.abs_diff(at) <= ROUNDING as u64)
        {
            return Some(self.end);
        }
        self.anchor.checked_add(rounded(
            at.checked_sub(self.source)?,
            i64::from(self.pace.den()),
            i64::from(self.pace.num()),
        )?)
    }

    pub fn source_at(&self, at: i64) -> Option<i64> {
        self.source.checked_add(rounded(
            at.checked_sub(self.anchor)?,
            i64::from(self.pace.num()),
            i64::from(self.pace.den()),
        )?)
    }

    pub fn required(&self, start: i64, len: i64) -> Option<i64> {
        let span =
            -corecut_doc::rescale(-len, i64::from(self.pace.num()), i64::from(self.pace.den()))?;
        self.source_at(start)?
            .checked_add(span)
            .filter(|n| *n <= LIMIT)
    }
}

pub(super) struct Clip<'a> {
    pub start: i64,
    pub end: i64,
    pub layers: Vec<Rc<Layer<'a>>>,
    pub material: Material<'a>,
}
impl<'a> Clip<'a> {
    pub fn leaf(&self) -> &Layer<'a> {
        self.layers.last().expect("a leaf has a segment")
    }
}

type Table<'a> = HashMap<&'a str, Material<'a>>;
type Order = (bool, Vec<usize>);

#[derive(Default)]
struct Walk<'a> {
    path: Vec<&'a Value>,
    tables: HashMap<*const Value, Table<'a>>,
    stack: Vec<Rc<Layer<'a>>>,
    track: Vec<usize>,
    result: BTreeMap<Order, Vec<Clip<'a>>>,
}

fn layer<'a>(
    s: &'a Value,
    rate: Rate,
    parent: Option<&Layer<'_>>,
    note: &mut impl FnMut(&str),
) -> Option<Layer<'a>> {
    let target = &s["target_timerange"];
    let start = integer(&target["start"])?;
    let duration = integer(&target["duration"]).filter(|n| *n > 0)?;
    // Convert endpoints once. Rounding a duration separately can make a
    // cut overlap its successor and cause the whole item to be rejected.
    let endpoint = |us| {
        let t = ticks(us, rate)?;
        match parent {
            None => Some(t),
            Some(p) => p.from_source(t),
        }
        .filter(|x| (-LIMIT..=LIMIT).contains(x))
    };
    let anchor = endpoint(start)?;
    let end = endpoint(start.checked_add(duration)?)?;
    if end <= anchor {
        return None;
    }
    let trim = &s["source_timerange"];
    let source_us = integer(&trim["start"]).unwrap_or_default();
    let source = ticks(source_us, rate)?.max(0);
    let span = integer(&trim["duration"]).filter(|v| *v > 0);
    let source_end = span.and_then(|n| ticks(source_us.checked_add(n)?, rate));
    let declared = s["speed"].as_f64();
    let retimed = declared.is_some_and(|v| v != 1.0)
        || (declared.is_none() && span.is_some_and(|n| n.abs_diff(duration) > 2));
    let ratio = if retimed {
        match span {
            Some(n) => speed(n, duration, note)?,
            None => commands::speed_from_decimal(declared?)?,
        }
    } else {
        Speed::NORMAL
    };
    let tempo = parent.map_or(Speed::NORMAL, |p| p.pace);
    let pace = compose(tempo, ratio, note)?;
    if s["reverse"].as_bool() == Some(true) || declared.is_some_and(|n| n < 0.0) {
        note("reverse playback approximated with forward media");
    }
    Some(Layer {
        segment: s,
        refs: Vec::new(),
        missing_refs: false,
        rate,
        anchor,
        end,
        source,
        source_end,
        tempo,
        pace,
    })
}

impl<'a> Walk<'a> {
    fn lookup(&self, id: &str) -> Option<Material<'a>> {
        self.path.iter().rev().find_map(|edit| {
            self.tables
                .get(&std::ptr::from_ref(*edit))?
                .get(id)
                .copied()
        })
    }

    fn edit(
        &mut self,
        edit: &'a Value,
        rate: Rate,
        window: std::ops::Range<i64>,
        budget: &mut Budget,
        note: &mut impl FnMut(&str),
    ) -> Result<(), String> {
        if self.path.len() >= DEPTH || self.path.iter().any(|e| std::ptr::eq(*e, edit)) {
            budget.unresolved += 1;
            note("cyclic or excessively deep compound clips were skipped");
            return Ok(());
        }
        let rate = edit["fps"]
            .as_f64()
            .and_then(|f| Rate::from_decimal(f).ok())
            .unwrap_or(rate);
        self.path.push(edit);
        self.tables
            .entry(std::ptr::from_ref(edit))
            .or_insert_with(|| {
                let mut index = Table::new();
                for (group, entries) in edit["materials"].as_object().into_iter().flatten() {
                    for raw in entries.as_array().into_iter().flatten() {
                        if let Some(id) = raw["id"].as_str().filter(|s| !s.is_empty()) {
                            index.insert(id, Material { group, raw });
                        }
                    }
                }
                index
            });
        budget.spend(edit["tracks"].as_array().map_or(0, Vec::len))?;
        for (i, track) in edit["tracks"].as_array().into_iter().flatten().enumerate() {
            self.track.push(i);
            for s in track["segments"].as_array().into_iter().flatten() {
                budget.visits += 1;
                if budget.visits > MAX_SEGMENTS {
                    return Err("Draft compound expansion exceeds the supported size.".into());
                }
                let Some(mut layer) = layer(s, rate, self.stack.last().map(Rc::as_ref), note)
                else {
                    budget.unresolved += 1;
                    note("invalid clip timing or unsupported playback rate");
                    continue;
                };
                let start = layer.anchor.max(window.start);
                let end = layer.end.min(window.end);
                if start >= end {
                    continue;
                }
                let material = s["material_id"].as_str().and_then(|id| self.lookup(id));
                budget.spend(s["extra_material_refs"].as_array().map_or(0, Vec::len))?;
                // Treat repeated links to the same row as one attachment.
                // Different IDs with the same preset may be intentional stacks.
                let mut seen = HashSet::new();
                for link in s["extra_material_refs"].as_array().into_iter().flatten() {
                    let id = link
                        .as_str()
                        .or_else(|| link["material_id"].as_str())
                        .or_else(|| link["id"].as_str());
                    let Some(id) = id.filter(|id| !id.is_empty()) else {
                        layer.missing_refs |= !link.is_null() && link != "";
                        continue;
                    };
                    if !seen.insert(id) {
                        continue;
                    }
                    if let Some(m) = self.lookup(id) {
                        layer.refs.push(m);
                    } else {
                        layer.missing_refs = true;
                    }
                }
                let child = layer.refs.iter().copied().chain(material).find_map(|m| {
                    let d = &m.raw["draft"];
                    d["tracks"].is_array().then_some(d)
                });
                self.stack.push(Rc::new(layer));
                if let Some(child) = child {
                    note(
                        "compound clips expanded into editable tracks; check group blending and motion",
                    );
                    self.edit(child, rate, start..end, budget, note)?;
                } else if let Some(material) = material {
                    let audio = track["type"] == "audio" || material.group == "audios";
                    budget.placement(&self.stack, material)?;
                    let order = (!audio, self.track.clone());
                    self.result.entry(order).or_default().push(Clip {
                        start,
                        end,
                        layers: self.stack.clone(),
                        material,
                    });
                } else {
                    budget.unresolved += 1;
                    note("missing material or unresolved compound clip");
                }
                self.stack.pop();
            }
            self.track.pop();
        }
        self.path.pop();
        Ok(())
    }
}

pub(super) fn tracks<'a>(
    edit: &'a Value,
    rate: Rate,
    budget: &mut Budget,
    note: &mut impl FnMut(&str),
) -> Result<Vec<Vec<Clip<'a>>>, String> {
    let mut walk = Walk::default();
    walk.edit(edit, rate, 0..LIMIT, budget, note)?;
    let mut tracks = Vec::new();
    // Keep child stacking local to the parent's lane. Only genuine
    // overlaps need an additional lane, never an arbitrarily shorter cut.
    for mut clips in walk.result.into_values() {
        clips.sort_by_key(|c| c.start);
        let mut lanes: Vec<Vec<Clip>> = Vec::new();
        for c in clips {
            if let Some(lane) = lanes
                .iter_mut()
                .find(|v| v.last().is_none_or(|p| p.end <= c.start))
            {
                lane.push(c);
            } else {
                if !lanes.is_empty() {
                    note("overlapping segments moved to adjacent tracks");
                }
                budget.lanes += 1;
                if budget.lanes > 2048 {
                    return Err("Draft contains too many simultaneous layers.".into());
                }
                lanes.push(vec![c]);
            }
        }
        tracks.extend(lanes);
    }
    Ok(tracks)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn empty_tracks_and_repeated_payloads_count_across_tabs() {
        let empty = json!({"tracks":[{"segments":[]}]});
        let mut budget = Budget {
            work: MAX_WORK - 1,
            ..Default::default()
        };
        assert!(tracks(&empty, Rate::FPS_30, &mut budget, &mut |_| {}).is_ok());
        assert!(tracks(&empty, Rate::FPS_30, &mut budget, &mut |_| {}).is_err());
        let title = json!({"materials":{"texts":[{"id":"title","text":"A","font_title":"Regular"}]},"tracks":[{"segments":[
            {"material_id":"title","target_timerange":{"start":0,"duration":1_000_000}}
        ]}]});
        let mut budget = Budget {
            bytes: 64 * 1024 * 1024 - 8,
            ..Default::default()
        };
        assert!(tracks(&title, Rate::FPS_30, &mut budget, &mut |_| {}).is_ok());
        assert!(tracks(&title, Rate::FPS_30, &mut budget, &mut |_| {}).is_err());
    }
}
