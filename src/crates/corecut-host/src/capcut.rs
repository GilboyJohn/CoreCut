// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Jareer Abdullah

//! Importing a CapCut draft as a new CoreCut project (#477).
//!
//! Where CapCut keeps its drafts, what makes a folder one, reading a
//! draft's timelines, what they become as a CoreCut document, and writing
//! that into a project folder of its own. The draft is only ever read. A CapCut folder may be synced to CapCut's cloud and is
//! CapCut's to manage, so nothing of CoreCut's is written into it.

use std::path::{Path, PathBuf};

use corecut_doc::commands::{self, Applied, Command};
use corecut_doc::model::{
    Animated, Content, Frame, Item, ItemId, LaneId, Media, MediaCut, MediaId, MediaKind, Model,
    SequenceId, TimeMap, Title,
};
use corecut_doc::model::{CaptionLook, Color, CutIn, Effect, EffectId, Entry};
use corecut_doc::{Document, Tick, TickDur, TickLen};
use corecut_effects::{Catalogue, Kind};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

use crate::projects::{self, ProjectInfo};

/// The files a CapCut draft keeps its edit in, newest name first.
pub const DRAFT_FILES: &[&str] = &["draft_content.json", "draft_info.json"];

/// One timeline of a draft: its name and its edit, as CapCut wrote it.
#[derive(Clone, Debug)]
pub struct DraftTimeline {
    /// The name CapCut shows; empty for a draft of one.
    pub name: String,
    /// The edit.
    pub edit: Value,
}

/// A CapCut draft, read.
#[derive(Clone, Debug)]
pub struct Draft {
    /// The draft's name.
    pub name: String,
    /// The draft's folder, which a file's path in it may be relative to.
    pub folder: String,
    /// Its timelines, the one CapCut opens first first.
    pub timelines: Vec<DraftTimeline>,
}

/// What a draft became: the document, its name and frame, and a line for
/// each kind of thing left out.
struct Imported {
    document: Document<Model>,
    name: String,
    frame: Frame,
    notes: Vec<String>,
}

/// Microseconds, CapCut's unit of time, as ticks.
fn micros(value: Option<&Value>) -> Option<i64> {
    let us = value?
        .as_i64()
        .or_else(|| value?.as_f64().map(|v| v as i64))?;
    corecut_doc::rescale(us, corecut_doc::TICKS_PER_SECOND, 1_000_000)
}

/// A number of the draft's.
fn number(value: &Value, path: &[&str]) -> Option<f64> {
    path.iter()
        .try_fold(value, |value, key| value.get(key))?
        .as_f64()
}

/// Resolve draft-relative media against the original draft, never the
/// editor's working directory. Keep absolute local references for relinking.
fn file_path(path: &str, folder: &str) -> Option<String> {
    let path = path.trim();
    let tail = if let Some(token) = path.strip_prefix("##_draftpath_placeholder_") {
        token.split_once("##")?.1.trim_start_matches(['/', '\\'])
    } else {
        path
    };
    let portable = tail.replace('\\', "/");
    let drive = matches!(
        portable.as_bytes(),
        [b'a'..=b'z' | b'A'..=b'Z', b':', b'/', ..]
    );
    if tail.is_empty()
        || tail.chars().any(char::is_control)
        || portable.starts_with("//")
        || tail.starts_with('\\')
        || portable[if drive { 2 } else { 0 }..].contains(':')
        || portable.split('/').any(|part| part.trim_end() == "..")
        || (tail != path && drive)
    {
        return None;
    }
    if drive || portable.starts_with('/') {
        return Some(tail.to_owned());
    }
    Some(
        Path::new(folder)
            .join(portable)
            .to_string_lossy()
            .into_owned(),
    )
}

fn text(material: &Value) -> Title {
    let content = material["content"].as_str().unwrap_or("");
    let inner = serde_json::from_str::<Value>(content).unwrap_or(Value::Null);
    let style = &inner["styles"][0];
    let mut title = Title {
        content: inner["text"]
            .as_str()
            .or_else(|| material["text"].as_str())
            .unwrap_or(content)
            .to_owned(),
        ..Title::default()
    };
    if let Some(bold) = style["bold"]
        .as_bool()
        .or_else(|| material["bold"].as_bool())
    {
        title.font_weight = if bold { 700.0 } else { 400.0 };
    }
    title.italic = style["italic"]
        .as_bool()
        .or_else(|| material["italic"].as_bool())
        .unwrap_or(false);
    title.underline = style["underline"].as_bool().unwrap_or(false);
    if let Some(family) = material["font_name"].as_str().filter(|s| !s.is_empty()) {
        title.font_family = family.to_owned();
    }
    if let Some(rgb) = style
        .pointer("/fill/content/solid/color")
        .and_then(Value::as_array)
        && let [r, g, b, ..] = rgb.as_slice()
        && let (Some(r), Some(g), Some(b)) = (r.as_f64(), g.as_f64(), b.as_f64())
    {
        let byte = |v: f64| (v.clamp(0., 1.) * 255.).round() as u8;
        title.color = Color {
            r: byte(r),
            g: byte(g),
            b: byte(b),
            a: 255,
        };
    }
    title
}

/// Match only installed, local packages by name and media kind. Never read
/// shader code, remote URLs, account libraries or arbitrary package paths.
fn match_package(material: &Value, kind: Kind) -> Option<&'static str> {
    let name = ["name", "effect_name", "resource_name", "type"]
        .into_iter()
        .filter_map(|k| material[k].as_str())
        .find(|s| !s.trim().is_empty())?;
    let normalized = name.trim().to_lowercase().replace(['_', '-'], " ");
    let alias = match (kind, normalized.as_str()) {
        (Kind::Transition, "crossfade" | "cross fade" | "mix") => "dissolve",
        (Kind::Transition, "fade to black" | "black fade") => "fade black",
        (Kind::Transition, "fade to white" | "white fade") => "fade white",
        (Kind::Filter, "black and white" | "black & white" | "b&w" | "grayscale") => "mono",
        (Kind::Effect, "blur") => "gaussian blur",
        (_, name) => name,
    };
    Catalogue::builtin()
        .packages()
        .find(|p| {
            p.kind() == kind
                && (p
                    .id()
                    .strip_prefix("corecut.")
                    .is_some_and(|id| id.replace('-', " ") == alias)
                    || p.manifest
                        .effect
                        .name
                        .to_lowercase()
                        .replace(['_', '-'], " ")
                        == alias)
        })
        .map(|p| p.id())
}

fn adjustment(material: &Value) -> Option<(&'static str, f64)> {
    let key = material["type"].as_str()?;
    let n = material["value"].as_f64()?.clamp(-1., 1.);
    let key = match key {
        "temperature" => return Some(("temperature", 6500. + n * 4500.)),
        "exposure" | "light" => return Some(("exposure", n * 3.)),
        "bright" | "brightness" => "brightness",
        "contrast" => "contrast",
        "saturation" => "saturation",
        "highlight" | "highlights" => "highlights",
        "shadow" | "shadows" => "shadows",
        "tint" => "tint",
        "sharpen" => "sharpen",
        "fade" => "fade",
        "vignette" => "vignette",
        _ => return None,
    };
    Some((
        key,
        if matches!(key, "fade" | "sharpen" | "vignette") {
            n.max(0.)
        } else {
            n
        } * 100.,
    ))
}

/// A draft as a CoreCut document: every timeline a sequence in the draft's
/// frame, every file it uses in the bin, and each clip and title of its
/// tracks on a lane of its own track, the bottom track the main lane.
/// Local treatments are approximate. Keep track of substitutions and
/// unsupported content so a migration can be checked against the original.
fn import_draft(draft: &Draft) -> Result<Imported, String> {
    let first = &draft.timelines.first().ok_or("No editable timeline.")?.edit;
    let width = number(first, &["canvas_config", "width"]).unwrap_or(1920.0) as u32;
    let height = number(first, &["canvas_config", "height"]).unwrap_or(1080.0) as u32;
    if width.max(height) > corecut_core::frame::MAX_SIDE {
        return Err("The draft canvas exceeds CoreCut's maximum frame size.".to_owned());
    }
    let fps = first.get("fps").and_then(Value::as_f64).unwrap_or(30.0);
    let frame = Frame {
        width: std::num::NonZeroU32::new(width).unwrap_or(std::num::NonZeroU32::MIN),
        height: std::num::NonZeroU32::new(height).unwrap_or(std::num::NonZeroU32::MIN),
        rate: corecut_doc::Rate::from_decimal(fps).unwrap_or(corecut_doc::Rate::FPS_30),
        ..Frame::hd()
    };
    let mut document = Document::<Model>::new();
    let mut notes: Vec<String> = Vec::new();
    let mut note = |what: &str| {
        if !notes.iter().any(|kept| kept == what) {
            notes.push(what.to_owned());
        }
    };
    let made = |document: &mut Document<Model>, command: Command| -> Result<Applied, String> {
        let (after, applied) = commands::made(document, &command).map_err(|e| e.to_string())?;
        *document = after;
        Ok(applied)
    };

    for timeline in &draft.timelines {
        let applied = made(&mut document, Command::AddSingleLaneTimeline)?;
        let sequence: SequenceId = applied
            .created
            .and_then(|id| id.typed())
            .ok_or("no timeline was made")?;
        made(
            &mut document,
            Command::SetTimelineVideo {
                sequence,
                frame: frame.clone(),
            },
        )?;
        if !timeline.name.trim().is_empty() {
            made(
                &mut document,
                Command::RenameTimeline {
                    sequence,
                    name: timeline.name.clone(),
                },
            )?;
        }
        let mut files = HashMap::<String, MediaId>::new();
        let edit = &timeline.edit;
        // The files, by the draft's own ids.
        let materials = edit.get("materials");
        let list = |kind: &str| -> Vec<&Value> {
            materials
                .and_then(|materials| materials.get(kind))
                .and_then(Value::as_array)
                .map(|list| list.iter().collect())
                .unwrap_or_default()
        };
        if !list("masks").is_empty() || !list("common_mask").is_empty() {
            note("masks");
        }
        if !list("material_animations").is_empty() {
            note("material animations");
        }
        for (kind, material) in list("videos")
            .into_iter()
            .map(|m| ("videos", m))
            .chain(list("audios").into_iter().map(|m| ("audios", m)))
            .chain(list("stickers").into_iter().map(|m| ("stickers", m)))
        {
            let Some(id) = material.get("id").and_then(Value::as_str) else {
                continue;
            };
            let path = material.get("path").and_then(Value::as_str).unwrap_or("");
            let Some(path) = file_path(path, &draft.folder) else {
                note("cloud or missing media");
                continue;
            };
            if kind == "stickers"
                && !matches!(
                    Path::new(&path)
                        .extension()
                        .and_then(|v| v.to_str())
                        .unwrap_or("")
                        .to_ascii_lowercase()
                        .as_str(),
                    "png" | "jpg" | "jpeg" | "webp"
                )
            {
                note("animated or packaged stickers");
                continue;
            }
            let photo = material.get("type").and_then(Value::as_str) == Some("photo");
            let media_kind = match (kind, photo) {
                ("audios", _) => MediaKind::Audio,
                ("stickers", _) => MediaKind::Image,
                (_, true) => MediaKind::Image,
                _ => MediaKind::Video,
            };
            let size = corecut_doc::model::Size::new(
                number(material, &["width"]).unwrap_or(0.0) as u32,
                number(material, &["height"]).unwrap_or(0.0) as u32,
            );
            let media = Media {
                name: Path::new(&path)
                    .file_name()
                    .map(|name| name.to_string_lossy().into_owned())
                    .unwrap_or_else(|| path.clone()),
                path,
                length: match media_kind {
                    MediaKind::Image => None,
                    _ => micros(material.get("duration")).and_then(|t| TickLen::try_from(t).ok()),
                },
                has_sound: media_kind != MediaKind::Image,
                size: if media_kind == MediaKind::Audio {
                    None
                } else {
                    size
                },
                kind: media_kind,
                placeholder: material["is_replaceable"].as_bool() == Some(true)
                    || material["is_placeholder"].as_bool() == Some(true),
                ..Media::default()
            };
            let applied = made(&mut document, Command::AddMedia { media })?;
            if let Some(media) = applied.created.and_then(|id| id.typed()) {
                files.insert(id.to_owned(), media);
            }
        }
        let texts: HashMap<&str, Title> = list("texts")
            .into_iter()
            .chain(list("captions"))
            .filter_map(|m| Some((m["id"].as_str()?, text(m))))
            .collect();
        let captions: HashSet<&str> = list("texts")
            .into_iter()
            .filter(|m| matches!(m["type"].as_str(), Some("subtitle" | "caption")))
            .chain(list("captions"))
            .filter_map(|m| m["id"].as_str())
            .collect();
        let mut treatments = HashMap::new();
        for (group, kind) in [
            ("effects", Kind::Filter),
            ("video_effects", Kind::Effect),
            ("filters", Kind::Filter),
            ("adjustments", Kind::Effect),
            ("transitions", Kind::Transition),
            ("audio_effects", Kind::Audio),
        ] {
            for material in list(group) {
                if let Some(id) = material["id"].as_str() {
                    treatments.insert(id, (kind, material));
                }
            }
        }
        let fades: HashMap<_, _> = list("audio_fades")
            .into_iter()
            .filter_map(|m| Some((m["id"].as_str()?, m)))
            .collect();
        let mut tracks: Vec<_> = edit["tracks"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|t| t["segments"].as_array().is_some_and(|s| !s.is_empty()))
            .collect();
        // The document stack is bottom first. Keep the order within groups.
        tracks.sort_by_key(|t| t["type"].as_str() != Some("audio"));
        let mut used = HashSet::new();
        for (place, track) in tracks.into_iter().enumerate() {
            let lanes: Vec<LaneId> = document
                .lanes
                .index()
                .of(sequence)
                .map(|(id, _)| id)
                .collect();
            let lane = match lanes.get(place) {
                Some(lane) => *lane,
                None => {
                    made(&mut document, Command::AddTrack { bottom: false })?;
                    let Some((lane, _)) = document.lanes.index().of(sequence).last() else {
                        continue;
                    };
                    lane
                }
            };
            let mut pending: Option<(Tick, &str, TickLen)> = None;
            let mut segments: Vec<_> = track["segments"].as_array().into_iter().flatten().collect();
            segments.sort_by_key(|s| micros(s.pointer("/target_timerange/start")));
            for segment in segments {
                let material = segment
                    .get("material_id")
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let (Some(start), Some(len)) = (
                    micros(segment.pointer("/target_timerange/start")),
                    micros(segment.pointer("/target_timerange/duration"))
                        .and_then(|t| TickLen::try_from(t).ok()),
                ) else {
                    note("invalid clip timing");
                    continue;
                };
                if start.checked_add(len.get()).is_none() {
                    note("invalid clip timing");
                    continue;
                }
                let mut draft_doc = document.begin("Import", corecut_doc::Origin(0));
                let content = if let Some(media) = files.get(material) {
                    let source = micros(segment.pointer("/source_timerange/start")).unwrap_or(0);
                    let speed = segment
                        .get("speed")
                        .and_then(Value::as_f64)
                        .and_then(commands::speed_from_decimal)
                        .unwrap_or(corecut_doc::model::Speed::NORMAL);
                    let mut cut = MediaCut::whole(*media);
                    cut.time = TimeMap::Linear {
                        src_in: Tick::new(source),
                        speed,
                    };
                    Content::Media(cut)
                } else if let Some(title) = texts.get(material) {
                    Content::Title(title.clone())
                } else if let Some((kind, treatment)) = treatments.get(material) {
                    used.insert(material);
                    if *kind == Kind::Transition {
                        let Some(package) = match_package(treatment, *kind) else {
                            note("unmatched transitions");
                            continue;
                        };
                        Content::Transition(Effect::new(
                            draft_doc.mint::<EffectId>().map_err(|e| e.to_string())?,
                            package,
                        ))
                    } else if *kind == Kind::Audio {
                        Content::SoundLayer
                    } else {
                        Content::Layer
                    }
                } else {
                    note("unsupported clips or missing media");
                    continue;
                };
                let mut item = Item::new(lane, Tick::new(start), len, content);
                let mut adjusted = None;
                if let Some((edge, package, duration)) = pending.take() {
                    if edge == item.start {
                        item.cut_in = Some(CutIn {
                            effect: Effect::new(
                                draft_doc.mint::<EffectId>().map_err(|e| e.to_string())?,
                                package,
                            ),
                            len: duration.min(len),
                        });
                    } else {
                        note("transitions across gaps");
                    }
                }
                let refs = segment["extra_material_refs"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str);
                let mut mapped = false;
                for reference in refs.chain(std::iter::once(material)) {
                    if let Some(fade) = fades.get(reference) {
                        let duration = |k: &str| {
                            TickDur::new(micros(fade.get(k)).unwrap_or(0).clamp(0, len.get()))
                        };
                        item.sound.fade_in = duration("fade_in_duration");
                        item.sound.fade_out = duration("fade_out_duration");
                    }
                    let Some(&(kind, setting)) = treatments.get(reference) else {
                        continue;
                    };
                    used.insert(reference);
                    if kind == Kind::Transition && reference == material {
                        continue;
                    }
                    if let Some((key, value)) = adjustment(setting) {
                        if adjusted.is_none() {
                            adjusted = Some(Effect::new(
                                draft_doc.mint::<EffectId>().map_err(|e| e.to_string())?,
                                "corecut.adjust",
                            ));
                        }
                        if let Some(effect) = adjusted.as_mut() {
                            effect
                                .params
                                .insert(key.to_owned(), Animated::fixed(Some(value)));
                        }
                        mapped = true;
                        continue;
                    }
                    let Some(package) = match_package(setting, kind) else {
                        note(match kind {
                            Kind::Transition => "unmatched transitions",
                            Kind::Audio => "unmatched audio effects",
                            Kind::Filter => "unmatched filters",
                            _ => "unmatched effects or adjustments",
                        });
                        continue;
                    };
                    if kind == Kind::Transition {
                        if let Some(duration) =
                            micros(setting.get("duration")).and_then(TickLen::new)
                        {
                            pending = Some((item.start + len, package, duration.min(len)));
                        } else {
                            note("missing transition duration");
                        }
                    } else {
                        let effect = Effect::new(
                            draft_doc.mint::<EffectId>().map_err(|e| e.to_string())?,
                            package,
                        );
                        if kind == Kind::Audio {
                            item.filters.push(Entry::Known(effect));
                        } else {
                            item.effects.push(Entry::Known(effect));
                        }
                    }
                    mapped = true;
                }
                if let Some(effect) = adjusted {
                    item.effects.push(Entry::Known(effect));
                }
                if matches!(item.content, Content::Layer | Content::SoundLayer) && !mapped {
                    continue;
                }
                if mapped || matches!(item.content, Content::Transition(_)) {
                    note("local preset substitutions (review appearance and timing)");
                }
                item.sound.muted = segment["is_muted"].as_bool().unwrap_or(false);
                if let Some(volume) = segment.get("volume").and_then(Value::as_f64) {
                    item.sound.volume = Animated::fixed(volume.max(0.0));
                }
                if let Some(clip) = segment.get("clip") {
                    let p = &mut item.picture;
                    p.flip_h = clip
                        .pointer("/flip/horizontal")
                        .and_then(Value::as_bool)
                        .unwrap_or(false);
                    p.flip_v = clip
                        .pointer("/flip/vertical")
                        .and_then(Value::as_bool)
                        .unwrap_or(false);
                    if let Some(scale) = number(clip, &["scale", "x"]).filter(|s| *s > 0.0) {
                        p.scale = Animated::fixed(scale);
                    }
                    // CapCut places a picture by its centre from the
                    // frame's, a whole frame to a side being 2, up being
                    // positive.
                    if let Some(x) = number(clip, &["transform", "x"]) {
                        p.offset_x = Animated::fixed(x / 2.0);
                    }
                    if let Some(y) = number(clip, &["transform", "y"]) {
                        p.offset_y = Animated::fixed(-y / 2.0);
                    }
                    if let Some(turn) = number(clip, &["rotation"]) {
                        p.rotation = Animated::fixed(turn);
                    }
                    if let Some(alpha) = number(clip, &["alpha"]) {
                        p.opacity = Animated::fixed(alpha.clamp(0.0, 1.0));
                    }
                }
                if segment
                    .get("common_keyframes")
                    .and_then(Value::as_array)
                    .is_some_and(|keys| !keys.is_empty())
                {
                    note("keyframes");
                }
                if captions.contains(material)
                    && let Content::Title(title) = &item.content
                {
                    let look = CaptionLook::of(title, item.picture.offset_y.value);
                    draft_doc
                        .lanes
                        .update(lane, |l| {
                            l.captions.get_or_insert(look);
                        })
                        .map_err(|e| e.to_string())?;
                }
                let Ok(id) = draft_doc.mint::<ItemId>() else {
                    continue;
                };
                if draft_doc.items.insert(id, item).is_err() {
                    continue;
                }
                match draft_doc.commit() {
                    Ok(commit) => document = commit.into_document(),
                    Err(_) => note("clips that do not fit where CapCut had them"),
                }
            }
            if pending.is_some() {
                note("transitions without an incoming clip");
            }
        }
        if treatments.keys().any(|id| !used.contains(id)) {
            note("unreferenced treatment metadata");
        }
    }
    if let Some(sequence) = document.view.tabs.first().copied() {
        made(&mut document, Command::SelectTimeline { sequence })?;
    }
    Ok(Imported {
        document,
        name: draft.name.clone(),
        frame,
        notes,
    })
}

/// CapCut's drafts on this machine, where it keeps them: the folder holding
/// one folder a draft. `None` where there is none.
pub fn drafts_folder() -> Option<PathBuf> {
    let under = |base: Option<PathBuf>, tail: &str| base.map(|base| base.join(tail));
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let candidates = [
        // The download from capcut.com, then the App Store's, which is
        // sandboxed into a container of its own.
        under(
            home.clone(),
            "Movies/CapCut/User Data/Projects/com.lveditor.draft",
        ),
        under(
            home,
            "Library/Containers/com.lemon.lvoverseas/Data/Movies/CapCut/User Data/Projects/com.lveditor.draft",
        ),
        under(
            std::env::var_os("LOCALAPPDATA").map(PathBuf::from),
            "CapCut/User Data/Projects/com.lveditor.draft",
        ),
    ];
    candidates
        .into_iter()
        .flatten()
        .find(|folder| local(folder).is_some_and(|m| m.is_dir()))
}

/// Apply the same link policy when reading an edit as when finding it.
/// A draft can also be selected manually, without going through discovery.
fn local(path: &Path) -> Option<std::fs::Metadata> {
    #[cfg(windows)]
    if let Some(std::path::Component::Prefix(prefix)) = path.components().next()
        && !matches!(
            prefix.kind(),
            std::path::Prefix::Disk(_) | std::path::Prefix::VerbatimDisk(_)
        )
    {
        return None;
    }
    let meta = path.symlink_metadata().ok()?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return None;
        }
    }
    (!meta.is_symlink()).then_some(meta)
}

/// Find the newest direct, local draft by the saved edit's timestamp.
/// Ignore links, junctions, backups in subdirectories and incomplete files.
pub fn latest_draft(root: &Path) -> Option<PathBuf> {
    local(root)?.is_dir().then_some(())?;
    std::fs::read_dir(root)
        .ok()?
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            if !local(&path)?.is_dir() || entry.file_name().to_string_lossy().starts_with('.') {
                return None;
            }
            let saved = DRAFT_FILES.iter().find_map(|name| {
                let file = local(&path.join(name))?;
                (file.is_file() && file.len() > 0)
                    .then(|| file.modified().ok())
                    .flatten()
            })?;
            Some((saved, path))
        })
        .max()
        .map(|(_, path)| path)
}

/// Whether `folder` is a CapCut draft.
pub fn is_draft(folder: &Path) -> bool {
    local(folder).is_some_and(|m| m.is_dir())
        && DRAFT_FILES
            .iter()
            .any(|file| local(&folder.join(file)).is_some_and(|m| m.is_file()))
}

/// A JSON file of the draft's, or `None` when it is missing.
fn json(path: &Path) -> Option<Result<Value, String>> {
    use std::io::Read;
    // Metadata and timelines are text. Never open devices, pipes, links
    // or a file that grows without bound while the draft is being saved.
    const MAX_JSON: u64 = 128 * 1024 * 1024;
    let info = local(path)?;
    if !info.is_file() {
        return None;
    }
    if info.len() > MAX_JSON {
        return Some(Err("Draft JSON is larger than 128 MiB.".to_owned()));
    }
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .ok()?
        .take(MAX_JSON + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    if bytes.len() as u64 > MAX_JSON {
        return Some(Err("Draft JSON is larger than 128 MiB.".to_owned()));
    }
    Some(serde_json::from_slice(&bytes).map_err(|_| {
        "This file is not readable draft JSON. It may be encrypted, damaged or incomplete. Choose another draft folder or export your own media from CapCut.".to_owned()
    }))
}

/// The edit in `folder`: its first draft file there.
fn edit_in(folder: &Path) -> Option<Result<Value, String>> {
    local(folder)?.is_dir().then_some(())?;
    DRAFT_FILES.iter().find_map(|file| json(&folder.join(file)))
}

/// Reads the draft in `folder`: its name and every timeline it has, the
/// one CapCut opens first first.
pub fn read(folder: &Path) -> Result<Draft, String> {
    let main =
        edit_in(folder).ok_or_else(|| format!("{} is not a CapCut draft", folder.display()))??;
    if !main.get("tracks").is_some_and(Value::is_array) {
        return Err("This file does not contain an editable draft timeline.".to_owned());
    }
    let meta = json(&folder.join("draft_meta_info.json")).and_then(Result::ok);
    let name = meta
        .as_ref()
        .and_then(|meta| meta.get("draft_name"))
        .and_then(Value::as_str)
        .filter(|name| !name.trim().is_empty())
        .map(str::to_owned)
        .or_else(|| {
            folder
                .file_name()
                .map(|name| name.to_string_lossy().into_owned())
        })
        .unwrap_or_else(|| "CapCut draft".to_owned());

    // A draft of several timelines lists them in `Timelines/project.json`,
    // each in a folder of its own; the draft's own file is the main one's.
    // The main edit is authoritative even if the timeline index is stale,
    // omits it or repeats its ID. Never clone the main edit for every row.
    let mut timelines = vec![DraftTimeline {
        name: String::new(),
        edit: main,
    }];
    let index = folder.join("Timelines");
    let listed = local(&index)
        .filter(|m| m.is_dir())
        .and_then(|_| json(&index.join("project.json")))
        .and_then(Result::ok);
    if let Some(listed) = listed {
        let main_id = listed
            .get("main_timeline_id")
            .and_then(Value::as_str)
            .unwrap_or("");
        let mut seen = HashSet::new();
        let entries = listed
            .get("timelines")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter(|entry| entry.get("is_marked_delete").and_then(Value::as_bool) != Some(true));
        for entry in entries {
            let id = entry.get("id").and_then(Value::as_str).unwrap_or("");
            if id.is_empty() || !seen.insert(id) {
                continue;
            }
            let name = entry
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_owned();
            if id == main_id {
                timelines[0].name = name;
            } else if projects::folder_name(id) == id
                && let Some(Ok(edit)) = edit_in(&index.join(id))
                && edit.get("tracks").is_some_and(Value::is_array)
            {
                timelines.push(DraftTimeline { name, edit });
            }
        }
    }
    Ok(Draft {
        name,
        folder: std::path::absolute(folder)
            .map_err(|e| e.to_string())?
            .to_string_lossy()
            .into_owned(),
        timelines,
    })
}

/// What an import made: the new project, and what of the draft did not
/// come across.
pub struct Import {
    /// The project, ready to open.
    pub project: ProjectInfo,
    /// One line for each kind of thing left out or changed.
    pub notes: Vec<String>,
}

/// Imports the CapCut draft in `folder` as a new project under `location`,
/// in a folder named after the draft - "Reel", then "Reel 2" if that is
/// taken - and writes its whole document there.
pub fn import(folder: &Path, location: &str) -> Result<Import, String> {
    let draft = read(folder)?;
    let imported = import_draft(&draft)?;
    // Check the nearest existing ancestor before creating any directories.
    // A user can select the source itself or a link pointing back into it.
    let source = folder.canonicalize().map_err(|e| e.to_string())?;
    let destination = std::path::absolute(location).map_err(|e| e.to_string())?;
    let mut existing = destination.as_path();
    while !existing.try_exists().map_err(|e| e.to_string())? {
        existing = existing.parent().ok_or("Choose a project folder.")?;
    }
    if existing
        .canonicalize()
        .map_err(|e| e.to_string())?
        .starts_with(&source)
    {
        return Err("Choose a project folder outside the original draft.".to_owned());
    }
    std::fs::create_dir_all(&destination).map_err(|e| e.to_string())?;
    let base = imported.name.trim();
    let base = if base.is_empty() {
        "CapCut draft"
    } else {
        base
    };
    // Claim a fresh directory atomically, even for simultaneous imports.
    let mut name = base.to_owned();
    for number in 2.. {
        match std::fs::create_dir(destination.join(projects::folder_name(&name))) {
            Ok(()) => break,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                name = format!("{base} {number}");
            }
            Err(e) => return Err(format!("Could not make the imported project folder: {e}")),
        }
    }
    let frame = &imported.frame;
    let project = projects::create(
        location,
        &name,
        frame.width.get(),
        frame.height.get(),
        i64::from(frame.rate.num()),
        i64::from(frame.rate.den()),
        [0, 0, 0, 255],
    )?;
    corecut_doc::save::save_document(
        &crate::session::document_path(Path::new(&project.path)),
        &imported.document,
    )
    .map_err(|error| format!("could not save the imported project: {error}"))?;
    log::info!(
        "capcut: imported {} as {} ({} timeline(s), {} media)",
        folder.display(),
        project.path,
        imported.document.sequences.len(),
        imported.document.media.len()
    );
    for note in &imported.notes {
        log::info!("capcut: review: {note}");
    }
    let report = format!(
        "CoreCut migration report\n{} timeline(s), {} linked media, {} timeline items.\nOriginal files stay in place. Check media links and compare the preview with the source.\n{}\n",
        imported.document.sequences.len(),
        imported.document.media.len(),
        imported.document.items.len(),
        imported
            .notes
            .iter()
            .map(|note| format!("- {note}"))
            .collect::<Vec<_>>()
            .join("\n")
    );
    if let Err(error) = std::fs::write(Path::new(&project.path).join("Import report.txt"), report) {
        log::warn!("capcut: could not save migration notes: {error}");
    }
    Ok(Import {
        project,
        notes: imported.notes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn relative_media_stays_with_the_draft_and_local_drives_still_work() {
        let expected = Path::new("Reel").join("Resources").join("shot.mov");
        for path in [
            "Resources/shot.mov",
            r"Resources\shot.mov",
            "##_draftpath_placeholder_42##/Resources/shot.mov",
        ] {
            assert_eq!(Path::new(&file_path(path, "Reel").unwrap()), expected);
        }
        for path in [r"C:\Footage\shot.mov", "/Volumes/Footage/shot.mov"] {
            assert_eq!(file_path(path, "Reel").as_deref(), Some(path));
        }
        for path in [
            r"\\server\share\shot.mov",
            " //server/share/shot.mov",
            "file:remote.mov",
            "C:relative.mov",
            "data:media",
            "sample.mp4:stream",
            "../outside.mov",
            r"##_draftpath_placeholder_42##\..\outside.mov",
            "##_draftpath_placeholder_42##/C:/other.mov",
        ] {
            assert!(file_path(path, "Reel").is_none(), "{path}");
        }
    }

    #[test]
    fn a_stale_timeline_index_never_loses_or_duplicates_the_main_edit() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let index = root.join("Timelines");
        std::fs::create_dir_all(index.join("B")).unwrap();
        std::fs::write(root.join("draft_content.json"), r#"{"id":"A","tracks":[]}"#).unwrap();
        std::fs::write(index.join("B/draft_info.json"), r#"{"id":"B","tracks":[]}"#).unwrap();
        for rows in [
            serde_json::json!([{"id":"B"},{"id":"B"},{"id":".."}]),
            serde_json::json!([{"id":"B"},{"id":"A"},{"id":"A"}]),
        ] {
            let list = serde_json::json!({"main_timeline_id":"A","timelines":rows});
            std::fs::write(index.join("project.json"), list.to_string()).unwrap();
            let draft = read(root).unwrap();
            assert_eq!(draft.timelines.len(), 2);
            assert_eq!(draft.timelines[0].edit["id"], "A");
            assert_eq!(draft.timelines[1].edit["id"], "B");
        }
    }

    #[test]
    fn import_cannot_create_a_project_inside_its_source() {
        let draft = tempfile::tempdir().unwrap();
        let root = draft.path();
        std::fs::write(root.join("draft_content.json"), r#"{"tracks":[]}"#).unwrap();
        let nested = root.join("not-yet-created");
        assert!(import(root, root.to_str().unwrap()).is_err());
        assert!(import(root, nested.to_str().unwrap()).is_err());
        assert!(!nested.exists());
        assert_eq!(std::fs::read_dir(root).unwrap().count(), 1);
    }

    #[test]
    fn an_oversized_draft_never_creates_a_project() {
        let root = tempfile::tempdir().unwrap();
        let draft = root.path().join("draft");
        std::fs::create_dir(&draft).unwrap();
        let edit = serde_json::json!({
            "tracks": [],
            "canvas_config": {"width": corecut_core::frame::MAX_SIDE + 1, "height": 720}
        });
        std::fs::write(draft.join("draft_content.json"), edit.to_string()).unwrap();
        let target = root.path().join("projects");
        assert!(import(&draft, target.to_str().unwrap()).is_err());
        assert!(!target.exists());
    }

    #[cfg(unix)]
    #[test]
    fn a_manual_import_ignores_linked_edits_and_timeline_folders() {
        use std::os::unix::fs::symlink;
        let dir = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let foreign = other.path().join("draft_info.json");
        std::fs::write(&foreign, r#"{"tracks":[]}"#).unwrap();
        symlink(&foreign, dir.path().join("draft_content.json")).unwrap();
        assert!(!is_draft(dir.path()));
        assert!(read(dir.path()).is_err());
        std::fs::write(dir.path().join("draft_info.json"), r#"{"tracks":[]}"#).unwrap();
        std::fs::write(
            other.path().join("project.json"),
            r#"{"main_timeline_id":"A","timelines":[{"id":"A","name":"Other"}]}"#,
        )
        .unwrap();
        symlink(other.path(), dir.path().join("Timelines")).unwrap();
        assert!(read(dir.path()).unwrap().timelines[0].name.is_empty());
    }

    #[test]
    fn documented_example_opens_as_two_editable_titles() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../examples/migration/Harbor");
        let doc = import_draft(&read(&dir).unwrap()).unwrap().document;
        assert_eq!(doc.lanes.len(), 2);
        assert_eq!(doc.items.len(), 2);
        assert_eq!(
            doc.lanes
                .iter()
                .filter(|(_, l)| l.captions.is_some())
                .count(),
            1
        );
        assert_eq!(doc.media.len(), 0);
    }

    #[test]
    fn installed_treatments_are_addressable_by_kind_and_name() {
        for package in Catalogue::builtin()
            .packages()
            .filter(|p| p.folder.is_none())
        {
            let name = &package.manifest.effect.name;
            let kind = package.kind();
            let material = serde_json::json!({"name":name});
            assert_eq!(match_package(&material, kind), Some(package.id()), "{name}");
        }
    }

    #[test]
    fn newest_draft_is_local_and_import_leaves_it_unchanged() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("Drafts");
        let dest = dir.path().join("Projects");
        for name in ["Older", "Newer", "Partial", ".Hidden"] {
            let folder = root.join(name);
            std::fs::create_dir_all(&folder).unwrap();
            let path = folder.join("draft_content.json");
            let json = if name == "Partial" {
                ""
            } else {
                r#"{"tracks":[]}"#
            };
            std::fs::write(&path, json).unwrap();
            if name == "Older" {
                std::fs::File::options()
                    .write(true)
                    .open(&path)
                    .unwrap()
                    .set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_secs(100000))
                    .unwrap();
            }
        }
        let latest = latest_draft(&root).unwrap();
        assert_eq!(latest, root.join("Newer"));
        std::fs::create_dir(&dest).unwrap();
        let first = import(&latest, dest.to_str().unwrap()).unwrap();
        let second = import(&latest, dest.to_str().unwrap()).unwrap();
        assert_ne!(first.project.path, second.project.path);
        assert!(
            Path::new(&first.project.path)
                .join("Import report.txt")
                .is_file()
        );
        assert_eq!(
            std::fs::read_to_string(latest.join("draft_content.json")).unwrap(),
            r#"{"tracks":[]}"#
        );
        assert_eq!(std::fs::read_dir(latest).unwrap().count(), 1);
    }

    #[test]
    fn migration_keeps_sound_below_video_and_maps_local_materials() {
        let edit = serde_json::json!({
            "materials":{
                "videos":[{"id":"v","path":"sample.mp4","duration":4_000_000,"is_replaceable":true}],
                "audios":[{"id":"a","path":"voice.wav","duration":4_000_000}],
                "stickers":[{"id":"s","path":"logo.png","width":72,"height":72}],
                "texts":[{"id":"c","type":"subtitle","content":r#"{"text":"Hello","styles":[{"bold":false,"italic":true}]}"#}],
                "filters":[{"id":"f","name":"Mono"}],
                "effects":[{"id":"adjust","type":"brightness","value":0.25}],
                "video_effects":[{"id":"blur","name":"Gaussian Blur"}],
                "transitions":[{"id":"t","name":"Dissolve","duration":250000}],
                "audio_fades":[{"id":"fade","fade_in_duration":500000}],
            },
            "tracks":[
                {"type":"video","segments":[{"material_id":"v","target_timerange":{"start":0,"duration":1000000},
                    "extra_material_refs":["f","blur","adjust","t"],"clip":{"flip":{"horizontal":true}}},
                    {"material_id":"v","target_timerange":{"start":1000000,"duration":1000000}}]},
                {"type":"audio","segments":[{"material_id":"a","target_timerange":{"start":0,"duration":2000000},"extra_material_refs":["fade"]}]},
                {"type":"sticker","segments":[{"material_id":"s","target_timerange":{"start":0,"duration":2000000}}]},
                {"type":"text","segments":[{"material_id":"c","target_timerange":{"start":0,"duration":1000000}}]}
            ]
        });
        let imported = import_draft(&Draft {
            name: "Reel".into(),
            folder: ".".into(),
            timelines: vec![DraftTimeline {
                name: String::new(),
                edit,
            }],
        })
        .unwrap();
        let doc = imported.document;
        assert_eq!(doc.items.len(), 5, "{:?}", imported.notes);
        assert!(doc.media.iter().any(|(_, m)| m.placeholder));
        let lanes: Vec<_> = doc
            .lanes
            .index()
            .of(doc.view.showing.unwrap())
            .map(|(id, _)| id)
            .collect();
        assert_eq!(lanes.len(), 4);
        let first = |lane| {
            doc.items
                .get(doc.items.index().on_lane(lane).next().unwrap().0)
                .unwrap()
        };
        assert!(first(lanes[0]).sound.fade_in.get() > 0);
        let video = first(lanes[1]);
        assert!(video.picture.flip_h);
        assert_eq!(video.effects.len(), 3, "{:?}", imported.notes);
        assert!(doc.items.iter().any(|(_, item)| item.cut_in.is_some()));
        assert!(doc.lanes.get(lanes[3]).unwrap().captions.is_some());
        assert!(
            matches!(&first(lanes[3]).content,Content::Title(t) if t.italic && t.content=="Hello")
        );
    }

    #[test]
    fn no_remote_cloud_download_or_unknown_substitution() {
        let edit = serde_json::json!({"materials":{"audios":[{"id":"song","path":"https://example.invalid/music"}],
            "video_effects":[{"id":"fx","name":"unrecognized item"}]},
            "tracks":[{"type":"effect","segments":[{"material_id":"fx","target_timerange":{"start":0,"duration":1_000_000}}]}]});
        let imported = import_draft(&Draft {
            name: "Test".into(),
            folder: ".".into(),
            timelines: vec![DraftTimeline {
                name: String::new(),
                edit,
            }],
        })
        .unwrap();
        assert_eq!(imported.document.media.len(), 0);
        assert_eq!(imported.document.items.len(), 0);
        assert!(imported.notes.iter().any(|s| s.contains("unmatched")));
    }

    /// Every draft CapCut has on this machine imports, into a scratch
    /// folder, and opens. Ignored: it needs CapCut's drafts, and reads
    /// them where CapCut keeps them. `cargo test -p corecut-host --lib
    /// capcut -- --ignored --nocapture`.
    #[test]
    #[ignore = "needs CapCut's drafts on this machine"]
    fn the_drafts_on_this_machine_import() {
        let Some(drafts) = drafts_folder() else {
            eprintln!("no CapCut drafts here");
            return;
        };
        let location = std::env::temp_dir().join(format!("corecut-capcut-{}", std::process::id()));
        std::fs::create_dir_all(&location).expect("a scratch folder");
        for entry in std::fs::read_dir(&drafts).expect("the drafts").flatten() {
            let folder = entry.path();
            if !is_draft(&folder) {
                continue;
            }
            match import(&folder, &location.to_string_lossy()) {
                Ok(import) => {
                    let session =
                        crate::session::Session::open_info(&import.project).expect("opens");
                    let document = session.document();
                    eprintln!(
                        "{}: {} timeline(s), {} clip(s), {} media; notes: {:?}",
                        folder.display(),
                        document.sequences.len(),
                        document.items.len(),
                        document.media.len(),
                        import.notes
                    );
                }
                Err(error) => eprintln!("{}: {error}", folder.display()),
            }
        }
        let _ = std::fs::remove_dir_all(&location);
    }

    /// A draft of one video clip and one title imports as a timeline in
    /// the draft's frame, the clip on the main lane where CapCut had it.
    #[test]
    fn a_draft_of_a_clip_and_a_title_imports() {
        let edit = serde_json::json!({
            "canvas_config": {"width": 1080, "height": 1920},
            "fps": 30.0,
            "materials": {
                "videos": [{"id": "v1", "path": "/footage/a.mp4", "type": "video",
                            "duration": 10_000_000, "width": 1920, "height": 1080}],
                "texts": [{"id": "t1", "content": "{\"text\":\"Hello\"}"}]
            },
            "tracks": [
                {"type": "video", "segments": [{"material_id": "v1",
                    "target_timerange": {"start": 0, "duration": 4_000_000},
                    "source_timerange": {"start": 2_000_000, "duration": 4_000_000},
                    "speed": 1.0, "volume": 0.5}]},
                {"type": "text", "segments": [{"material_id": "t1",
                    "target_timerange": {"start": 1_000_000, "duration": 2_000_000}}]}
            ]
        });
        let draft = Draft {
            name: "Reel".to_owned(),
            folder: "/drafts/reel".to_owned(),
            timelines: vec![DraftTimeline {
                name: String::new(),
                edit,
            }],
        };
        let imported = import_draft(&draft).expect("imports");
        assert_eq!(imported.frame.width.get(), 1080);
        assert_eq!(imported.document.media.len(), 1);
        assert_eq!(imported.document.items.len(), 2);
        let sequence = imported.document.view.showing.expect("a timeline shows");
        let main = imported
            .document
            .lanes
            .index()
            .of(sequence)
            .next()
            .expect("a lane")
            .0;
        let (clip, start, _) = imported
            .document
            .items
            .index()
            .on_lane(main)
            .next()
            .expect("the clip is on the main lane");
        assert_eq!(start, Tick::ZERO);
        let clip = imported.document.items.get(clip).expect("there");
        assert_eq!(clip.sound.volume.value, 0.5);
        assert!(imported.document.items.iter().any(|(_, item)| matches!(
            &item.content,
            Content::Title(title) if title.content == "Hello"
        )));
    }

    #[test]
    fn a_folder_without_a_draft_is_said_to_be_one() {
        let error = read(Path::new("/nonexistent/folder")).expect_err("refused");
        assert!(error.contains("not a CapCut draft"), "{error}");
    }
}
