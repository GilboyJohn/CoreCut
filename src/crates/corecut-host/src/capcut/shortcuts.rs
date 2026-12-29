// SPDX-License-Identifier: AGPL-3.0-or-later

//! Read the user's local desktop keyboard profile. The selector is never a path.
//! No accounts, cloud data, installation resources or logs are consulted.

use super::{direct_path, local, onboarding::fields};
use serde_json::Value;
use std::{collections::BTreeMap, fs::File, io::Read, path::Path};

/// Explicit choices, in CoreCut's menu order. This is not an on-disk enum.
pub const PROFILES: [&str; 5] = [
    "Custom1",
    "Custom2",
    "Custom3",
    "Premiere Pro",
    "Final Cut Pro X",
];

/// Foreign command identifiers are kept separate from CoreCut dispatch.
/// Only the allowlisted translation in the window may create a binding.
#[derive(Debug)]
pub struct Profile {
    /// A fixed menu name, never text from the source file.
    pub name: &'static str,
    /// Each action can list several alternative key combinations.
    pub sequence: BTreeMap<String, Vec<String>>,
}

/// Settings requests zero for the current profile or a one-based explicit choice.
pub fn read(choice: usize) -> Option<Profile> {
    if !cfg!(windows) {
        return None;
    }
    let root = std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA")?);
    from_config(&root.join("CapCut/User Data/Config"), choice)
}

fn selected(config: &Path) -> Option<&'static str> {
    let mut current = None;
    let mut seen = false;
    fields(&config.join("keymapSettings"), |key, value| {
        if key == "currentKeymapIndex" {
            // The three numbered custom slots are zero-based. The order of
            // named presets is not guaranteed. Ask for an explicit choice
            // rather than inferring an index from sorted JSON object keys.
            current = if seen {
                None
            } else {
                match value {
                    "0" => Some(PROFILES[0]),
                    "1" => Some(PROFILES[1]),
                    "2" => Some(PROFILES[2]),
                    _ => None,
                }
            };
            seen = true;
        }
    });
    current
}

const MAX_BYTES: u64 = 256 * 1024;

fn json(path: &Path) -> Option<Value> {
    if !direct_path(path, false)
        || !local(path).is_some_and(|m| m.is_file() && m.len() <= MAX_BYTES)
    {
        return None;
    }
    let mut bytes = Vec::new();
    File::open(path)
        .ok()?
        .take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    if bytes.len() as u64 > MAX_BYTES {
        return None;
    }
    serde_json::from_slice(bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&bytes)).ok()
}

pub(super) fn from_config(config: &Path, choice: usize) -> Option<Profile> {
    if !config.is_absolute() || !direct_path(config, true) {
        return None;
    }
    let name = match choice.checked_sub(1) {
        None => selected(config)?,
        Some(i) => *PROFILES.get(i)?,
    };
    let folder = config.join("Shortcut");
    let path = folder.join(format!("{name}.json"));
    if !direct_path(&path, false) {
        return None;
    }
    // A newer standalone file takes priority. Never replace an unreadable,
    // malformed or linked user file with a potentially stale combined map.
    let doc = if path
        .symlink_metadata()
        .is_err_and(|e| e.kind() == std::io::ErrorKind::NotFound)
    {
        json(&folder.join("combined.json"))?
            .as_object_mut()?
            .remove(name)?
    } else {
        json(&path)?
    };
    if doc.get("name")?.as_str()? != name {
        return None;
    }
    let values = doc.get("sequence")?.as_object()?;
    if values.is_empty() || values.len() > 1024 {
        return None;
    }
    let mut sequence = BTreeMap::new();
    for (id, keys) in values {
        if !id.is_empty() && id.len() <= 96 {
            let keys = keys
                .as_array()
                .filter(|v| v.len() <= 16)
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .filter(|s| !s.is_empty() && s.len() <= 64)
                .map(str::to_owned)
                .collect();
            sequence.insert(id.clone(), keys);
        }
    }
    Some(Profile { name, sequence })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn fixture() -> tempfile::TempDir {
        let root = tempfile::tempdir().unwrap();
        let cfg = root.path();
        fs::create_dir(cfg.join("Shortcut")).unwrap();
        fs::write(
            cfg.join("keymapSettings"),
            "\u{feff}[Other]\ncurrentKeymapIndex=0\n[General]\ncurrentKeymapIndex=1\n",
        )
        .unwrap();
        fs::write(cfg.join("Shortcut/combined.json"), br#"{"Custom2":{"name":"Custom2","sequence":{"cutoff":["Ctrl+T"]}},"Premiere Pro":{"name":"Premiere Pro","sequence":{"del":["Del"]}}}"#).unwrap();
        root
    }

    #[test]
    fn selected_and_explicit_profiles_read_only_the_requested_slot() {
        let tmp = fixture();
        let root = tmp.path();
        let selected = from_config(root, 0).unwrap();
        assert_eq!(selected.name, "Custom2");
        assert_eq!(selected.sequence["cutoff"], ["Ctrl+T"]);
        assert_eq!(from_config(root, 4).unwrap().name, "Premiere Pro");
        assert!(from_config(root, usize::MAX).is_none());
        assert!(from_config(root, 1).is_none());
        let edited = root.join("Shortcut/Custom2.json");
        let source = "\u{feff}{\"name\":\"Custom2\",\"sequence\":{\"cutoff\":[null,\"Alt+X\"],\"del\":false}}";
        fs::write(&edited, source).unwrap();
        let selected = from_config(root, 0).unwrap();
        assert_eq!(selected.sequence["cutoff"], ["Alt+X"]);
        assert!(selected.sequence["del"].is_empty());
        assert_eq!(fs::read_to_string(&edited).unwrap(), source);
    }

    #[test]
    fn invalid_maps_and_ambiguous_selectors_never_fall_back_to_another_profile() {
        let tmp = fixture();
        let root = tmp.path();
        let edited = root.join("Shortcut/Custom2.json");
        for body in [
            "{",
            "[]",
            r#"{"name":"Custom1","sequence":{"del":["X"]}}"#,
            r#"{"name":"Custom2","sequence":{}}"#,
        ] {
            fs::write(&edited, body).unwrap();
            assert!(from_config(root, 0).is_none());
        }
        fs::write(&edited, vec![b' '; MAX_BYTES as usize + 1]).unwrap();
        assert!(from_config(root, 0).is_none());
        fs::remove_file(edited).unwrap();
        for selector in [
            "1\ncurrentKeymapIndex=2",
            "1\ncurrentKeymapIndex=1",
            "3",
            "../Custom2",
            "99",
            "-1",
        ] {
            fs::write(
                root.join("keymapSettings"),
                format!("[General]\ncurrentKeymapIndex={selector}"),
            )
            .unwrap();
            assert!(from_config(root, 0).is_none());
            assert!(from_config(root, 2).is_some());
        }
        assert!(from_config(&root.join("Shortcut/.."), 2).is_none());
    }

    #[cfg(unix)]
    #[test]
    fn linked_profile_is_rejected_even_with_combined_backup() {
        let tmp = fixture();
        let root = tmp.path();
        fs::write(
            root.join("map.json"),
            br#"{"name":"Custom2","sequence":{"undo":["U"]}}"#,
        )
        .unwrap();
        std::os::unix::fs::symlink(root.join("map.json"), root.join("Shortcut/Custom2.json"))
            .unwrap();
        assert!(from_config(root, 0).is_none());
    }
}
