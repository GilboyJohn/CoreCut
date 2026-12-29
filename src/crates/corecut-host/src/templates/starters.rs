// SPDX-License-Identifier: AGPL-3.0-or-later
//! Original recipes, materialised as normal editable items. No starter can
//! name a path to load. Only the selected slot fills can provide source files.
use super::*;
use crate::capcut::presets::Label;
use corecut_doc::model::{
    Animated, Content, Crop, CutIn, Effect, Entry, Item, ItemId, Key, LaneId, MediaCut, MediaKind,
    SequenceId, Title,
};
use corecut_doc::{RawId, TICKS_PER_SECOND, Tick, TickLen, TypedId, Writer};
use std::collections::{BTreeMap, HashMap};
use std::sync::OnceLock;

#[cfg(test)]
mod tests;

pub(super) const PREFIX: &str = "corecut:starter:";

#[derive(Deserialize)]
struct Catalog {
    looks: BTreeMap<String, [f64; 5]>,
    templates: Vec<Recipe>,
}
#[derive(Deserialize)]
struct Recipe {
    name: String,
    art: Vec<usize>,
    seconds: f64,
    #[serde(default)]
    durations: Vec<f64>,
    #[serde(default)]
    cuts: Vec<ShotChange>,
    ratio: String,
    transition: String,
    look: String,
    zoom: f64,
    sat: Option<f64>,
    title: Option<String>,
    y: Option<f64>,
    font: Option<String>,
    #[serde(default)]
    grid: bool,
}
// Ordered changes after the opening shot. Titles follow a shot, not a
// wall-clock time, so a short source cannot shift them onto the next one.
#[derive(Deserialize)]
struct ShotChange {
    transition: String,
    zoom: f64,
    text: Option<String>,
}
impl Recipe {
    fn duration(&self, i: usize) -> f64 {
        self.durations.get(i).copied().unwrap_or(self.seconds)
    }
    fn cut(&self, i: usize) -> Option<&ShotChange> {
        self.cuts.get(i.checked_sub(1)?)
    }
}
struct Starter {
    recipe: Recipe,
    levels: [f64; 5],
    labels: Vec<Label>,
}

fn catalogue() -> &'static [Starter] {
    static ALL: OnceLock<Vec<Starter>> = OnceLock::new();
    ALL.get_or_init(|| {
        let Catalog { looks, templates } =
            serde_json::from_str(include_str!("catalog.json")).expect("static catalogue");
        let mut all = Vec::new();
        for recipe in templates {
            let labels = if recipe.title.is_some() {
                vec![Label {
                    start: 0,
                    end: ticks(recipe.duration(0)),
                    x: 0.,
                    y: recipe.y.unwrap_or(50.) / 100. - 0.5,
                    size: 0.08,
                }]
            } else {
                Vec::new()
            };
            let mut levels = looks[&recipe.look];
            if let Some(sat) = recipe.sat {
                levels[2] = sat;
            }
            all.push(Starter {
                levels,
                recipe,
                labels,
            });
        }
        for (name, levels) in looks {
            let recipe = single(format!("Look · {name}"), "16:9", 5.);
            all.push(Starter {
                recipe,
                levels,
                labels: vec![],
            });
        }
        all
    })
}
fn personal() -> &'static [Starter] {
    static PERSONAL: OnceLock<Vec<Starter>> = OnceLock::new();
    PERSONAL.get_or_init(|| {
        crate::capcut::presets::personal()
            .into_iter()
            .enumerate()
            .map(|(i, layout)| {
                let mut recipe = single(
                    format!("CapCut · Text layout {}", i + 1),
                    if layout.portrait { "9:16" } else { "16:9" },
                    layout.seconds,
                );
                recipe.title = Some("Your text".into());
                Starter {
                    recipe,
                    levels: [100., 100., 100., 0., 0.],
                    labels: layout.labels,
                }
            })
            .collect()
    })
}
fn single(name: String, ratio: &str, seconds: f64) -> Recipe {
    Recipe {
        name,
        ratio: ratio.to_owned(),
        seconds,
        durations: vec![],
        cuts: vec![],
        art: vec![0],
        grid: false,
        title: None,
        y: None,
        font: None,
        transition: "Cut".into(),
        zoom: 100.,
        sat: None,
        look: String::new(),
    }
}
fn ticks(seconds: f64) -> i64 {
    (seconds * TICKS_PER_SECOND as f64).round() as i64
}
fn slot_id(i: usize) -> MediaId {
    // API slot identifiers only. After validation the actual document mints its own IDs.
    MediaId::from_raw(RawId::from_parts(Writer::LOCAL, 1 + i as u64).expect("a nonzero slot"))
}
fn dimensions(ratio: &str) -> (u32, u32) {
    match ratio {
        "9:16" => (1080, 1920),
        "16:9" => (1920, 1080),
        "1:1" => (1080, 1080),
        "4:5" => (1080, 1350),
        "3:4" => (1080, 1440),
        "2:1" => (2160, 1080),
        _ => unreachable!("invalid embedded ratio"),
    }
}
fn info(s: &Starter) -> TemplateInfo {
    let r = &s.recipe;
    let (width, height) = dimensions(&r.ratio);
    TemplateInfo {
        path: format!("{PREFIX}{}", r.name),
        name: r.name.clone(),
        width,
        height,
        rate_num: 30,
        rate_den: 1,
        has_poster: false,
        slots: (0..r.art.len())
            .map(|i| SlotInfo {
                media_id: slot_id(i).to_string(),
                name: format!("{} / {} · photo or video", i + 1, r.art.len()),
                kind: media::FileKind::Video,
                seconds: r.duration(i),
            })
            .collect(),
    }
}
/// Shot order for an original built-in template, using only bundled samples.
/// Saved projects and personal layouts never contribute frames to this model.
pub fn preview_art(path: &str) -> &'static [usize] {
    static ART: OnceLock<HashMap<&str, &[usize]>> = OnceLock::new();
    let Some(name) = path.strip_prefix(PREFIX) else {
        return &[];
    };
    ART.get_or_init(|| {
        catalogue()
            .iter()
            .filter(|s| !s.recipe.name.starts_with("Look · "))
            .map(|s| (s.recipe.name.as_str(), s.recipe.art.as_slice()))
            .collect()
    })
    .get(name)
    .copied()
    .unwrap_or_default()
}

pub(super) fn list() -> impl Iterator<Item = TemplateInfo> {
    catalogue().iter().chain(personal()).map(info)
}

pub(super) fn instantiate(
    id: &str,
    location: &str,
    name: &str,
    fills: Vec<SlotFill>,
) -> Result<projects::ProjectInfo, String> {
    let s = catalogue()
        .iter()
        .chain(personal())
        .find(|s| s.recipe.name == id)
        .ok_or("This starter is no longer available.")?;
    let doc = build(s, fills)?;
    let (width, height) = dimensions(&s.recipe.ratio);
    let project = projects::create(location, name, width, height, 30, 1, [0, 0, 0, 255])?;
    corecut_doc::save::save_document(
        &crate::session::document_path(Path::new(&project.path)),
        &doc,
    )
    .map_err(|e| format!("Could not save the new project: {e}"))?;
    Ok(project)
}

fn transition(name: &str) -> Option<&'static str> {
    match name {
        "Fade" => Some("corecut.dissolve"),
        "Flash" => Some("corecut.flash-transition"),
        "Slide" => Some("corecut.slide"),
        "Wipe" => Some("corecut.linear-wipe"),
        "Iris" => Some("corecut.iris"),
        "Rise" => Some("corecut.push"),
        "Push in" => Some("corecut.zoom-transition"),
        "Blinds" => Some("corecut.blinds"),
        _ => None,
    }
}

// Same row distribution as Touch. Crop each source to its cell before
// scaling so that a portrait photo cannot obscure an adjacent pane.
fn position(item: &mut Item, file: &Media, width: u32, height: u32, count: usize, index: usize) {
    let rows = if count == 1 {
        1
    } else if count <= 6 {
        2
    } else {
        3
    };
    let mut col = index;
    for row in 0..rows {
        let cols = count / rows + usize::from(row >= rows - count % rows);
        if col >= cols {
            col -= cols;
            continue;
        }
        let w = 1. / cols as f64;
        let h = 1. / rows as f64;
        let p = &mut item.picture;
        p.offset_x.value = (col as f64 + 0.5) * w - 0.5;
        p.offset_y.value = (row as f64 + 0.5) * h - 0.5;
        let aspect = width as f64 * w / (height as f64 * h);
        if let Some(size) = file.size {
            let source = size.width.get() as f64 / size.height.get() as f64;
            let x = (1. - aspect / source).max(0.) * 0.5;
            let y = (1. - source / aspect).max(0.) * 0.5;
            if x + y > 0.00001 {
                p.crop = Some(Crop {
                    left: x,
                    top: y,
                    right: x,
                    bottom: y,
                });
            }
        }
        p.scale.value = w.max(h);
        break;
    }
}

fn build(s: &Starter, fills: Vec<SlotFill>) -> Result<Document<Model>, String> {
    let r = &s.recipe;
    let count = r.art.len();
    if fills.len() != count {
        return Err(format!("Choose exactly {count} files."));
    }
    let mut slots: HashMap<_, _> = fills.into_iter().map(|f| (f.media_id, f.item)).collect();
    let (width, height) = dimensions(&r.ratio);
    let frame = Frame {
        width: width.try_into().unwrap(),
        height: height.try_into().unwrap(),
        rate: corecut_doc::Rate::FPS_30,
        ..Frame::hd()
    };
    let (mut doc, action) =
        commands::made(&Document::<Model>::new(), &Command::AddSingleLaneTimeline)
            .map_err(|e| e.to_string())?;
    let seq: SequenceId = action
        .created
        .and_then(|i| i.typed())
        .ok_or("Missing timeline")?;
    doc = commands::made(
        &doc,
        &Command::SetTimelineVideo {
            sequence: seq,
            frame,
        },
    )
    .map_err(|e| e.to_string())?
    .0;
    let picture_lanes = if r.grid { count } else { 1 };
    for _ in 1..picture_lanes + s.labels.len() {
        doc = commands::made(&doc, &Command::AddTrack { bottom: false })
            .map_err(|e| e.to_string())?
            .0;
    }
    let lanes: Vec<LaneId> = doc.lanes.index().of(seq).map(|(id, _)| id).collect();
    let mut draft = doc.begin("Arrange starter", Origin(0));
    let mut cursor = 0;
    let mut previous = 0;
    let mut longest = 0;
    let mut titles: Vec<_> = s
        .labels
        .iter()
        .cloned()
        .enumerate()
        .map(|(i, label)| (i, label, r.title.as_deref().unwrap_or_default()))
        .collect();
    for i in 0..count {
        let mut file = slots
            .remove(&slot_id(i))
            .ok_or("Missing or duplicate clip slot.")?;
        if !matches!(file.kind, MediaKind::Video | MediaKind::Image) || file.path.is_empty() {
            return Err("Choose a photo or video for every slot.".into());
        }
        file.placeholder = false;
        let length = ticks(r.duration(i)).min(file.length.map_or(i64::MAX, |n| n.get()));
        let len = TickLen::new(length).ok_or("Empty clip")?;
        let change = r.cut(i);
        if i == 0
            && !r.look.is_empty()
            && let Some((_, opening, _)) = titles.first_mut()
        {
            opening.end = length;
        }
        if let Some(text) = change.and_then(|c| c.text.as_deref()) {
            // All shot titles share a single editable lane. Imported layouts
            // retain their independent positions, overlaps and timing.
            let label = Label {
                start: cursor,
                end: cursor + length,
                x: 0.,
                y: r.y.unwrap_or(50.) / 100. - 0.5,
                size: 0.06,
            };
            titles.push((0, label, text));
        }
        let mid = draft.mint::<MediaId>().map_err(|e| e.to_string())?;
        let mut item = Item::new(
            lanes[if r.grid { i } else { 0 }],
            Tick::new(cursor),
            len,
            Content::Media(MediaCut::whole(mid)),
        );
        item.name = file.name.clone();
        position(
            &mut item,
            &file,
            width,
            height,
            if r.grid { count } else { 1 },
            if r.grid { i } else { 0 },
        );
        if r.grid && i != 0 {
            item.sound.muted = true;
        }
        let zoom = change.map_or(r.zoom, |c| c.zoom);
        if zoom != 100. {
            item.picture.scale.keys = vec![
                Key::linear(Tick::ZERO, 1.),
                Key::linear(Tick::new(length), zoom / 100.),
            ];
        }
        if i > 0
            && !r.grid
            && let Some(id) = transition(change.map_or(&r.transition, |c| &c.transition))
        {
            let span = ticks(0.4).min(length / 2).min(previous / 2);
            if let Some(duration) = TickLen::new(span) {
                item.cut_in = Some(CutIn {
                    effect: Effect::new(draft.mint().map_err(|e| e.to_string())?, id),
                    len: duration,
                });
            }
        }
        let [light, contrast, sat, gray, sepia] = s.levels;
        if s.levels != [100., 100., 100., 0., 0.] {
            let mut effect =
                Effect::new(draft.mint().map_err(|e| e.to_string())?, "corecut.adjust");
            for (param, value) in [
                ("brightness", light - 100.),
                ("contrast", contrast - 100.),
                ("saturation", sat * (1. - gray / 100.) - 100.),
                ("temperature", 6500. + sepia * 35.),
            ] {
                effect
                    .params
                    .insert(param.into(), Animated::fixed(Some(value)));
            }
            item.effects.push(Entry::Known(effect));
        }
        draft.media.insert(mid, file).map_err(|e| e.to_string())?;
        let id = draft.mint::<ItemId>().map_err(|e| e.to_string())?;
        draft.items.insert(id, item).map_err(|e| e.to_string())?;
        longest = longest.max(cursor + length);
        if !r.grid {
            cursor += length;
        }
        previous = length;
    }
    for (i, label, text) in titles {
        let Some(len) = TickLen::new(label.end.min(longest) - label.start) else {
            continue;
        };
        let mut title = Title {
            content: text.to_owned(),
            font_weight: 700.,
            font_size: label.size * width.min(height) as f64 / height as f64,
            ..Title::default()
        };
        if let Some(font) = &r.font {
            title.font_family = font.clone()
        }
        let mut item = Item::new(
            lanes[picture_lanes + i],
            Tick::new(label.start),
            len,
            Content::Title(title),
        );
        item.picture.offset_x.value = label.x;
        item.picture.offset_y.value = label.y;
        let id = draft.mint::<ItemId>().map_err(|e| e.to_string())?;
        draft.items.insert(id, item).map_err(|e| e.to_string())?;
    }
    draft
        .commit()
        .map(|c| c.into_document())
        .map_err(|e| e.to_string())
}
