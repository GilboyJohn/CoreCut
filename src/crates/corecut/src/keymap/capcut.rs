// SPDX-License-Identifier: AGPL-3.0-or-later

//! Translate commands, never inferred behaviour from a key's default spelling.
//! A single-key capture deliberately evicts an owner. A bulk import must not.

use super::{Preferences, action, answers, bound, reserved, resolve};
use corecut_host::capcut::shortcuts::Profile;
use std::collections::BTreeMap;

fn target(command: &str) -> Option<&'static str> {
    Some(match command {
        "importMedia" => "import",
        "exportVideo" => "export",
        "storeSingelFrame" | "storeSingleFrame" => "save-frame",
        "undo" => "undo",
        "redo" => "redo",
        "selectAll" => "select-all",
        "copy" => "copy",
        "paste" => "paste",
        "copySegAttribute" => "copy-settings",
        "pasteSegAttribute" => "paste-settings",
        "cutoff" => "split",
        "cutLeft" => "delete-left",
        "cutRight" => "delete-right",
        "del" => "delete",
        "switchToCut" => "split-tool",
        "adsorb" => "snap",
        "mainTrackAdsorb" => "magnetic",
        "linkage" => "linkage",
        "largePreFrame" => "step-back-10",
        "largeNextFrame" => "step-forward-10",
        "preview" => "preview-axis",
        "showFullscreen" => "preview-full",
        "zoomIn" => "zoom-in",
        "zoomOut" => "zoom-out",
        "togglePlay" => "play",
        "locateFirstFrame" => "start",
        "locateLastFrame" => "end",
        "prevFrame" => "step-back",
        "nextFrame" => "step-forward",
        "prevCutPoint" => "prev-edit",
        "nextCutPoint" => "next-edit",
        _ => return None,
    })
}

// CapCut uses Qt-style spellings, including Ctrl++ for the literal plus key.
// Use the same modifier order and plus convention as the capture field.
fn normalize(text: &str) -> Option<String> {
    if text.len() > 64 || !text.is_ascii() || text.bytes().any(|b| b.is_ascii_control()) {
        return None;
    }
    let input = text.trim().to_ascii_lowercase();
    let mut rest = input.as_str();
    let (mut ctrl, mut shift, mut alt) = (false, false, false);
    while rest != "+" {
        let Some((part, next)) = rest.split_once('+') else {
            break;
        };
        match part.trim() {
            "ctrl" | "control" if !ctrl => ctrl = true,
            "shift" if !shift => shift = true,
            "alt" if !alt => alt = true,
            _ => return None,
        }
        rest = next.trim();
    }
    let key = match rest {
        "+" | "plus" => "plus",
        "del" => "delete",
        "enter" => "return",
        "backspace" | "delete" | "return" | "home" | "end" | "space" | "up" | "down" | "left"
        | "right" | "f1" | "f2" | "f3" | "f4" | "f5" | "f6" | "f7" | "f8" | "f9" | "f10"
        | "f11" | "f12" => rest,
        single if single.len() == 1 && single.as_bytes()[0].is_ascii_graphic() => single,
        _ => return None,
    };
    let mut chord = String::new();
    if ctrl {
        chord.push_str("ctrl+");
    }
    if alt {
        chord.push_str("alt+");
    }
    if shift && key != "plus" {
        chord.push_str("shift+");
    }
    chord.push_str(key);
    if reserved(&chord) || matches!(chord.as_str(), "alt+f4" | "ctrl+alt+delete") {
        return None;
    }
    Some(chord)
}

#[derive(Clone, Default, PartialEq, Eq, Debug)]
pub(crate) struct Plan {
    pub(crate) changes: BTreeMap<&'static str, String>,
    pub(crate) matching: usize,
    pub(crate) protected: usize,
    pub(crate) conflicts: usize,
    pub(crate) unsupported: usize,
}

impl Plan {
    /// Compute a set of simultaneous moves. If a target is occupied by a
    /// key that cannot move, reject the whole chain, including earlier
    /// moves into a now-stationary owner's slot. Swaps remain possible.
    pub(crate) fn preview(prefs: &Preferences, profile: &Profile) -> Self {
        let mut plan = Self::default();
        let mut moves = Vec::new();
        for (command, keys) in &profile.sequence {
            let Some(id) = target(command) else {
                plan.unsupported += 1;
                continue;
            };
            let Some(chord) = keys.iter().find_map(|key| normalize(key)) else {
                plan.unsupported += 1;
                continue;
            };
            let row = action(id).expect("mapped command");
            if answers(prefs, row, &chord) || resolve(prefs, &chord) == Some(id) {
                plan.matching += 1;
            } else if prefs
                .keybinds
                .get(id)
                .is_some_and(|old| old.is_empty() || prefs.imported_keybinds.get(id) != Some(old))
            {
                plan.protected += 1;
            } else {
                moves.push((id, chord));
            }
        }
        for (id, chord) in &moves {
            if moves
                .iter()
                .filter(|(dest, key)| dest == id || key == chord)
                .count()
                != 1
            {
                plan.conflicts += 1;
            } else {
                plan.changes.insert(*id, chord.clone());
            }
        }
        loop {
            let before = plan.changes.len();
            let keys = plan.changes.keys().copied().collect::<Vec<_>>();
            plan.changes.retain(|id, chord| {
                let free = |key: &str| {
                    resolve(prefs, key).is_none_or(|owner| owner == *id || keys.contains(&owner))
                };
                let row = action(id).expect("mapped command");
                // Restoring a default restores every alias, including Ctrl+Y.
                if row.defaults.contains(&chord.as_str()) {
                    row.defaults.iter().all(|key| free(key))
                        && (*id != "redo" || cfg!(target_os = "macos") || free("ctrl+y"))
                } else {
                    free(chord)
                }
            });
            plan.conflicts += before - plan.changes.len();
            if before == plan.changes.len() {
                break;
            }
        }
        plan
    }

    pub(crate) fn apply(&self, prefs: &mut Preferences) {
        for (&id, chord) in &self.changes {
            if action(id).is_some_and(|row| row.defaults.contains(&chord.as_str())) {
                prefs.keybinds.remove(id);
                prefs.imported_keybinds.remove(id);
            } else {
                prefs.keybinds.insert(id.to_owned(), chord.clone());
                prefs.imported_keybinds.insert(id.to_owned(), chord.clone());
            }
        }
    }

    pub(crate) fn label<'a>(&'a self, prefs: &'a Preferences, id: &str) -> Option<&'a str> {
        self.changes
            .get(id)
            .map(String::as_str)
            .or_else(|| bound(prefs, id))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::keymap::{bind, reset, reset_all};

    fn profile(rows: &[(&str, &[&str])]) -> Profile {
        Profile {
            name: "Custom1",
            sequence: rows
                .iter()
                .map(|(id, keys)| (id.to_string(), keys.iter().map(|s| s.to_string()).collect()))
                .collect(),
        }
    }

    #[test]
    fn normalizes_key_tokens_using_corecut_order_and_rejects_unknown_or_reserved_keys() {
        for (input, output) in [
            ("Shift+Alt+Ctrl+K", "ctrl+alt+shift+k"),
            ("Ctrl++", "ctrl+plus"),
            ("+", "plus"),
            ("Shift++", "plus"),
            ("Del", "delete"),
            ("Alt+Return", "alt+return"),
            ("Control+F12", "ctrl+f12"),
            ("Ctrl+-", "ctrl+-"),
            ("left", "left"),
        ] {
            assert_eq!(normalize(input).as_deref(), Some(output));
        }
        for bad in [
            "",
            "Ctrl+",
            "Shift",
            "Ctrl+Ctrl+Q",
            "Meta+R",
            "Tab",
            "Escape",
            "Ctrl+W",
            "Ctrl+O",
            "Alt+F4",
            "Ctrl+Alt+Del",
            "LeftMouseButton",
            "Wheel",
            "Ctrl_hold",
            "Ctrl+..\n",
            "Ctrl+B\n",
            "Ctrl+B, Ctrl+C",
            "β",
            "F17",
        ] {
            assert_eq!(normalize(bad), None, "{bad}");
        }
    }

    #[test]
    fn preview_preserves_aliases_and_only_copies_compatible_commands() {
        let mut p = Preferences::default();
        let profile = profile(&[
            ("cutoff", &["Ctrl+K"]),
            ("del", &["Backspace", "Del"]),
            ("togglePlay", &["Mouse", "Space"]),
            ("cutLeft", &["W"]),
            ("cutRight", &["Q"]),
            ("adsorb", &["S"]),
            ("preview", &["Shift+P"]),
            ("zoomIn", &["+", "="]),
            ("zoomOut", &["-"]),
            ("exportVideo", &["Ctrl+M"]),
            ("switchToCut", &["C"]),
            ("storeSingelFrame", &[""]),
            ("unsupported", &["Ctrl+X"]),
        ]);
        let plan = Plan::preview(&p, &profile);
        assert!(p.keybinds.is_empty());
        assert_eq!(plan.label(&p, "split"), Some("ctrl+k"));
        assert_eq!(
            (
                plan.changes.len(),
                plan.matching,
                plan.conflicts,
                plan.unsupported
            ),
            (8, 2, 1, 2)
        );
        plan.apply(&mut p);
        for (key, id) in [
            ("ctrl+k", "split"),
            ("delete", "delete"),
            ("backspace", "delete"),
            ("w", "delete-left"),
            ("s", "snap"),
            ("shift+p", "preview-axis"),
            ("plus", "zoom-in"),
            ("ctrl+m", "export"),
            ("c", "crop"),
        ] {
            assert_eq!(resolve(&p, key), Some(id));
        }
        assert!(Plan::preview(&p, &profile).changes.is_empty());
        reset_all(&mut p);
        assert!(p.imported_keybinds.is_empty());
        assert_eq!(resolve(&p, "ctrl+b"), Some("split"));
    }

    #[test]
    fn manual_edits_including_unbound_actions_are_protected_on_refresh() {
        let mut p = Preferences::default();
        Plan::preview(
            &p,
            &profile(&[("cutoff", &["J"]), ("exportVideo", &["F6"])]),
        )
        .apply(&mut p);
        bind(&mut p, "split", "k");
        bind(&mut p, "copy", "ctrl+v");
        let plan = Plan::preview(
            &p,
            &profile(&[
                ("cutoff", &["T"]),
                ("exportVideo", &["F7"]),
                ("copy", &["J"]),
                ("paste", &["I"]),
            ]),
        );
        assert_eq!((plan.changes.len(), plan.protected), (1, 3));
        plan.apply(&mut p);
        assert_eq!(resolve(&p, "k"), Some("split"));
        assert_eq!(resolve(&p, "f7"), Some("export"));
        assert_eq!(bound(&p, "paste"), None);
        reset(&mut p, "export");
        assert!(!p.imported_keybinds.contains_key("export"));
    }

    #[test]
    fn timeline_switches_and_custom_frame_jumps_can_be_imported_and_reset() {
        let mut p = Preferences::default();
        let source = profile(&[
            ("mainTrackAdsorb", &["Alt+L"]),
            ("linkage", &["Ctrl+L"]),
            ("largePreFrame", &["F7"]),
            ("largeNextFrame", &["F8"]),
        ]);
        let plan = Plan::preview(&p, &source);
        assert_eq!(plan.changes.len(), 4);
        plan.apply(&mut p);
        assert_eq!(resolve(&p, "alt+l"), Some("magnetic"));
        assert_eq!(resolve(&p, "ctrl+l"), Some("linkage"));
        assert_eq!(resolve(&p, "f7"), Some("step-back-10"));
        assert_eq!(resolve(&p, "f8"), Some("step-forward-10"));
        assert_eq!(resolve(&p, "shift+left"), None);
        reset(&mut p, "step-back-10");
        assert_eq!(resolve(&p, "shift+left"), Some("step-back-10"));
    }

    #[test]
    fn blocked_chains_duplicate_targets_and_derived_step_keys_are_kept_intact() {
        let p = Preferences::default();
        let plan = Plan::preview(
            &p,
            &profile(&[
                ("cutoff", &["Q"]),
                ("cutLeft", &["W"]),
                ("cutRight", &["C"]),
                ("undo", &["J"]),
                ("copy", &["J"]),
                ("nextFrame", &["Shift+Left"]),
            ]),
        );
        assert!(plan.changes.is_empty());
        assert_eq!(plan.conflicts, 6);
        assert_eq!(resolve(&p, "shift+left"), Some("step-back-10"));
    }
}
