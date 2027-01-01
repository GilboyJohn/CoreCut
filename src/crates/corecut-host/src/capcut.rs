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
    SequenceId, Take, TimeMap, Title,
};
use corecut_doc::model::{CaptionLook, Color, ColorSpace, CutIn, Effect, EffectId, Entry};
use corecut_doc::{Document, Tick, TickDur, TickLen};
use corecut_effects::{Catalogue, Kind};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

use crate::projects::{self, ProjectInfo};

mod animation;
mod expand;
mod links;
pub mod onboarding;
pub(crate) mod presets;
#[cfg(test)]
mod regression;
mod review;
pub mod shortcuts;
mod source_grade;
mod titles;
mod treatments;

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
    details: String,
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

use treatments::match_package;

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
        "white" | "whites" => "whites",
        "black" | "blacks" => "blacks",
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
fn timeline_frame(edit: &Value, fallback: &Frame) -> Result<Frame, String> {
    let dimension = |key: &str, default: u32| {
        number(edit, &["canvas_config", key])
            .filter(|n| *n >= 1.)
            .map_or(default, |n| n as u32)
    };
    let width = dimension("width", fallback.width.get());
    let height = dimension("height", fallback.height.get());
    if width.max(height) > corecut_core::frame::MAX_SIDE {
        return Err("The draft canvas exceeds CoreCut's maximum frame size.".to_owned());
    }
    let rate = edit["fps"]
        .as_f64()
        .and_then(|n| corecut_doc::Rate::from_decimal(n).ok())
        .unwrap_or(fallback.rate);
    Ok(Frame {
        width: std::num::NonZeroU32::new(width).unwrap_or(std::num::NonZeroU32::MIN),
        height: std::num::NonZeroU32::new(height).unwrap_or(std::num::NonZeroU32::MIN),
        rate,
        ..fallback.clone()
    })
}

fn import_draft(draft: &Draft) -> Result<Imported, String> {
    import_with_probe(draft, local_video_info)
}

/// AddMedia identifies a file by path. A CapCut video and its original
/// sound can name that same file, even across different tabs. Keep the
/// video's metadata in the bin and the choice of streams on each cut.
fn share_video(document: &mut Document<Model>, id: MediaId, incoming: Media) -> Result<(), String> {
    let previous = document.media.get(id).ok_or("missing imported file")?;
    let sound_first = previous.kind == MediaKind::Audio;
    let mut length = previous.length.max(incoming.length);
    let mut edit = document.begin("Import", corecut_doc::Origin(0));
    // Only the first encounter of the other role needs to revisit
    // earlier placements. Never turn a silent picture into a second mix.
    for key in document.items.index().using_media(id) {
        let Some(item) = document.items.get(key) else {
            continue;
        };
        let Content::Media(cut) = &item.content else {
            continue;
        };
        if cut.media != id {
            continue;
        }
        if previous.length.is_none()
            && length.is_some()
            && let Some(end) = cut.time.source_at(item.offset + item.len)
        {
            // A newly reported duration must cover any earlier trims.
            length = length.max(TickLen::new(end.get()));
        }
        if sound_first {
            edit.items
                .update(key, |item| {
                    if let Content::Media(cut) = &mut item.content {
                        cut.take = Take::Sound;
                    }
                })
                .map_err(|e| e.to_string())?;
        } else if !previous.has_sound {
            edit.items
                .update(key, |item| item.sound.muted = true)
                .map_err(|e| e.to_string())?;
        }
    }
    edit.media
        .update(id, |file| {
            if sound_first {
                *file = incoming;
            }
            file.has_sound = true;
            file.length = length;
        })
        .map_err(|e| e.to_string())?;
    *document = edit.commit().map_err(|e| e.to_string())?.into_document();
    Ok(())
}

fn import_with_probe(
    draft: &Draft,
    mut probe: impl FnMut(&Path) -> Option<VideoInfo>,
) -> Result<Imported, String> {
    let first = &draft.timelines.first().ok_or("No editable timeline.")?.edit;
    let frame = timeline_frame(first, &Frame::hd())?;
    let mut document = Document::<Model>::new();
    let mut notes: Vec<String> = Vec::new();
    let mut review = review::Report::default();
    let mut summary = |what: &str| {
        if !notes.iter().any(|kept| kept == what) {
            notes.push(what.to_owned());
        }
    };
    let made = |document: &mut Document<Model>, command: Command| -> Result<Applied, String> {
        let (after, applied) = commands::made(document, &command).map_err(|e| e.to_string())?;
        *document = after;
        Ok(applied)
    };

    let mut files = HashMap::new();
    let mut offline = HashSet::new();
    let mut probes = HashMap::new();
    let mut resolved = HashMap::<String, String>::new();
    let mut budget = expand::Budget::default();
    let mut links = links::Resolver::new(Path::new(&draft.folder));
    for (tab, timeline) in draft.timelines.iter().enumerate() {
        let frame = timeline_frame(&timeline.edit, &frame)?;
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
        let tracks = expand::tracks(&timeline.edit, frame.rate, &mut budget, &mut summary)?;
        for (place, clips) in tracks.into_iter().enumerate() {
            let existing = document
                .lanes
                .index()
                .of(sequence)
                .nth(place)
                .map(|(lane, _)| lane);
            let lane: LaneId = if let Some(lane) = existing {
                lane
            } else {
                made(&mut document, Command::AddTrack { bottom: false })?;
                document
                    .lanes
                    .index()
                    .of(sequence)
                    .last()
                    .ok_or("no track was made")?
                    .0
            };
            let mut pending: Option<(Tick, &'static str, TickLen, &Value)> = None;
            for clip in clips {
                review.start(tab, place, clip.start);
                let mut note = |what: &str| {
                    summary(what);
                    review.issue(what);
                };
                if clip.layers.iter().any(|layer| layer.missing_refs) {
                    note("missing material reference on this clip or its parent");
                }
                let Some(len) = TickLen::new(clip.end - clip.start) else {
                    note("invalid clip timing");
                    continue;
                };
                let leaf = clip.leaf();
                let material = clip.material.raw;
                let group = clip.material.group;
                let mut silent_picture = false;
                let media = match group {
                    "videos" | "audios" | "stickers" => {
                        let path = match links.source_path(group, material, &mut note) {
                            Some(path) => path,
                            None if group == "audios"
                                && material["type"] == "sound"
                                && material["path"].as_str().unwrap_or("").trim().is_empty() =>
                            {
                                // A sound ID without local bytes is still an edit.
                                // Keep its cuts, fades and gain in a replaceable
                                // slot. Never substitute a sound by display name.
                                note(
                                    "sound recording unavailable, replace the silent sound slot before export",
                                );
                                String::new()
                            }
                            None => {
                                note("cloud or missing media");
                                continue;
                            }
                        };
                        // Repeated placements reuse the resolved path and media
                        // entry, including any inferred audio stream flag.
                        let path = if path.is_empty() {
                            path
                        } else if let Some(previous) = resolved.get(&path) {
                            previous.clone()
                        } else {
                            if !direct_path(Path::new(&path), false) {
                                note("linked, inaccessible or non-file media paths were skipped");
                                continue;
                            }
                            let result = links.resolve(path.clone(), &mut note);
                            resolved.insert(path, result.clone());
                            result
                        };
                        if group == "stickers"
                            && !matches!(
                                Path::new(&path)
                                    .extension()
                                    .and_then(|v| v.to_str())
                                    .unwrap_or_default()
                                    .to_ascii_lowercase()
                                    .as_str(),
                                "png" | "jpg" | "jpeg" | "webp"
                            )
                        {
                            note("animated or packaged stickers");
                            continue;
                        }
                        let kind = match group {
                            "audios" => MediaKind::Audio,
                            "stickers" => MediaKind::Image,
                            _ if material["type"] == "photo" => MediaKind::Image,
                            _ => MediaKind::Video,
                        };
                        // Only repeated placements of this specific missing
                        // source may share its replacement slot.
                        let slot = path.is_empty().then(|| std::ptr::from_ref(material));
                        let key = (path.clone(), kind.clone(), slot);
                        // A later cut can be the first one to request HDR
                        // conversion. Share the header check with legacy
                        // audio discovery and cache failures as well.
                        let audio = material["has_audio"].as_bool();
                        let hdr = kind == MediaKind::Video
                            && source_grade::hdr_requested(leaf.segment, &frame);
                        let info = if hdr
                            || (kind == MediaKind::Video
                                && audio.is_none()
                                && !files.contains_key(&key))
                        {
                            *probes
                                .entry(path.clone())
                                .or_insert_with(|| probe(Path::new(&path)))
                        } else {
                            None
                        };
                        let (id, has_sound) = if let Some(&entry) = files.get(&key) {
                            entry
                        } else {
                            let missing = slot.is_none()
                                && !local(Path::new(&path)).is_some_and(|m| m.is_file());
                            let size = corecut_doc::model::Size::new(
                                number(material, &["width"]).unwrap_or(0.) as u32,
                                number(material, &["height"]).unwrap_or(0.) as u32,
                            );
                            let has_sound = kind == MediaKind::Audio
                                || (kind == MediaKind::Video
                                    && audio.or_else(|| info.map(|v| v.audio)).unwrap_or(true));
                            let media = Media {
                                name: links::media_name(&path, group, material),
                                path,
                                length: if kind == MediaKind::Image {
                                    None
                                } else {
                                    material["duration"]
                                        .as_i64()
                                        .and_then(|d| expand::ticks(d, leaf.rate))
                                        .and_then(TickLen::new)
                                },
                                has_sound,
                                size: if kind == MediaKind::Audio { None } else { size },
                                kind: kind.clone(),
                                placeholder: slot.is_some()
                                    || material["is_replaceable"] == true
                                    || material["is_placeholder"] == true,
                                ..Media::default()
                            };
                            let other = match kind {
                                MediaKind::Video => Some(MediaKind::Audio),
                                MediaKind::Audio if slot.is_none() => Some(MediaKind::Video),
                                _ => None,
                            }
                            .and_then(|other| files.get(&(media.path.clone(), other, None)));
                            let id = if let Some(&(id, _)) = other {
                                share_video(&mut document, id, media)?;
                                id
                            } else {
                                made(&mut document, Command::AddMedia { media })?
                                    .created
                                    .and_then(|id| id.typed())
                                    .ok_or("no media entry was made")?
                            };
                            files.insert(key, (id, has_sound));
                            if missing {
                                offline.insert(id);
                            }
                            (id, has_sound)
                        };
                        silent_picture = kind == MediaKind::Video
                            && !has_sound
                            && document.media.get(id).is_some_and(|m| m.has_sound);
                        if offline.contains(&id) {
                            note(
                                "missing or unavailable local media retained for manual relinking",
                            );
                        }
                        Some((id, kind, hdr && info.is_some_and(|v| v.hlg)))
                    }
                    _ => None,
                };
                let mut draft_doc = document.begin("Import", corecut_doc::Origin(0));
                let mut title_lift = 0.;
                let content = if let Some((id, kind, hlg)) = media {
                    if hlg
                        && draft_doc
                            .media
                            .get(id)
                            .is_some_and(|m| m.color != ColorSpace::Hlg)
                    {
                        draft_doc
                            .media
                            .update(id, |m| m.color = ColorSpace::Hlg)
                            .map_err(|e| e.to_string())?;
                    }
                    let mut cut = MediaCut::whole(id);
                    if kind == MediaKind::Audio
                        && draft_doc
                            .media
                            .get(id)
                            .is_some_and(|m| m.kind == MediaKind::Video)
                    {
                        cut.take = Take::Sound;
                    }
                    if kind != MediaKind::Image {
                        let Some((source, required)) = leaf
                            .source_at(clip.start)
                            .zip(leaf.required(clip.start, len.get()))
                        else {
                            note("out-of-range source timing");
                            continue;
                        };
                        cut.time = TimeMap::Linear {
                            src_in: Tick::new(source),
                            speed: leaf.pace,
                        };
                        // A duration in a cache row can be shorter than the
                        // recorded cut. Keep its media reference and the full
                        // source window including the last fractional sample.
                        let bound = required.max(leaf.source_end.unwrap_or(0));
                        if let Some(length) = draft_doc.media.get(id).and_then(|m| m.length)
                            && length.get() < bound
                        {
                            if bound - length.get() > corecut_doc::TICKS_PER_SECOND / 1_000 {
                                note(
                                    "media duration metadata shorter than the edit; verify the source ending",
                                );
                            }
                            draft_doc
                                .media
                                .update(id, |m| m.length = TickLen::new(bound))
                                .map_err(|e| e.to_string())?;
                        }
                    }
                    Content::Media(cut)
                } else if matches!(group, "texts" | "captions") {
                    note("text styling and font layout may differ");
                    let (title, lift) = titles::parse(material, &frame, &mut note);
                    title_lift = lift;
                    Content::Title(title)
                } else if let Some(kind) = clip.material.kind() {
                    if kind == Kind::Transition {
                        if !treatments::active(material) {
                            note("disabled standalone transition");
                            continue;
                        }
                        let Some(package) = match_package(material, kind) else {
                            note("unmatched transitions");
                            continue;
                        };
                        Content::Transition(treatments::effect(
                            draft_doc.mint::<EffectId>().map_err(|e| e.to_string())?,
                            material,
                            package,
                            &mut note,
                        ))
                    } else if kind == Kind::Audio {
                        Content::SoundLayer
                    } else {
                        Content::Layer
                    }
                } else {
                    note("unsupported clips or missing media");
                    continue;
                };
                let mut item = Item::new(lane, Tick::new(clip.start), len, content);
                item.sound.muted = silent_picture;
                // Reused media may have different sound labels at each placement.
                if group == "audios"
                    && let Content::Media(cut) = &item.content
                    && let Some(source) = draft_doc.media.get(cut.media)
                {
                    item.name = links::media_name(&source.path, group, material);
                }
                if let Some((edge, package, duration, transition)) = pending.take() {
                    if edge == item.start {
                        item.cut_in = Some(CutIn {
                            effect: treatments::effect(
                                draft_doc.mint::<EffectId>().map_err(|e| e.to_string())?,
                                transition,
                                package,
                                &mut note,
                            ),
                            len: duration.min(len),
                        });
                    } else {
                        note("transitions across gaps");
                    }
                }
                animation::apply(&mut item, &clip, &frame, &mut note);
                if title_lift > 0. {
                    titles::align_baseline(&mut item.picture, title_lift, &frame);
                }
                let next = treatments::apply(&mut draft_doc, &mut item, &clip, &frame, &mut note)?;
                if matches!(item.content, Content::Layer | Content::SoundLayer)
                    && item.effects.is_empty()
                    && item.filters.is_empty()
                {
                    note("unsupported effect-only clip");
                    continue;
                }
                if (group == "captions"
                    || matches!(material["type"].as_str(), Some("subtitle" | "caption")))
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
                let id = draft_doc.mint::<ItemId>().map_err(|e| e.to_string())?;
                draft_doc
                    .items
                    .insert(id, item)
                    .map_err(|e| e.to_string())?;
                match draft_doc.commit() {
                    Ok(commit) => {
                        document = commit.into_document();
                        if let Some(saved) = document.items.get(id) {
                            let silent = group == "audios"
                                && saved.media().any(|source| {
                                    document
                                        .media
                                        .get(source)
                                        .is_some_and(|m| m.path.is_empty())
                                });
                            review.saved(saved, group, material, silent);
                        }
                        pending = next;
                    }
                    Err(_) => note("clips that do not fit where CapCut had them"),
                }
            }
            if let Some((edge, ..)) = pending {
                summary("transitions without an incoming clip");
                review.missing_cut(tab, place, edge);
            }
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
        details: review.finish(budget.unresolved),
    })
}

/// CapCut's drafts on this machine, where it keeps them: the folder holding
/// one folder a draft. `None` where there is none.
pub fn drafts_folder() -> Option<PathBuf> {
    draft_roots().into_iter().next()
}

fn draft_roots() -> Vec<PathBuf> {
    let under = |base: Option<PathBuf>, tail: &str| base.map(|base| base.join(tail));
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let candidates = [
        // The download from capcut.com, then the App Store's, which is
        // sandboxed into a container of its own.
        under(home.clone(), "Movies/CapCut/User Data"),
        under(
            home,
            "Library/Containers/com.lemon.lvoverseas/Data/Movies/CapCut/User Data",
        ),
        under(
            std::env::var_os("LOCALAPPDATA").map(PathBuf::from),
            "CapCut/User Data",
        ),
    ];
    candidates
        .into_iter()
        .flatten()
        .filter(|user| user.is_absolute() && direct_path(user, true))
        .flat_map(|user| onboarding::local_roots(&user))
        .collect()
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
    regular_entry(path.symlink_metadata().ok()?)
}

fn regular_entry(meta: std::fs::Metadata) -> Option<std::fs::Metadata> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return None;
        }
    }
    (!meta.is_symlink()).then_some(meta)
}

/// Check from the root down, before even probing a media or archive file.
/// A missing tail is safe to retain as an offline media reference. A link
/// or reparse point anywhere on the existing prefix is never followed.
fn direct_path(path: &Path, directory: bool) -> bool {
    use std::path::Component;
    if path.as_os_str().is_empty() || path.components().any(|c| matches!(c, Component::ParentDir)) {
        return false;
    }
    let Ok(path) = std::path::absolute(path) else {
        return false;
    };
    #[cfg(windows)]
    {
        use std::path::Prefix;
        use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;
        let Some(Component::Prefix(prefix)) = path.components().next() else {
            return false;
        };
        let (Prefix::Disk(letter) | Prefix::VerbatimDisk(letter)) = prefix.kind() else {
            return false;
        };
        let root = [u16::from(letter), u16::from(b':'), u16::from(b'\\'), 0];
        // SAFETY: root is a NUL-terminated UTF-16 drive root. Reject mapped
        // network drives, unknown drives and unavailable roots before lookup.
        if !matches!(unsafe { GetDriveTypeW(root.as_ptr()) }, 2 | 3 | 5 | 6) {
            return false;
        }
    }
    let mut current = PathBuf::new();
    let mut missing = false;
    for part in path.components() {
        current.push(part.as_os_str());
        let Component::Normal(name) = part else {
            continue;
        };
        #[cfg(windows)]
        {
            let name = name.to_string_lossy();
            let device = name
                .split('.')
                .next()
                .unwrap_or_default()
                .trim_end()
                .to_ascii_uppercase();
            if name.ends_with(['.', ' '])
                || name.contains(':')
                || matches!(
                    device.as_str(),
                    "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
                )
                || (device.starts_with("COM") || device.starts_with("LPT"))
                    && device[3..].chars().count() == 1
                    && device.ends_with([
                        '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '\u{00b9}', '\u{00b2}',
                        '\u{00b3}',
                    ])
            {
                return false;
            }
        }
        #[cfg(not(windows))]
        let _ = name;
        if missing {
            continue;
        }
        match current.symlink_metadata() {
            Ok(m) => {
                let Some(meta) = regular_entry(m) else {
                    return false;
                };
                if current == path && !directory {
                    return meta.is_file();
                }
                if !meta.is_dir() {
                    return false;
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound && !directory => missing = true,
            Err(_) => return false,
        }
    }
    directory || missing
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct VideoInfo {
    audio: bool,
    hlg: bool,
}

/// Older saves can omit the sound flag. Never submit a playlist or arbitrary
/// draft reference to the decoder. Check the resolved file (which may be an
/// archive recovery) and its container header before the file-only probe.
/// Unavailable or unreadable footage retains the legacy relinking default.
fn local_video_info(path: &Path) -> Option<VideoInfo> {
    use std::io::Read;
    let matches_header: fn(&[u8]) -> bool =
        match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
            "mp4" | "m4v" | "mov" | "3gp" => {
                |h| matches!(h.get(4..8), Some(b"ftyp" | b"moov" | b"mdat" | b"wide"))
            }
            "mkv" | "webm" => |h| h.starts_with(b"\x1aE\xdf\xa3"),
            "avi" => |h| h.starts_with(b"RIFF") && h.get(8..12) == Some(b"AVI "),
            "ts" | "mts" | "m2ts" | "mpegts" => |h| {
                [[0, 188, 376], [4, 196, 388]]
                    .iter()
                    .any(|row| row.iter().all(|&i| h.get(i) == Some(&0x47)))
            },
            "mpg" | "mpeg" => |h| h.starts_with(b"\0\0\x01\xba"),
            "flv" => |h| h.starts_with(b"FLV\x01"),
            _ => return None,
        };
    if !direct_path(path, false) || !local(path)?.is_file() {
        return None;
    }
    let mut header = [0; 512];
    let len = std::fs::File::open(path).ok()?.read(&mut header).ok()?;
    if !matches_header(&header[..len]) {
        return None;
    }
    let info = corecut_media::probe(path).ok()?;
    info.video.map(|video| VideoInfo {
        audio: info.audio.is_some(),
        hlg: video.signal == corecut_core::frame::Signal::Hlg,
    })
}

/// Find the newest direct, local draft by the saved edit's timestamp.
/// Ignore links, junctions, backups in subdirectories and incomplete files.
pub fn latest_draft(root: &Path) -> Option<PathBuf> {
    newest_candidates(&[root]).pop()
}

// Keep both the candidate count and the combined bytes examined bounded.
// Only direct draft folders qualify. Ties are resolved by path, as before.
fn newest_candidates(roots: &[&Path]) -> Vec<PathBuf> {
    use std::cmp::Reverse;
    use std::collections::BinaryHeap;
    const LIMIT: usize = 128;
    let mut latest = BinaryHeap::new();
    let mut seen = HashSet::new();
    roots
        .iter()
        .copied()
        .filter(|root| direct_path(root, true) && seen.insert(*root))
        .flat_map(|root| std::fs::read_dir(root).into_iter().flatten())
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
        .for_each(|candidate| {
            latest.push(Reverse(candidate));
            if latest.len() > LIMIT {
                latest.pop();
            }
        });
    let mut result = Vec::with_capacity(latest.len());
    while let Some(Reverse((_, path))) = latest.pop() {
        result.push(path);
    }
    result
}

/// Whether `folder` is a CapCut draft.
pub fn is_draft(folder: &Path) -> bool {
    local(folder).is_some_and(|m| m.is_dir())
        && DRAFT_FILES
            .iter()
            .any(|file| local(&folder.join(file)).is_some_and(|m| m.is_file()))
}

/// A JSON file of the draft's, or `None` when it is missing.
fn json(path: &Path, remaining: &mut u64) -> Option<Result<Value, String>> {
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
    if info.len() > *remaining {
        *remaining = 0;
        return Some(Err("Combined draft JSON exceeds the import limit.".into()));
    }
    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .ok()?
        .take(MAX_JSON.min(*remaining) + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    if bytes.len() as u64 > MAX_JSON {
        return Some(Err("Draft JSON is larger than 128 MiB.".to_owned()));
    }
    *remaining = remaining.saturating_sub(bytes.len() as u64);
    if *remaining == 0 {
        return Some(Err("Combined draft JSON exceeds the import limit.".into()));
    }
    Some(serde_json::from_slice(&bytes).map_err(|_| {
        "This file is not readable draft JSON. It may be encrypted, damaged or incomplete. Choose another draft folder or export your own media from CapCut.".to_owned()
    }))
}

/// The edit in `folder`: its first draft file there.
fn edit_in(folder: &Path, remaining: &mut u64) -> Option<Result<Value, String>> {
    local(folder)?.is_dir().then_some(())?;
    DRAFT_FILES
        .iter()
        .find_map(|file| json(&folder.join(file), remaining))
}

/// Reads the draft in `folder`: its name and every timeline it has, the
/// one CapCut opens first first.
pub fn read(folder: &Path) -> Result<Draft, String> {
    let mut remaining = DRAFT_BUDGET;
    read_with_budget(folder, &mut remaining)
}

const DRAFT_BUDGET: u64 = 256 * 1024 * 1024 + 1;

fn read_with_budget(folder: &Path, remaining: &mut u64) -> Result<Draft, String> {
    if !direct_path(folder, true) {
        return Err("Choose a direct local draft folder without linked directories.".into());
    }
    let main = edit_in(folder, remaining).ok_or_else(|| {
        format!(
            "{} is not a CapCut draft. Choose the project folder containing draft_content.json or draft_info.json. To use an exported video, import it as media.",
            folder.display()
        )
    })??;
    if !main.get("tracks").is_some_and(Value::is_array) {
        return Err("This file does not contain an editable draft timeline.".to_owned());
    }
    let meta = json(&folder.join("draft_meta_info.json"), remaining).and_then(Result::ok);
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
        .and_then(|_| json(&index.join("project.json"), remaining))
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
        for (position, entry) in entries.enumerate() {
            if position >= 4096 || timelines.len() >= 256 {
                return Err("Too many timeline entries in this draft.".into());
            }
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
                && let Some(Ok(edit)) = edit_in(&index.join(id), remaining)
                && edit.get("tracks").is_some_and(Value::is_array)
            {
                timelines.push(DraftTimeline { name, edit });
            }
        }
    }
    if *remaining == 0 {
        return Err("Combined draft JSON exceeds the import limit.".into());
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
    /// Number of newer drafts skipped when importing from Home.
    pub skipped_newer: usize,
}

/// Prefer the newest compatible local edit. Only reading and converting are
/// retried. A write error must never silently select a different project.
/// Return None for the manual folder picker when no candidate is compatible.
pub fn import_latest(root: &Path, location: &str) -> Option<Result<Import, String>> {
    import_newest(&[root], location)
}

/// Home searches CapCut’s dedicated local draft folders together. A newer
/// unreadable save in a custom folder cannot hide an older readable edit.
pub fn import_home(location: &str) -> Option<Result<Import, String>> {
    let roots = draft_roots();
    import_newest(
        &roots.iter().map(PathBuf::as_path).collect::<Vec<_>>(),
        location,
    )
}

fn import_newest(roots: &[&Path], location: &str) -> Option<Result<Import, String>> {
    let mut remaining = DRAFT_BUDGET;
    for (skipped, folder) in newest_candidates(roots).into_iter().rev().enumerate() {
        if remaining == 0 {
            break;
        }
        let Ok(draft) = read_with_budget(&folder, &mut remaining) else {
            continue;
        };
        let Ok(mut imported) = import_draft(&draft) else {
            continue;
        };
        if skipped > 0 {
            imported.notes.insert(0, format!(
                "Opened an earlier local draft. Skipped {skipped} newer draft(s) that CoreCut could not read or convert. Check the project name before editing."
            ));
        }
        // Protect every draft folder, including the skipped ones.
        return Some(save_import(roots, location, imported, skipped));
    }
    None
}

/// Imports the CapCut draft in `folder` as a new project under `location`,
/// in a folder named after the draft - "Reel", then "Reel 2" if that is
/// taken - and writes its whole document there.
pub fn import(folder: &Path, location: &str) -> Result<Import, String> {
    let draft = read(folder)?;
    let imported = import_draft(&draft)?;
    save_import(&[folder], location, imported, 0)
}

fn save_import(
    folders: &[&Path],
    location: &str,
    imported: Imported,
    skipped_newer: usize,
) -> Result<Import, String> {
    // Check the nearest existing ancestor before creating any directories.
    // A user can select the source itself or a link pointing back into it.
    let destination = std::path::absolute(location).map_err(|e| e.to_string())?;
    let mut existing = destination.as_path();
    while !existing.try_exists().map_err(|e| e.to_string())? {
        existing = existing.parent().ok_or("Choose a project folder.")?;
    }
    let existing = existing.canonicalize().map_err(|e| e.to_string())?;
    for folder in folders {
        let source = folder.canonicalize().map_err(|e| e.to_string())?;
        if existing.starts_with(&source) {
            return Err("Choose a project folder outside the original draft.".to_owned());
        }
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
        "capcut: imported local project ({} timeline(s), {} media)",
        imported.document.sequences.len(),
        imported.document.media.len()
    );
    for note in &imported.notes {
        log::info!("capcut: review: {note}");
    }
    let report = format!(
        "CoreCut migration report\n{} timeline(s), {} linked media, {} timeline items.\nOriginal files stay in place. Check media links and compare the preview with the source.\n{}\n\n{}",
        imported.document.sequences.len(),
        imported.document.media.len(),
        imported.document.items.len(),
        imported
            .notes
            .iter()
            .map(|note| format!("- {note}"))
            .collect::<Vec<_>>()
            .join("\n"),
        imported.details,
    );
    if let Err(error) = std::fs::write(Path::new(&project.path).join("Import report.txt"), report) {
        log::warn!("capcut: could not save migration notes: {error}");
    }
    Ok(Import {
        project,
        notes: imported.notes,
        skipped_newer,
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
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .ancestors()
            .nth(3)
            .expect("workspace directory")
            .join("examples/migration/Harbor");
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
    fn auto_import_skips_unreadable_newer_projects_without_modifying_them() {
        let sandbox = tempfile::tempdir().unwrap();
        let drafts = sandbox.path().join("Drafts");
        let output = sandbox.path().join("Projects");
        let good = include_str!("../../../../examples/migration/Harbor/draft_content.json");
        let entries = [
            ("Harbor", good),
            ("Broken", "{}"),
            ("Unavailable", "not JSON"),
        ];
        for (index, (name, body)) in entries.iter().enumerate() {
            let folder = drafts.join(name);
            std::fs::create_dir_all(&folder).unwrap();
            let file = folder.join("draft_content.json");
            std::fs::write(&file, body).unwrap();
            std::fs::File::options()
                .write(true)
                .open(file)
                .unwrap()
                .set_modified(
                    std::time::UNIX_EPOCH
                        + std::time::Duration::from_secs(100000 + index as u64 * 60),
                )
                .unwrap();
        }
        let result = import_latest(&drafts, output.to_str().unwrap())
            .unwrap()
            .unwrap();
        assert_eq!(result.skipped_newer, 2);
        assert_eq!(result.project.name, "Harbor");
        assert_eq!(std::fs::read_dir(&output).unwrap().count(), 1);
        assert!(result.notes[0].contains("earlier local draft"));
        let report =
            std::fs::read_to_string(Path::new(&result.project.path).join("Import report.txt"))
                .unwrap();
        assert!(report.contains("Skipped 2 newer"));
        // A location inside even an unreadable draft is never a valid target.
        assert!(
            import_latest(&drafts, drafts.join("Unavailable").to_str().unwrap())
                .unwrap()
                .is_err()
        );
        for (name, body) in entries {
            let folder = drafts.join(name);
            assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 1);
            assert_eq!(
                std::fs::read_to_string(folder.join("draft_content.json")).unwrap(),
                body
            );
        }
    }

    #[test]
    fn auto_import_returns_to_picker_when_all_drafts_are_unreadable() {
        let sandbox = tempfile::tempdir().unwrap();
        let drafts = sandbox.path().join("Drafts");
        let folder = drafts.join("Unreadable");
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join("draft_info.json"), "not JSON").unwrap();
        let destination = sandbox.path().join("Output");
        assert!(import_latest(&drafts, destination.to_str().unwrap()).is_none());
        assert!(!destination.exists());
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
    fn missing_sound_flags_follow_local_streams_and_preserve_explicit_choices() {
        let dir = tempfile::tempdir().unwrap();
        let silent = include_bytes!("../../corecut-media/fixtures/vfr-still-screen.mp4");
        let voiced = include_bytes!("../../corecut-media/fixtures/sound-starts-late.mov");
        std::fs::write(dir.path().join("silent.MP4"), silent).unwrap();
        std::fs::write(dir.path().join("speech.mov"), voiced).unwrap();
        std::fs::write(dir.path().join("muted.mov"), voiced).unwrap();
        std::fs::write(dir.path().join("broken.mp4"), b"not a movie").unwrap();
        let edit = serde_json::json!({
            "materials": {"videos": [
                {"id":"a","type":"video","path":"silent.MP4"},
                {"id":"b","type":"video","path":"speech.mov"},
                {"id":"c","type":"video","path":"muted.mov","has_audio":false},
                {"id":"d","type":"video","path":"broken.mp4"}
            ]},
            "tracks": [{"type":"video","segments":[
                {"material_id":"a","target_timerange":{"start":0,"duration":1000000}},
                {"material_id":"a","target_timerange":{"start":1000000,"duration":1000000}},
                {"material_id":"b","target_timerange":{"start":2000000,"duration":1000000}},
                {"material_id":"c","target_timerange":{"start":3000000,"duration":1000000}},
                {"material_id":"d","target_timerange":{"start":4000000,"duration":1000000}}
            ]}]
        });
        let imported = import_draft(&Draft {
            name: "Audio check".into(),
            folder: dir.path().to_string_lossy().into_owned(),
            timelines: vec![DraftTimeline {
                name: String::new(),
                edit,
            }],
        })
        .unwrap();
        let flags: HashMap<_, _> = imported
            .document
            .media
            .iter()
            .map(|(_, m)| (m.name.as_str(), m.has_sound))
            .collect();
        assert_eq!(imported.document.items.len(), 5);
        assert_eq!(imported.document.media.len(), 4);
        assert!(!flags["silent.MP4"] && !flags["muted.mov"]);
        assert!(flags["speech.mov"] && flags["broken.mp4"]);
        assert_eq!(
            std::fs::read(dir.path().join("silent.MP4")).unwrap(),
            silent
        );
    }

    #[test]
    fn never_probe_playlists_or_mislabeled_media_on_import() {
        let dir = tempfile::tempdir().unwrap();
        let media = dir.path().join("list.mp4");
        std::fs::write(&media, b"#EXTM3U\nclip.mp4\n").unwrap();
        assert_eq!(local_video_info(&media), None);
        let playlist = dir.path().join("list.m3u8");
        std::fs::write(
            &playlist,
            include_bytes!("../../corecut-media/fixtures/vfr-still-screen.mp4"),
        )
        .unwrap();
        assert_eq!(local_video_info(&playlist), None);
    }

    #[test]
    fn silent_overlays_do_not_request_waveforms_or_audio_decode() {
        let edit = serde_json::json!({
            "materials": {
                "videos": [
                    {"id":"a", "type":"video", "path":"silent.mov", "has_audio":false},
                    {"id":"b", "type":"video", "path":"speech.mp4", "has_audio":true},
                    {"id":"c", "type":"video", "path":"legacy.mp4"},
                    {"id":"d", "type":"photo", "path":"still.png", "has_audio":true}
                ],
                "audios": [{"id":"e", "path":"song.wav", "has_audio":false}]
            },
            "tracks": [{"type":"video", "segments":[
                {"material_id":"a","target_timerange":{"start":0,"duration":2000000}},
                {"material_id":"b","target_timerange":{"start":2000000,"duration":1000000}},
                {"material_id":"c","target_timerange":{"start":3000000,"duration":1000000}},
                {"material_id":"d","target_timerange":{"start":4000000,"duration":1000000}}
            ]}, {"type":"audio","segments":[
                {"material_id":"e","target_timerange":{"start":0,"duration":2000000}}
            ]}]
        });
        let imported = import_draft(&Draft {
            name: "Test".into(),
            folder: ".".into(),
            timelines: vec![DraftTimeline {
                name: String::new(),
                edit,
            }],
        })
        .unwrap();
        let doc = imported.document;
        let flags: HashMap<_, _> = doc
            .media
            .iter()
            .map(|(_, m)| (m.name.as_str(), m.has_sound))
            .collect();
        assert_eq!(doc.items.len(), 5);
        assert!(!flags["silent.mov"]);
        assert!(!flags["still.png"]);
        assert!(flags["legacy.mp4"] && flags["speech.mp4"] && flags["song.wav"]);
    }

    #[test]
    fn a_folder_without_a_draft_explains_how_to_open_an_export() {
        let folder = tempfile::tempdir().unwrap();
        let error = read(folder.path()).expect_err("refused");
        assert!(error.contains("not a CapCut draft"), "{error}");
        assert!(error.contains("draft_content.json"));
        assert!(error.contains("draft_info.json"));
        assert!(error.contains("import it as media"));
    }
}
