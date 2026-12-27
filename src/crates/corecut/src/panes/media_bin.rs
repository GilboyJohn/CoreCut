// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Jareer Abdullah

//! The media bin: the project's files as cards, filtered, sorted and
//! selected.
//!
//! The bin owns what is the window's about the media and not the
//! document's: the integer row Slint knows each item by, the selection,
//! the filter and the sort, and the card artwork. The peaks and
//! filmstrips are not here: the lanes draw them too, so they stay on the
//! controller's art store. An import probes on a worker and comes back
//! as [`MediaMsg::Imported`], one batch of `AddMedia` commands.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

use corecut_doc::commands::Command;
use corecut_doc::model::{self, Folder, FolderId, Media, MediaId, MediaOrigin, Model};
use corecut_host::media::{self, MediaSummary};

use crate::doc_view;

use crate::format::{WAVE_FLOOR, wave_path};
use crate::host::{probe_error, spawn_in_project};
use crate::i18n::{t, tf};
use crate::panes::Msg;
use crate::studio::Studio;
use crate::ui::{MediaFilter, MediaItemData, MediaKind};

/// Everything that can happen to the bin.
#[derive(Clone, Debug)]
pub enum MediaMsg {
    FilterChanged(MediaFilter),
    QueryChanged(String),
    /// 0 added, 1 name, 2 kind.
    SortChanged(i32),
    /// A card clicked, by its row. `toggle` (Ctrl/Cmd) adds or removes
    /// one card; `range` (Shift) selects from the anchor to this card in
    /// the visible order (#696).
    Select {
        row: i32,
        toggle: bool,
        range: bool,
    },
    /// A marquee closed over the grid: the block of cells it caught.
    Band {
        columns: i32,
        from_col: i32,
        to_col: i32,
        from_row: i32,
        to_row: i32,
        additive: bool,
    },
    /// The bin took a press: Ctrl+A should select its cards (#696).
    Focused,
    /// Every visible card, for Ctrl+A while the bin has focus (#696).
    SelectAll,
    Remove(i32),
    RemoveSelected,
    /// Files picked, dropped or handed over by the platform.
    Import(Vec<PathBuf>),
    /// The import's worker is done probing: what it found goes in the
    /// folder that was open when it was asked for.
    Imported {
        into: Option<FolderId>,
        files: Vec<Found>,
    },
    /// A folder opened: its row, or 0 for all media.
    Open(i32),
    /// A new folder where the bin is open, with what is selected in it when
    /// that is asked for, and its name to be typed.
    NewFolder {
        with_selected: bool,
    },
    /// The name of the folder at a row is to be typed, on its card.
    Rename(i32),
    /// It was, or left as it is.
    Renamed {
        row: i32,
        name: String,
    },
    /// The card at a row, and with it everything selected when it is one of
    /// those, into the folder at another; 0 is the bin's own floor.
    Move {
        row: i32,
        into: i32,
    },
    /// Everything selected goes on the timeline at the playhead.
    AddSelectedAtPlayhead,
}

/// A file an import found: the names of the folders above it, from the one
/// brought in down, and what the probe said of it.
#[derive(Clone, Debug)]
pub struct Found {
    pub under: Vec<String>,
    pub file: Result<MediaSummary, String>,
}

/// A thing the grid shows: a folder, or a file.
enum Entry<'a> {
    Folder(FolderId, &'a Folder),
    File(Card<'a>),
}

impl Entry<'_> {
    fn id(&self) -> String {
        match self {
            Entry::Folder(id, _) => id.to_string(),
            Entry::File(card) => card.id.clone(),
        }
    }

    #[cfg(test)]
    fn name(&self) -> &str {
        match self {
            Entry::Folder(_, held) => &held.name,
            Entry::File(card) => &card.name,
        }
    }
}

/// One card of the bin: a file of the document, and its id as the panels
/// hold it. Reads as the file it is.
#[derive(Clone)]
pub struct Card<'a> {
    pub id: String,
    pub media: MediaId,
    pub item: &'a Media,
}

impl std::ops::Deref for Card<'_> {
    type Target = Media;
    fn deref(&self) -> &Media {
        self.item
    }
}

/// The bin's state.
pub struct MediaBin {
    /// Slint's rows are integers; the document's ids are strings. Assigned
    /// once per id and never reused, so a payload in flight names the row it
    /// was dragged from.
    rows: HashMap<String, i32>,
    next_row: i32,
    pub selected: HashSet<String>,
    /// The last plain or toggled click: Shift+click selects from here
    /// through the card in the visible order (#696).
    anchor: Option<String>,
    pub filter: MediaFilter,
    pub query: String,
    /// The folder that is open; none is all media. Read through
    /// [`MediaBin::here`]: an undo may have taken the folder away.
    open: Option<FolderId>,
    /// The folder whose name is being typed on its card.
    renaming: Option<FolderId>,
    /// Imports whose files are still being read.
    pub importing: usize,
    /// 0 = Added, 1 = Name, 2 = Kind
    pub sort: usize,
    /// The cards' pictures by media id.
    pub thumbs: HashMap<String, slint::Image>,
    /// A card's waveform path by media id, with the peaks it was drawn
    /// from and the duration it spans: the rows are rebuilt on every
    /// publish, thirty times a second in playback, and the path is the
    /// one expensive line of a row.
    waves: std::cell::RefCell<HashMap<String, (usize, f32, slint::SharedString)>>,
}

impl Default for MediaBin {
    fn default() -> Self {
        Self {
            rows: HashMap::new(),
            next_row: 1,
            selected: HashSet::new(),
            anchor: None,
            filter: MediaFilter::All,
            query: String::new(),
            open: None,
            renaming: None,
            importing: 0,
            sort: 0,
            thumbs: HashMap::new(),
            waves: Default::default(),
        }
    }
}

impl MediaBin {
    /// Applies one message. The studio is the rest of the window; while
    /// this runs the studio's copy of the pane is a blank it must not read.
    pub fn update(&mut self, msg: MediaMsg, studio: &mut Studio) {
        match msg {
            MediaMsg::FilterChanged(filter) => {
                self.filter = filter;
                self.restrict_selection(studio.committed());
            }
            MediaMsg::QueryChanged(query) => {
                self.query = query;
                self.restrict_selection(studio.committed());
            }
            MediaMsg::SortChanged(index) => self.sort = (index.max(0) as usize).min(2),
            MediaMsg::Select { row, toggle, range } => {
                let Some(id) = self.id_at(studio.committed(), row) else {
                    return;
                };
                studio.media_focused = true;
                self.select(studio.committed(), id.clone(), toggle, range);
                // A plain click shows a picture on the monitor, or plays a
                // sound, without putting it on the timeline.
                if !toggle && !range {
                    studio.preview_media(&id, row);
                }
            }
            MediaMsg::Band {
                columns,
                from_col,
                to_col,
                from_row,
                to_row,
                additive,
            } => {
                studio.media_focused = true;
                self.selected = self.band(
                    studio.committed(),
                    columns,
                    (from_col, to_col),
                    (from_row, to_row),
                    additive,
                );
            }
            MediaMsg::Focused => studio.media_focused = true,
            MediaMsg::SelectAll => {
                studio.media_focused = true;
                self.selected = self
                    .visible(studio.committed())
                    .iter()
                    .map(Entry::id)
                    .collect();
            }
            MediaMsg::Remove(row) => {
                if let Some(id) = self.id_at(studio.committed(), row)
                    && let Some(command) = removal(&id)
                {
                    self.selected.remove(&id);
                    studio.apply(command);
                }
            }
            MediaMsg::RemoveSelected => {
                let doomed: Vec<String> = self.selected.drain().collect();
                if doomed.is_empty() {
                    return;
                }
                studio.apply(Command::Batch {
                    commands: doomed.iter().filter_map(|id| removal(id)).collect(),
                });
            }
            MediaMsg::Import(paths) => {
                if paths.is_empty() || studio.session.is_none() {
                    return;
                }
                let into = self.here(studio.committed());
                self.importing += 1;
                if studio.prefs.editor.copy_imports
                    && let Some(session) = studio.session.as_ref()
                {
                    let root = PathBuf::from(session.path());
                    let reserved = reserved_import_names(studio.committed());
                    let epoch = crate::host::project_epoch();
                    crate::host::spawn_long_in_project(
                        move || copied_import(&root, &paths, epoch, &reserved),
                        move |studio, _, _, (files, copies)| {
                            studio.handle(Msg::Media(MediaMsg::Imported { into, files }));
                            // Release copies the bin did not accept.
                            let accepted: HashSet<_> = doc_view::bin(studio.committed())
                                .map(|(_, media)| media.path.as_str())
                                .collect();
                            for mut copy in copies {
                                copy.kept = accepted.contains(copy.path.to_string_lossy().as_ref());
                            }
                        },
                    );
                    return;
                }
                spawn_in_project(
                    move || probe_all(files_under(&paths)),
                    move |studio, _, _, files| {
                        studio.handle(Msg::Media(MediaMsg::Imported { into, files }));
                    },
                );
            }
            MediaMsg::Imported { into, files } => {
                self.importing = self.importing.saturating_sub(1);
                if files.is_empty() {
                    studio.notify(&t("mediaBin.nothingInFolder"), true);
                    return;
                }
                let mut good = Vec::new();
                let mut failures = Vec::new();
                for found in files {
                    match found.file {
                        Ok(summary) => good.push((found.under, summary.to_new_media())),
                        Err(error) => failures.push(error),
                    }
                }
                let added = good.len();
                if added > 0 {
                    let into = into.filter(|id| studio.committed().folders.contains(*id));
                    studio.apply(Command::AddMediaUnder { into, files: good });
                }
                if let Some(error) = failures.first() {
                    studio.notify(&probe_error(error), true);
                } else if added > 0 {
                    studio.notify(
                        &if added == 1 {
                            t("mediaBin.importedOneFile")
                        } else {
                            tf("mediaBin.importedFiles", &[&added])
                        },
                        false,
                    );
                }
            }
            MediaMsg::Open(row) => {
                studio.media_focused = true;
                self.open = self.folder_at(studio.committed(), row);
                self.query.clear();
                self.filter = MediaFilter::All;
                self.renaming = None;
                self.selected.clear();
                self.anchor = None;
            }
            MediaMsg::NewFolder { with_selected } => {
                let doc = studio.committed();
                let parent = self.here(doc);
                let (media, folders) = if with_selected {
                    split(self.selected.iter())
                } else {
                    Default::default()
                };
                let command = Command::AddFolder {
                    name: unused_name(doc, parent, &t("mediaBin.newFolder")),
                    parent,
                    media,
                    folders,
                };
                self.query.clear();
                self.filter = MediaFilter::All;
                self.selected.clear();
                self.renaming = studio.apply(command).and_then(|id| id.typed());
                if let Some(folder) = self.renaming {
                    self.selected.insert(folder.to_string());
                }
            }
            MediaMsg::Rename(row) => {
                self.renaming = self.folder_at(studio.committed(), row);
            }
            MediaMsg::Renamed { row, name } => {
                let folder = self.folder_at(studio.committed(), row);
                if self.renaming == folder {
                    self.renaming = None;
                }
                let name = name.trim().to_owned();
                if let Some(folder) = folder
                    && !name.is_empty()
                    && studio
                        .committed()
                        .folders
                        .get(folder)
                        .is_some_and(|held| held.name != name)
                {
                    studio.apply(Command::RenameFolder { folder, name });
                }
            }
            MediaMsg::Move { row, into } => {
                let doc = studio.committed();
                let target = self.folder_at(doc, into);
                if into != 0 && target.is_none() {
                    return;
                }
                let Some(id) = self.id_at(doc, row) else {
                    return;
                };
                let (media, mut folders) = split(self.carried(&id).iter());
                // A folder among them that the target is in stays put.
                let way = target.map(|into| doc.way_to(into)).unwrap_or_default();
                folders.retain(|folder| !way.contains(folder));
                if media.is_empty() && folders.is_empty() {
                    return;
                }
                self.selected.clear();
                studio.apply(Command::MoveToFolder {
                    media,
                    folders,
                    into: target,
                });
            }
            MediaMsg::AddSelectedAtPlayhead => {
                // Onto the timeline: the monitor goes back to it.
                studio.close_source();
                let media = self.files_of(studio.committed(), &self.selected);
                // One after another on one lane, as one step - not each at
                // the playhead on a lane of its own, which stacked them.
                let start = doc_view::tick(f64::from(studio.playhead.max(0.0)));
                studio.apply(Command::PlaceMedia {
                    media,
                    lane: None,
                    start,
                    ripple: false,
                    still_len: studio.image_hold(),
                });
            }
        }
    }

    /// Gives every media item the integer row Slint knows it by. New items
    /// get the next number; nothing is ever renumbered.
    pub fn assign_rows(&mut self, doc: &Model) {
        let folders = doc.folders.ids().map(|id| id.to_string());
        for id in doc.media.ids().map(|id| id.to_string()).chain(folders) {
            if !self.rows.contains_key(&id) {
                self.rows.insert(id, self.next_row);
                self.next_row += 1;
            }
        }
    }

    /// The item Slint's row names, if it is still in the project.
    pub fn by_row<'a>(&self, doc: &'a Model, row: i32) -> Option<Card<'a>> {
        let id = self.rows.iter().find(|(_, held)| **held == row)?.0;
        card(doc, id)
    }

    /// The id at a row, a file's or a folder's, if it is still there.
    pub fn id_at(&self, doc: &Model, row: i32) -> Option<String> {
        self.by_row(doc, row)
            .map(|card| card.id)
            .or_else(|| self.folder_at(doc, row).map(|id| id.to_string()))
    }

    /// The folder at a row, if it is still there.
    pub fn folder_at(&self, doc: &Model, row: i32) -> Option<FolderId> {
        let id = self.rows.iter().find(|(_, held)| **held == row)?.0;
        doc_view::parse::<FolderId>(id).filter(|id| doc.folders.contains(*id))
    }

    /// Another project: nothing selected, open or on its way in.
    pub fn reset(&mut self) {
        self.filter = MediaFilter::All;
        self.query.clear();
        self.selected.clear();
        self.anchor = None;
        self.open = None;
        self.renaming = None;
        self.importing = 0;
    }

    /// The bin on all its media, with one new file the thing selected: in
    /// view, and in hand.
    pub fn show_new(&mut self, id: Option<String>) {
        self.query.clear();
        self.filter = MediaFilter::All;
        self.open = None;
        self.selected = id.into_iter().collect();
    }

    /// The folder that is open, if it is still there.
    pub fn here(&self, doc: &Model) -> Option<FolderId> {
        self.open.filter(|id| doc.folders.contains(*id))
    }

    /// The way from all media to the folder that is open: each one's row
    /// and name, the open one last. Empty when none is.
    pub fn way(&self, doc: &Model) -> Vec<(i32, String)> {
        let Some(here) = self.here(doc) else {
            return Vec::new();
        };
        doc.way_to(here)
            .into_iter()
            .filter_map(|id| {
                let row = self.row_of(&id.to_string())?;
                Some((row, doc.folders.get(id)?.name.clone()))
            })
            .collect()
    }

    // Bulk actions and range selection must never reach cards hidden by
    // a new search or category, even when the selection spans both.
    fn restrict_selection(&mut self, doc: &Model) {
        if self.selected.is_empty() && self.anchor.is_none() {
            return;
        }
        let shown: HashSet<_> = self.visible(doc).iter().map(Entry::id).collect();
        self.selected.retain(|id| shown.contains(id));
        self.anchor = self.anchor.take().filter(|id| shown.contains(id));
    }

    /// What a drag or a menu on one card is about: everything selected when
    /// it is among those, else it alone.
    pub fn carried(&self, id: &str) -> Vec<String> {
        if self.selected.contains(id) {
            self.selected.iter().cloned().collect()
        } else {
            vec![id.to_owned()]
        }
    }

    /// The files `ids` name, and those in the folders they name, in the
    /// bin's order.
    pub fn files_of<'i>(
        &self,
        doc: &Model,
        ids: impl IntoIterator<Item = &'i String>,
    ) -> Vec<MediaId> {
        let (media, folders) = split(ids.into_iter());
        let (media, folders): (HashSet<_>, HashSet<_>) =
            (media.into_iter().collect(), folders.into_iter().collect());
        cards(doc)
            .filter(|card| {
                media.contains(&card.media)
                    || !folders.is_empty()
                        && card.folder.is_some_and(|folder| {
                            doc.way_to(folder).iter().any(|id| folders.contains(id))
                        })
            })
            .map(|card| card.media)
            .collect()
    }

    /// How many imports of each kind there are where the bin is open, in
    /// its folders too: all, video, audio, stills.
    pub fn counts(&self, doc: &Model) -> [i32; 4] {
        let (here, below) = (self.here(doc), self.below(doc));
        let mut counts = [0; 4];
        for card in cards(doc).filter(|card| card.origin.is_none()) {
            if !is_within(card.folder, here, &below) {
                continue;
            }
            counts[0] += 1;
            match card.kind {
                model::MediaKind::Video => counts[1] += 1,
                model::MediaKind::Audio => counts[2] += 1,
                model::MediaKind::Image => counts[3] += 1,
                model::MediaKind::Unknown(_) => {}
            }
        }
        counts
    }

    /// Each folder below the open one, however far down, with the one of
    /// the folders shown that it is in or is.
    fn below(&self, doc: &Model) -> HashMap<FolderId, FolderId> {
        let here = self.here(doc);
        doc.folders
            .ids()
            .filter_map(|id| {
                let way = doc.way_to(id);
                let top = match here {
                    None => 0,
                    Some(here) => way.iter().position(|at| *at == here)? + 1,
                };
                Some((id, *way.get(top)?))
            })
            .collect()
    }

    /// The row an id is shown at, for a message that names rows.
    pub fn row_of(&self, id: &str) -> Option<i32> {
        self.rows.get(id).copied()
    }

    /// Whether the filter lets an item through. The Media shelves, "All
    /// media" included, are the imports: a file the editor made is on its
    /// origin's shelf under Generated and nowhere else, so a read-aloud
    /// voice is not also the fifth thing under Audio.
    fn shows(filter: MediaFilter, item: &Media) -> bool {
        let imported = item.origin.is_none();
        match filter {
            MediaFilter::All => imported,
            MediaFilter::Video => imported && item.kind == model::MediaKind::Video,
            MediaFilter::Audio => imported && item.kind == model::MediaKind::Audio,
            MediaFilter::Images => imported && item.kind == model::MediaKind::Image,
            MediaFilter::Speech => item.origin == Some(MediaOrigin::Speech),
            MediaFilter::Processed => item.origin == Some(MediaOrigin::Processed),
        }
    }

    /// A click: one card, a Ctrl/Cmd toggle, or a Shift range from the
    /// anchor through this card in the visible order (#696).
    fn select(&mut self, doc: &Model, id: String, toggle: bool, range: bool) {
        if range {
            let visible = self.visible(doc);
            let anchor = self
                .anchor
                .as_ref()
                .and_then(|anchor| visible.iter().position(|item| item.id() == *anchor));
            let here = visible.iter().position(|item| item.id() == id);
            if let (Some(a), Some(b)) = (anchor, here) {
                let (lo, hi) = if a <= b { (a, b) } else { (b, a) };
                let slice = &visible[lo..=hi];
                self.selected = slice.iter().map(Entry::id).collect();
                return;
            }
            // No usable anchor: fall through as a plain click.
        }
        if toggle {
            if !self.selected.remove(&id) {
                self.selected.insert(id.clone());
            }
            self.anchor = Some(id);
        } else {
            self.selected.clear();
            self.selected.insert(id.clone());
            self.anchor = Some(id);
        }
    }

    /// A marquee closed over the grid, as the block of cells it caught. The
    /// walk is over the visible order, because that is what the grid was
    /// laid out from (#696).
    fn band(
        &self,
        doc: &Model,
        columns: i32,
        (from_col, to_col): (i32, i32),
        (from_row, to_row): (i32, i32),
        additive: bool,
    ) -> HashSet<String> {
        let mut next = if additive {
            self.selected.clone()
        } else {
            HashSet::new()
        };
        let columns = columns.max(1);
        for (cell, item) in (0..).zip(self.visible(doc)) {
            let (row, col) = (cell / columns, cell % columns);
            if row >= from_row && row <= to_row && col >= from_col && col <= to_col {
                next.insert(item.id());
            }
        }
        next
    }

    /// What the bin shows, filtered and in the chosen order: with
    /// everything shown, the folders of the open one by name and then its
    /// own files; narrowed to a kind, every file of it from here down. What
    /// the editor made is in no folder.
    fn visible<'a>(&self, doc: &'a Model) -> Vec<Entry<'a>> {
        let here = self.here(doc);
        let query = self.query.trim().to_lowercase();
        let matches = |name: &str| query.is_empty() || name.to_lowercase().contains(&query);
        let mut folders: Vec<(FolderId, &Folder)> = Vec::new();
        if self.filter == MediaFilter::All {
            folders.extend(
                doc.folders
                    .iter()
                    .filter(|(_, held)| held.parent == here && matches(&held.name))
                    .map(|(id, held)| (id, &**held)),
            );
            folders.sort_by_key(|(_, held)| held.name.to_lowercase());
        }
        let below = self.below(doc);
        let mut visible: Vec<Card<'a>> = cards(doc)
            .filter(|item| Self::shows(self.filter, item) && matches(&item.name))
            .filter(|item| match self.filter {
                MediaFilter::All => item.folder == here,
                MediaFilter::Speech | MediaFilter::Processed => true,
                _ => is_within(item.folder, here, &below),
            })
            .collect();
        match self.sort {
            // Added: the import order, as the document keeps it.
            0 => {}
            1 => visible.sort_by_key(|item| item.name.to_lowercase()),
            // Video, then audio, then stills; each by name.
            2 => visible.sort_by(|a, b| {
                let rank = |kind: &model::MediaKind| match kind {
                    model::MediaKind::Video => 0,
                    model::MediaKind::Audio => 1,
                    model::MediaKind::Image => 2,
                    model::MediaKind::Unknown(_) => 3,
                };
                rank(&a.kind)
                    .cmp(&rank(&b.kind))
                    .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            }),
            _ => {}
        }
        folders
            .into_iter()
            .map(|(id, held)| Entry::Folder(id, held))
            .chain(visible.into_iter().map(Entry::File))
            .collect()
    }

    /// The cards, as Slint shows them.
    pub fn rows(&self, studio: &Studio) -> Vec<MediaItemData> {
        let doc = studio.committed();
        let visible = self.visible(doc);
        // What each folder shown has in it: how many files, and a picture
        // of the first that has one.
        let mut inside: HashMap<FolderId, (i32, Option<&slint::Image>)> = HashMap::new();
        if matches!(visible.first(), Some(Entry::Folder(..))) {
            let below = self.below(doc);
            for card in cards(doc) {
                if let Some(top) = card.folder.and_then(|folder| below.get(&folder)) {
                    let (count, picture) = inside.entry(*top).or_default();
                    *count += 1;
                    if picture.is_none() {
                        *picture = self.thumbs.get(&card.id);
                    }
                }
            }
        }
        visible
            .into_iter()
            .map(|entry| {
                let item = match entry {
                    Entry::File(card) => card,
                    Entry::Folder(id, held) => {
                        let key = id.to_string();
                        let (count, picture) = inside.get(&id).copied().unwrap_or_default();
                        return MediaItemData {
                            id: *self.rows.get(&key).unwrap_or(&0),
                            name: held.name.as_str().into(),
                            folder: true,
                            count,
                            renaming: self.renaming == Some(id),
                            thumbnail: picture.cloned().unwrap_or_default(),
                            selected: self.selected.contains(&key),
                            ..Default::default()
                        };
                    }
                };
                // A card is a couple of hundred pixels: sixty-four bars,
                // each three quarters of its pitch, is what reads best at
                // that size - fuller than a lane's candles, on purpose.
                let duration = item.length.map_or(0.0, doc_view::len_secs) as f32;
                let wave = match studio.peaks.get(&item.id) {
                    Some(peaks) if item.kind == model::MediaKind::Audio => {
                        let drawn_from = std::sync::Arc::as_ptr(peaks) as usize;
                        let mut waves = self.waves.borrow_mut();
                        match waves.get(&item.id) {
                            Some((from, span, path))
                                if *from == drawn_from && *span == duration =>
                            {
                                path.clone()
                            }
                            _ => {
                                let path: slint::SharedString =
                                    wave_path(peaks, 0.0, duration, 64, 0.75, WAVE_FLOOR)
                                        .as_str()
                                        .into();
                                waves.insert(item.id.clone(), (drawn_from, duration, path.clone()));
                                path
                            }
                        }
                    }
                    _ => slint::SharedString::default(),
                };
                MediaItemData {
                    id: *self.rows.get(&item.id).unwrap_or(&0),
                    name: item.name.as_str().into(),
                    kind: media_kind_of(&item.kind),
                    template_slot: item.placeholder,
                    duration,
                    format: std::path::Path::new(&item.path)
                        .extension()
                        .and_then(|extension| extension.to_str())
                        .map(|extension| extension.to_ascii_lowercase())
                        .unwrap_or_default()
                        .into(),
                    thumbnail: self.thumbs.get(&item.id).cloned().unwrap_or_default(),
                    wave,
                    selected: self.selected.contains(&item.id),
                    ..Default::default()
                }
            })
            .collect()
    }
}

/// What takes a card out of the bin. A folder that goes leaves what was in
/// it where the folder was.
fn removal(id: &str) -> Option<Command> {
    if let Some(folder) = doc_view::parse::<FolderId>(id) {
        return Some(Command::RemoveFolder { folder });
    }
    doc_view::parse::<MediaId>(id).map(|media| Command::RemoveMedia { media })
}

/// The files and the folders among the ids the panels hold.
fn split<'i>(ids: impl Iterator<Item = &'i String>) -> (Vec<MediaId>, Vec<FolderId>) {
    let (mut media, mut folders) = (Vec::new(), Vec::new());
    for id in ids {
        if let Some(id) = doc_view::parse::<FolderId>(id) {
            folders.push(id);
        } else if let Some(id) = doc_view::parse::<MediaId>(id) {
            media.push(id);
        }
    }
    (media, folders)
}

/// Whether a file in `folder` is in the open one, or in one below it.
fn is_within(
    folder: Option<FolderId>,
    here: Option<FolderId>,
    below: &HashMap<FolderId, FolderId>,
) -> bool {
    folder == here || folder.is_some_and(|folder| below.contains_key(&folder))
}

/// `name`, or it with the first number that no folder beside it has.
fn unused_name(doc: &Model, parent: Option<FolderId>, name: &str) -> String {
    let taken = |name: &str| {
        doc.folders
            .iter()
            .any(|(_, held)| held.parent == parent && held.name == name)
    };
    if !taken(name) {
        return name.to_owned();
    }
    (2..)
        .map(|number| format!("{name} {number}"))
        .find(|name| !taken(name))
        .unwrap_or_default()
}

/// How far down a folder brought in is read.
const DEEPEST: usize = 16;

/// The files `paths` stand for: each file as it is, and for a folder every
/// file in it of a kind the bin takes, with the names of the folders above
/// it from that one down. By name, a folder's own files before those of the
/// folders in it. Nothing hidden, and no link to a folder, which may lead
/// back up.
fn files_under(paths: &[PathBuf]) -> Vec<(Vec<String>, PathBuf)> {
    fn walk(folder: &Path, under: &[String], found: &mut Vec<(Vec<String>, PathBuf)>) {
        let Ok(entries) = std::fs::read_dir(folder) else {
            log::warn!("import: a folder could not be read");
            return;
        };
        let mut entries: Vec<_> = entries
            .flatten()
            .filter(|entry| !entry.file_name().to_string_lossy().starts_with('.'))
            .collect();
        entries.sort_by_key(|entry| entry.file_name().to_string_lossy().to_lowercase());
        let mut folders = Vec::new();
        for entry in entries {
            let path = entry.path();
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_dir() {
                folders.push(path);
            } else if path.is_file() && is_media(&path) {
                found.push((under.to_vec(), path));
            }
        }
        if under.len() < DEEPEST {
            for folder in folders {
                let mut under = under.to_vec();
                under.push(name_of(&folder));
                walk(&folder, &under, found);
            }
        }
    }
    let mut found = Vec::new();
    for path in paths {
        if path.is_dir() {
            walk(path, &[name_of(path)], &mut found);
        } else {
            found.push((Vec::new(), path.clone()));
        }
    }
    found
}

fn name_of(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// Whether a file is of a kind the bin takes, by its name.
fn is_media(path: &Path) -> bool {
    path.extension()
        .and_then(|end| end.to_str())
        .is_some_and(|end| {
            crate::IMPORT_MEDIA_EXTENSIONS.contains(&end.to_ascii_lowercase().as_str())
        })
}

/// A missing source still owns its name. Compare just the leaf so that
/// moved projects, relative paths and Windows drive aliases agree, even
/// on a case-sensitive host. Nothing here has to reach the source drive.
fn reserved_import_names(doc: &Model) -> HashSet<String> {
    doc_view::bin(doc)
        .map(|(_, media)| &media.path)
        .chain(doc.fonts.iter().map(|font| &font.path))
        .filter_map(|path| path.rsplit(['/', '\\']).next())
        .map(|leaf| leaf.trim_end_matches([' ', '.']).to_uppercase())
        .collect()
}

/// Hold the created file until the bin accepts it. An unaccepted
/// import may only clean up a path that still names that same file.
struct PendingImport {
    path: PathBuf,
    file: std::fs::File,
    kept: bool,
}

/// A project may have arrived with a link in place of its media folder.
/// Never write or clean up through such a link, including a junction.
fn import_directory(path: &Path) -> std::io::Result<()> {
    let meta = path.symlink_metadata()?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return Err(std::io::Error::other("linked media folder"));
        }
    }
    if !meta.is_dir() || meta.is_symlink() {
        return Err(std::io::Error::other("expected a local media folder"));
    }
    Ok(())
}

impl Drop for PendingImport {
    fn drop(&mut self) {
        if !self.kept
            && let Some(folder) = self.path.parent()
            && let Some(root) = folder.parent()
            && import_directory(root).is_ok()
            && import_directory(folder).is_ok()
            && self.owns_path()
            && let Err(error) = std::fs::remove_file(&self.path)
            && error.kind() != std::io::ErrorKind::NotFound
        {
            log::warn!("import: could not remove an unused copy: {error}");
        }
    }
}

impl PendingImport {
    fn owns_path(&self) -> bool {
        let Ok(named) = self.path.symlink_metadata() else {
            return false;
        };
        if !named.is_file() {
            return false;
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            self.file
                .metadata()
                .is_ok_and(|held| held.dev() == named.dev() && held.ino() == named.ino())
        }
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            named.file_attributes() & 0x400 == 0
                && corecut_host::projects::same_import_file(&self.file, &self.path)
        }
        #[cfg(not(any(unix, windows)))]
        {
            false
        }
    }

    /// Only the leaf name comes from the source. The folder hierarchy is
    /// kept by the bin, never interpreted as a path under the destination.
    fn copy(
        root: &Path,
        source: &Path,
        reserved: &HashSet<String>,
    ) -> std::io::Result<Option<Self>> {
        use std::io::{Error, ErrorKind};

        import_directory(root)?;
        if !source.symlink_metadata()?.is_file() {
            return Err(Error::other("expected a regular file"));
        }
        if source.canonicalize()?.starts_with(root.canonicalize()?) {
            return Ok(None);
        }
        let name = source
            .file_name()
            .and_then(|s| s.to_str())
            .filter(|name| corecut_host::projects::folder_name(name) == *name)
            .ok_or_else(|| Error::other("invalid media name"))?;
        let mut input = std::fs::File::open(source)?;
        let original = input.metadata()?;
        let folder = root.join("media");
        if let Err(error) = std::fs::create_dir(&folder)
            && error.kind() != ErrorKind::AlreadyExists
        {
            return Err(error);
        }
        import_directory(&folder)?;
        let (stem, extension) = name.rsplit_once('.').unwrap_or((name, ""));
        for n in 1..=10_000 {
            let leaf = if n == 1 {
                name.to_owned()
            } else if extension.is_empty() {
                format!("{stem}-{n}")
            } else {
                format!("{stem}-{n}.{extension}")
            };
            if reserved.contains(&leaf.to_uppercase()) {
                continue;
            }
            let path = folder.join(leaf);
            let output = match std::fs::File::create_new(&path) {
                Ok(output) => output,
                Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
                Err(e) => return Err(e),
            };
            let mut copy = Self {
                path,
                file: output,
                kept: false,
            };
            let bytes = std::io::copy(&mut input, &mut copy.file)?;
            copy.file.sync_data()?;
            if bytes != original.len()
                || original.modified().ok() != input.metadata()?.modified().ok()
            {
                return Err(Error::other("the source changed during import"));
            }
            return Ok(Some(copy));
        }
        Err(Error::new(ErrorKind::AlreadyExists, "no free media name"))
    }
}

fn copied_import(
    root: &Path,
    paths: &[PathBuf],
    epoch: u64,
    reserved: &HashSet<String>,
) -> (Vec<Found>, Vec<PendingImport>) {
    // Probe first so unreadable sources never consume space in the project.
    let mut files = probe_all(files_under(paths));
    let mut copies = Vec::new();
    let mut seen = HashSet::new();
    files.retain_mut(|found| {
        let Ok(summary) = &mut found.file else {
            return true;
        };
        if epoch != crate::host::project_epoch() || !seen.insert(summary.path.clone()) {
            return false;
        }
        match PendingImport::copy(root, Path::new(&summary.path), reserved) {
            Ok(Some(copy)) => {
                summary.path = copy.path.to_string_lossy().into_owned();
                copies.push(copy);
            }
            Ok(None) => {}
            Err(error) => found.file = Err(format!("{}: {error}", summary.path)),
        }
        true
    });
    (files, copies)
}

/// Reads what each file is, several at once: a probe is mostly waiting on
/// the disk, and a folder can hold hundreds. In the order given.
fn probe_all(files: Vec<(Vec<String>, PathBuf)>) -> Vec<Found> {
    const AT_ONCE: usize = 4;
    let next = AtomicUsize::new(0);
    let probed: Vec<Mutex<Option<Result<MediaSummary, String>>>> =
        files.iter().map(|_| Mutex::new(None)).collect();
    std::thread::scope(|scope| {
        for _ in 0..AT_ONCE.min(files.len()) {
            scope.spawn(|| {
                while let Some((at, (_, path))) = {
                    let at = next.fetch_add(1, Ordering::Relaxed);
                    files.get(at).map(|file| (at, file))
                } {
                    let answer = media::probe(&path.to_string_lossy());
                    *probed[at].lock().unwrap_or_else(|held| held.into_inner()) = Some(answer);
                }
            });
        }
    });
    files
        .into_iter()
        .zip(probed)
        .filter_map(|((under, _), answer)| {
            let file = answer
                .into_inner()
                .unwrap_or_else(|held| held.into_inner())?;
            Some(Found { under, file })
        })
        .collect()
}

/// The document's kind as the card's. A kind a later build wrote shows
/// as a video, the card that says least about it.
fn media_kind_of(kind: &model::MediaKind) -> MediaKind {
    match kind {
        model::MediaKind::Video | model::MediaKind::Unknown(_) => MediaKind::Video,
        model::MediaKind::Audio => MediaKind::Audio,
        model::MediaKind::Image => MediaKind::Image,
    }
}

/// Every file of the bin as a card, in the order they came in.
fn cards(doc: &Model) -> impl Iterator<Item = Card<'_>> {
    doc.media.iter().map(|(media, item)| Card {
        id: media.to_string(),
        media,
        item,
    })
}

/// The card of the file an id the panels hold names.
fn card<'a>(doc: &'a Model, id: &str) -> Option<Card<'a>> {
    let media: MediaId = doc_view::parse(id)?;
    let item = doc_view::media(doc, media)?;
    Some(Card {
        id: media.to_string(),
        media,
        item,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::doc_view::bench::Bench;
    use model::MediaKind as Kind;

    fn copy_fixture(label: &str) -> (PathBuf, PathBuf, PathBuf) {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "corecut-copies-{label}-{}-{stamp}",
            std::process::id()
        ));
        std::fs::create_dir(&dir).unwrap();
        let project = dir.join("project");
        let folder = project.join("media");
        std::fs::create_dir_all(&folder).unwrap();
        let source = dir.join("take.mov");
        std::fs::write(&source, b"source").unwrap();
        (dir, project, source)
    }

    #[test]
    fn copying_never_fills_a_missing_bin_reference() {
        let (dir, project, source) = copy_fixture("missing");
        let folder = project.join("media");
        let missing = folder.join("take.mov");
        for path in [
            missing.to_string_lossy().into_owned(),
            r"media\TAKE.MOV".to_owned(),
        ] {
            let mut bench = Bench::new();
            bench.apply(&Command::AddMedia {
                media: Media {
                    name: "missing".to_owned(),
                    path,
                    kind: Kind::Video,
                    ..Media::default()
                },
            });
            let reserved = reserved_import_names(bench.doc());
            let copy = PendingImport::copy(&project, &source, &reserved)
                .unwrap()
                .unwrap();
            assert_eq!(copy.path, folder.join("take-2.mov"));
            assert_eq!(std::fs::read(&copy.path).unwrap(), b"source");
            assert!(!missing.exists());
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn cancelling_a_copy_leaves_a_replacement_at_its_old_path_alone() {
        let (dir, project, source) = copy_fixture("replaced");
        let copy = PendingImport::copy(&project, &source, &HashSet::new())
            .unwrap()
            .unwrap();
        let old = copy.path.clone();
        std::fs::rename(&old, project.join("moved.mov")).unwrap();
        std::fs::write(&old, b"other!").unwrap();
        drop(copy);
        assert_eq!(std::fs::read(old).unwrap(), b"other!");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn copies_are_exclusive_preserve_sources_and_clean_up_unaccepted_files() {
        let (dir, project, source) = copy_fixture("exclusive");
        let folder = project.join("media");
        let original = folder.join("take.mov");
        let reserved = HashSet::new();
        std::fs::write(&original, b"existing").unwrap();
        let mut first = PendingImport::copy(&project, &source, &reserved)
            .unwrap()
            .unwrap();
        assert_eq!(first.path, folder.join("take-2.mov"));
        assert_eq!(std::fs::read(&first.path).unwrap(), b"source");
        let second = PendingImport::copy(&project, &source, &reserved)
            .unwrap()
            .unwrap();
        assert_eq!(second.path, folder.join("take-3.mov"));
        drop(second);
        assert!(!folder.join("take-3.mov").exists());
        first.kept = true;
        drop(first);
        assert!(folder.join("take-2.mov").is_file());
        assert_eq!(std::fs::read(&original).unwrap(), b"existing");
        assert_eq!(std::fs::read(&source).unwrap(), b"source");
        assert!(
            PendingImport::copy(&project, &original, &reserved)
                .unwrap()
                .is_none()
        );
        assert!(PendingImport::copy(&project, &dir, &reserved).is_err());
        assert!(PendingImport::copy(&project, &dir.join("missing.mov"), &reserved).is_err());
        #[cfg(unix)]
        {
            let other = dir.join("linked");
            std::fs::create_dir(&other).unwrap();
            std::os::unix::fs::symlink(&folder, other.join("media")).unwrap();
            assert!(PendingImport::copy(&other, &source, &reserved).is_err());
            assert!(!folder.join("take-3.mov").exists());
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    /// A bin of four files, each named, and their ids by the short names
    /// the tests use: v1 Zebra.mp4, a1 alpha.wav, i1 Mid.png, v2 apple.mov.
    struct Bin {
        bench: Bench,
        ids: Vec<(&'static str, String)>,
    }

    impl Bin {
        fn doc(&self) -> &Model {
            self.bench.doc()
        }

        /// The id a short name stands for.
        fn id(&self, short: &str) -> String {
            self.ids
                .iter()
                .find(|(name, _)| *name == short)
                .map(|(_, id)| id.clone())
                .unwrap_or_else(|| short.to_owned())
        }

        fn add(
            &mut self,
            short: &'static str,
            name: &str,
            kind: Kind,
            origin: Option<MediaOrigin>,
        ) {
            let media = Media {
                path: format!("/media/{name}"),
                name: name.to_owned(),
                has_sound: kind != Kind::Image,
                kind,
                origin,
                ..Media::default()
            };
            let id = self
                .bench
                .apply(&Command::AddMedia { media })
                .created
                .and_then(|id| id.typed::<MediaId>())
                .expect("added");
            self.ids.push((short, id.to_string()));
        }

        fn remove(&mut self, short: &str) {
            let media = doc_view::parse(&self.id(short)).expect("an id");
            self.bench.apply(&Command::RemoveMedia { media });
        }
    }

    fn project() -> Bin {
        let mut bin = Bin {
            bench: Bench::new(),
            ids: Vec::new(),
        };
        for (short, name, kind) in [
            ("v1", "Zebra.mp4", Kind::Video),
            ("a1", "alpha.wav", Kind::Audio),
            ("i1", "Mid.png", Kind::Image),
            ("v2", "apple.mov", Kind::Video),
        ] {
            bin.add(short, name, kind, None);
        }
        bin
    }

    #[test]
    fn rows_are_assigned_once_and_never_reused() {
        let mut bin = MediaBin::default();
        let mut project = project();
        bin.assign_rows(project.doc());
        let zebra = bin.by_row(project.doc(), 1).expect("row 1").id;
        assert_eq!(zebra, project.id("v1"));
        // The first item goes; its row goes with it and is never given out
        // again, so a payload in flight cannot name the wrong file.
        project.remove("v1");
        bin.assign_rows(project.doc());
        assert!(bin.by_row(project.doc(), 1).is_none());
        project.add("v3", "new.mp4", Kind::Video, None);
        bin.assign_rows(project.doc());
        assert_eq!(
            bin.by_row(project.doc(), 5).expect("a new row").id,
            project.id("v3")
        );
        assert!(bin.by_row(project.doc(), 0).is_none(), "zero names nothing");
        assert!(bin.by_row(project.doc(), -7).is_none());
    }

    #[test]
    fn search_narrows_the_current_kind_and_clears_between_projects() {
        let project = project();
        let mut bin = MediaBin::default();
        bin.query = "  ALp  ".into();
        assert_eq!(bin.visible(project.doc())[0].name(), "alpha.wav");
        bin.filter = MediaFilter::Video;
        assert!(bin.visible(project.doc()).is_empty());
        bin.query = "mP4".into();
        assert_eq!(bin.visible(project.doc())[0].name(), "Zebra.mp4");
        bin.show_new(None);
        assert_eq!(bin.visible(project.doc()).len(), 4);
        bin.query = "no results".into();
        bin.filter = MediaFilter::Speech;
        bin.reset();
        assert!(bin.query.is_empty());
        assert_eq!(bin.visible(project.doc()).len(), 4);
    }

    #[test]
    fn filtering_cannot_drag_or_delete_hidden_media() {
        let project = project();
        let mut bin = MediaBin::default();
        let ids: Vec<_> = bin.visible(project.doc()).iter().map(Entry::id).collect();
        bin.selected.extend(ids.iter().cloned());
        bin.anchor = Some(ids[0].clone());
        bin.query = bin.visible(project.doc())[1].name().to_owned();
        bin.restrict_selection(project.doc());
        assert_eq!(bin.selected.len(), 1);
        assert_eq!(bin.carried(&ids[1]), vec![ids[1].clone()]);
        assert!(bin.anchor.is_none());
    }

    #[test]
    fn a_filter_and_a_sort_shape_the_visible_list() {
        let mut bin = MediaBin::default();
        let project = project();
        bin.filter = MediaFilter::Video;
        bin.sort = 1;
        let names: Vec<String> = bin
            .visible(project.doc())
            .iter()
            .map(|item| item.name().to_owned())
            .collect();
        assert_eq!(names, ["apple.mov", "Zebra.mp4"], "by name, case aside");
        bin.filter = MediaFilter::All;
        bin.sort = 2;
        let names: Vec<String> = bin
            .visible(project.doc())
            .iter()
            .map(|item| item.name().to_owned())
            .collect();
        assert_eq!(names, ["apple.mov", "Zebra.mp4", "alpha.wav", "Mid.png"]);
        bin.sort = 99;
        assert_eq!(
            bin.visible(project.doc()).len(),
            4,
            "an unknown sort keeps the order"
        );
    }

    #[test]
    fn a_generated_voice_is_on_its_own_shelf_and_no_other() {
        let mut bin = MediaBin::default();
        let mut project = project();
        project.add("s1", "Voice 1.wav", Kind::Audio, Some(MediaOrigin::Speech));
        let names = |bin: &MediaBin| -> Vec<String> {
            bin.visible(project.doc())
                .iter()
                .map(|item| item.name().to_owned())
                .collect()
        };
        // Not under All media, not under Audio, though it is audio.
        bin.filter = MediaFilter::All;
        assert_eq!(names(&bin).len(), 4, "the imports, and only them");
        bin.filter = MediaFilter::Audio;
        assert_eq!(names(&bin), ["alpha.wav"]);
        bin.filter = MediaFilter::Speech;
        assert_eq!(names(&bin), ["Voice 1.wav"]);
        // A marquee on the Speech shelf walks the Speech shelf.
        let caught = bin.band(project.doc(), 3, (0, 2), (0, 0), false);
        assert_eq!(caught.len(), 1);
        assert!(caught.contains(&project.id("s1")));
        // Rows are minted for it like any other, so a drag can name it.
        bin.assign_rows(project.doc());
        assert_eq!(
            bin.by_row(project.doc(), 5).expect("row 5").id,
            project.id("s1")
        );
    }

    #[test]
    fn a_click_toggles_only_when_asked() {
        let mut bin = MediaBin::default();
        let project = project();
        let id = |short: &str| project.id(short);
        bin.select(project.doc(), id("a1"), false, false);
        bin.select(project.doc(), id("v1"), false, false);
        assert_eq!(bin.selected.len(), 1);
        assert!(bin.selected.contains(&id("v1")));
        bin.select(project.doc(), id("a1"), true, false);
        assert_eq!(bin.selected.len(), 2);
        bin.select(project.doc(), id("a1"), true, false);
        assert!(!bin.selected.contains(&id("a1")));
    }

    #[test]
    fn shift_click_selects_a_range_in_visible_order() {
        let mut bin = MediaBin::default();
        let project = project();
        let id = |short: &str| project.id(short);
        // Added order: v1, a1, i1, v2. Anchor on v1, Shift on i1 → those three.
        bin.select(project.doc(), id("v1"), false, false);
        bin.select(project.doc(), id("i1"), false, true);
        assert_eq!(bin.selected.len(), 3);
        assert!(
            bin.selected.contains(&id("v1"))
                && bin.selected.contains(&id("a1"))
                && bin.selected.contains(&id("i1"))
        );
        // Sorted by name: alpha.wav, apple.mov, Mid.png, Zebra.mp4.
        // Anchor alpha → Mid includes apple between them.
        bin.sort = 1;
        bin.select(project.doc(), id("a1"), false, false);
        bin.select(project.doc(), id("i1"), false, true);
        assert_eq!(bin.selected.len(), 3);
        assert!(
            bin.selected.contains(&id("a1"))
                && bin.selected.contains(&id("v2"))
                && bin.selected.contains(&id("i1"))
        );
        assert!(!bin.selected.contains(&id("v1")));
    }

    #[test]
    fn a_band_walks_the_visible_grid_and_survives_zero_columns() {
        let mut bin = MediaBin::default();
        let project = project();
        let id = |short: &str| project.id(short);
        // Two columns over all four: rows are (v1 a1) (i1 v2).
        let caught = bin.band(project.doc(), 2, (1, 1), (0, 1), false);
        assert_eq!(caught.len(), 2);
        assert!(caught.contains(&id("a1")) && caught.contains(&id("v2")));
        // Zero or negative columns is one column, not a division by zero.
        let caught = bin.band(project.doc(), 0, (0, 0), (0, 3), false);
        assert_eq!(caught.len(), 4);
        let caught = bin.band(project.doc(), -3, (0, 0), (5, 9), false);
        assert!(caught.is_empty(), "rows past the end catch nothing");
        // Additive keeps what was there; a filter changes the walk.
        bin.selected.insert("x".into());
        bin.filter = MediaFilter::Images;
        let caught = bin.band(project.doc(), 1, (0, 0), (0, 0), true);
        assert_eq!(caught.len(), 2);
        assert!(caught.contains(&id("i1")) && caught.contains("x"));
        // Sort by name: alpha.wav, apple.mov, Mid.png, Zebra.mp4 → cell 1 is apple.
        bin.filter = MediaFilter::All;
        bin.sort = 1;
        let caught = bin.band(project.doc(), 1, (0, 0), (1, 1), false);
        assert_eq!(caught.len(), 1);
        assert!(caught.contains(&id("v2")), "{caught:?}");
    }

    #[test]
    fn a_folder_stands_first_and_what_is_in_it_shows_inside() {
        let mut bin = MediaBin::default();
        let mut project = project();
        let folder = |project: &mut Bin, name: &str, parent, held: &[&str]| {
            let media = held
                .iter()
                .map(|short| doc_view::parse(&project.id(short)).expect("an id"))
                .collect();
            project
                .bench
                .apply(&Command::AddFolder {
                    name: name.to_owned(),
                    parent,
                    media,
                    folders: Vec::new(),
                })
                .created
                .and_then(|id| id.typed::<FolderId>())
                .expect("a folder")
        };
        let shoots = folder(&mut project, "Shoots", None, &["v1"]);
        let day = folder(&mut project, "Day 1", Some(shoots), &["i1"]);
        bin.assign_rows(project.doc());
        let names = |bin: &MediaBin| -> Vec<String> {
            bin.visible(project.doc())
                .iter()
                .map(|entry| entry.name().to_owned())
                .collect()
        };
        assert_eq!(names(&bin), ["Shoots", "alpha.wav", "apple.mov"]);
        assert_eq!(bin.counts(project.doc()), [4, 2, 1, 1]);
        assert!(bin.way(project.doc()).is_empty());
        // A kind is every file of it from here down, folders or not.
        bin.filter = MediaFilter::Images;
        assert_eq!(names(&bin), ["Mid.png"]);
        bin.filter = MediaFilter::All;

        bin.open = Some(shoots);
        assert_eq!(names(&bin), ["Day 1", "Zebra.mp4"]);
        assert_eq!(bin.counts(project.doc()), [2, 1, 0, 1]);
        bin.open = Some(day);
        let way: Vec<String> = bin.way(project.doc()).into_iter().map(|at| at.1).collect();
        assert_eq!(way, ["Shoots", "Day 1"]);

        // A folder carries what is in it, however far down.
        let files = bin.files_of(project.doc(), &[shoots.to_string()]);
        assert_eq!(files.len(), 2);
        assert_eq!(unused_name(project.doc(), None, "Shoots"), "Shoots 2");
        assert_eq!(unused_name(project.doc(), Some(shoots), "Shoots"), "Shoots");

        // The open folder goes, by an undo or a delete: all media again.
        project.bench.apply(&Command::RemoveFolder { folder: day });
        assert!(bin.here(project.doc()).is_none());
        assert!(!bin.selected.contains(&day.to_string()));
    }

    #[test]
    fn a_folder_brought_in_is_read_with_the_folders_in_it() {
        let scratch = std::env::temp_dir().join(format!("corecut-bin-{}", std::process::id()));
        let top = scratch.join("Shoot");
        std::fs::create_dir_all(top.join("Day 2/Empty")).expect("folders");
        std::fs::create_dir_all(top.join(".cache")).expect("folders");
        for file in [
            "b.MP4",
            "a.wav",
            "notes.txt",
            ".hidden.mp4",
            ".cache/c.mp4",
            "Day 2/d.png",
        ] {
            std::fs::write(top.join(file), b"x").expect("a file");
        }
        // A link back up is not followed, or this would never end.
        #[cfg(unix)]
        std::os::unix::fs::symlink(&top, top.join("Day 2/again")).expect("a link");
        let loose = scratch.join("loose.mov");
        std::fs::write(&loose, b"x").expect("a file");

        let found: Vec<(Vec<String>, String)> = files_under(&[top, loose])
            .into_iter()
            .map(|(under, path)| (under, name_of(&path)))
            .collect();
        let at = |under: &[&str], name: &str| {
            let under = under.iter().map(|name| (*name).to_owned()).collect();
            (under, name.to_owned())
        };
        assert_eq!(
            found,
            [
                at(&["Shoot"], "a.wav"),
                at(&["Shoot"], "b.MP4"),
                at(&["Shoot", "Day 2"], "d.png"),
                at(&[], "loose.mov"),
            ]
        );
        let _ = std::fs::remove_dir_all(&scratch);
    }
}
