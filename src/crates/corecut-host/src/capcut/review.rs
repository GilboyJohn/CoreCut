// SPDX-License-Identifier: AGPL-3.0-or-later

//! Keep clip-level diagnostics local to the new project. Only importer
//! messages, catalogue keys and positions belong here, never paths, labels,
//! original title text, metadata, or links supplied by a draft.

use super::*;
use std::fmt::Write;

const MAX_LINES: usize = 4096;
const MAX_BYTES: usize = 1024 * 1024;

#[derive(Default)]
pub(super) struct Report {
    position: Option<(usize, usize, i64)>,
    issues: Vec<String>,
    lines: String,
    reviewed: usize,
    omitted: usize,
    skipped: usize,
    titles: usize,
    audio: usize,
    sounds: usize,
    sound_slots: usize,
    transitions: usize,
    effects: usize,
    filters: usize,
}

impl Report {
    pub fn start(&mut self, tab: usize, lane: usize, start: i64) {
        self.flush(None);
        self.position = Some((tab + 1, lane + 1, start));
    }

    pub fn missing_cut(&mut self, tab: usize, lane: usize, edge: Tick) {
        self.start(tab, lane, edge.get());
        self.issue("transition without an incoming clip");
        self.flush(None);
    }

    pub fn issue(&mut self, message: &str) {
        if !self.issues.iter().any(|s| s == message) {
            self.issues.push(message.to_owned());
        }
    }

    // Count only committed items. A failed transaction must not look like
    // a successful placement in the review file.
    pub fn saved(&mut self, item: &Item, group: &str, raw: &Value, silent: bool) {
        self.sound_slots += usize::from(silent);
        self.titles += usize::from(matches!(item.content, Content::Title(_)));
        self.audio += usize::from(group == "audios");
        self.sounds += usize::from(group == "audios" && raw["type"] == "sound");
        self.transitions += usize::from(item.cut_in.is_some()) + usize::from(item.is_transition());
        self.effects += item.effects.len();
        self.filters += item.filters.len();
        self.flush(Some(item));
    }

    fn flush(&mut self, saved: Option<&Item>) {
        let Some((tab, lane, start)) = self.position.take() else {
            return;
        };
        if saved.is_none() {
            self.skipped += 1;
        } else if self.issues.is_empty() {
            return;
        }
        if self.reviewed >= MAX_LINES || self.lines.len() >= MAX_BYTES {
            self.omitted += 1;
        } else {
            let ms = corecut_doc::rescale(start, 1_000, corecut_doc::TICKS_PER_SECOND).unwrap_or(0);
            let _ = write!(
                self.lines,
                "Timeline {tab} | track {lane} | {:02}:{:02}:{:02}.{:03} | ",
                ms / 3_600_000,
                ms / 60_000 % 60,
                ms / 1_000 % 60,
                ms % 1_000
            );
            if let Some(item) = saved {
                self.lines.push_str("Review");
                for package in item.packages().take(8) {
                    let _ = write!(self.lines, " {package}");
                }
            } else {
                self.lines.push_str("Skipped");
            }
            let _ = writeln!(self.lines, " | {}", self.issues.join(" / "));
            self.reviewed += 1;
        }
        self.issues.clear();
    }

    pub fn finish(mut self, unresolved: usize) -> String {
        self.flush(None);
        let mut text = format!(
            "Saved placements\nTitles and captions {} | audio clips {} (marked as sounds {}) | transitions {}\nPicture effects {} | audio filters {} | skipped placements {}\n",
            self.titles,
            self.audio,
            self.sounds,
            self.transitions,
            self.effects,
            self.filters,
            self.skipped + unresolved
        );
        if unresolved != 0 {
            let _ = writeln!(
                text,
                "{unresolved} skipped before placement due to invalid timing, unresolved media or compounds."
            );
        }
        if self.sound_slots > 0 {
            let _ = writeln!(
                text,
                "{} silent sound placements need a local recording.",
                self.sound_slots
            );
        }
        if !self.lines.is_empty() {
            text.push_str("\nReview by time (tracks counted from the bottom, times in hours:minutes:seconds.milliseconds)\n");
            text.push_str(&self.lines);
        }
        if self.omitted != 0 {
            let _ = writeln!(text, "{} further review entries omitted.", self.omitted);
        }
        text
    }
}
