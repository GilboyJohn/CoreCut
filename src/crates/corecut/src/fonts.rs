// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Jareer Abdullah

//! The base fonts, lent to the window, and the faces it falls back on for
//! the scripts they have no glyphs for.
//!
//! corecut-text embeds the base fonts for the titles it paints; the window
//! draws its own text, and a text preset's card names the preset in the
//! preset's face. So the same bytes are handed to Slint's font collection
//! once, at start, before any window exists, rather than embedded a second
//! time.
//!
//! Use CapCut Sans Text if the operating system already provides it.
//! The bundled Inter family keeps the interface usable offline. Noto
//! covers the scripts absent from those faces on minimal installations.
//!
//! The Noto faces live in corecut-text, which falls back on them for titles
//! too; their sources, the way they were cut and their licences are on
//! `corecut_text::SCRIPT_FALLBACKS`, and THIRD_PARTY_NOTICES.md lists them.

use std::sync::Arc;

use slint::fontique_012::fontique::{self, FallbackKey, FamilyId, Language, Script};

const CJK_FALLBACK: &[u8] = corecut_text::NOTO_SANS_CJK_SC;
const ARABIC_FALLBACK: &[u8] = corecut_text::NOTO_SANS_ARABIC_UI;
const HEBREW_FALLBACK: &[u8] = corecut_text::NOTO_SANS_HEBREW;
const DEVANAGARI_FALLBACK: &[u8] = corecut_text::NOTO_SANS_DEVANAGARI;
const BENGALI_FALLBACK: &[u8] = corecut_text::NOTO_SANS_BENGALI;
const THAI_FALLBACK: &[u8] = corecut_text::NOTO_SANS_THAI;

/// A face the window falls back on, and the fallback lists it goes on: a
/// script, and the locales fontique keeps a list of its own for under it
/// ("" is the script's default list).
struct Fallback {
    face: &'static [u8],
    family: &'static str,
    scripts: &'static [(&'static str, &'static [&'static str])],
}

/// Every bundled fallback face. Han goes under every locale fontique keeps
/// a list of its own for - Simplified Chinese is the default, and Taiwan,
/// Hong Kong, Macau and Singapore, Japanese and Korean each have one - and
/// Arabic under Persian's and Urdu's as well as its default, Arabic's.
const FALLBACKS: [Fallback; 6] = [
    Fallback {
        face: CJK_FALLBACK,
        family: "Noto Sans CJK SC",
        scripts: &[
            (
                "Hani",
                &["", "zh-TW", "zh-HK", "zh-MO", "zh-SG", "ja", "ko"],
            ),
            ("Hang", &[""]),
            ("Hira", &[""]),
            ("Kana", &[""]),
            ("Bopo", &[""]),
        ],
    },
    Fallback {
        face: ARABIC_FALLBACK,
        family: "Noto Sans Arabic UI",
        scripts: &[("Arab", &["", "fa", "ur"])],
    },
    Fallback {
        face: HEBREW_FALLBACK,
        family: "Noto Sans Hebrew",
        scripts: &[("Hebr", &[""])],
    },
    Fallback {
        face: DEVANAGARI_FALLBACK,
        family: "Noto Sans Devanagari",
        scripts: &[("Deva", &[""])],
    },
    Fallback {
        face: BENGALI_FALLBACK,
        family: "Noto Sans Bengali",
        scripts: &[("Beng", &[""])],
    },
    Fallback {
        face: THAI_FALLBACK,
        family: "Noto Sans Thai",
        scripts: &[("Thai", &[""])],
    },
];

const LOCAL_INTERFACE: &str = "CapCut Sans Text";
const BUNDLED_INTERFACE: &str = "Inter";
const INTER_SCRIPTS: [&str; 3] = ["Latn", "Cyrl", "Grek"];

fn interface_family(collection: &mut fontique::Collection) -> &'static str {
    if collection.family_id(LOCAL_INTERFACE).is_some() {
        LOCAL_INTERFACE
    } else {
        BUNDLED_INTERFACE
    }
}

/// Registers every base font with the window's text renderer, and each
/// bundled face as the fallback for its scripts.
pub fn register() -> &'static str {
    let mut collection = slint::fontique_012::shared_collection();
    register_base(&mut collection);
    let registered = register_fallbacks(&mut collection);
    log::debug!("fonts: {} fallback families registered", registered.len());
    interface_family(&mut collection)
}

/// Registers the base fonts with `collection`, and puts Inter on the
/// Latin, Cyrillic and Greek fallback lists, behind the system faces.
/// What was added: each family with its faces, once per file.
fn register_base(
    collection: &mut fontique::Collection,
) -> Vec<(FamilyId, Vec<fontique::FontInfo>)> {
    let mut registered = Vec::new();
    for face in corecut_text::BASE_FONTS
        .into_iter()
        .chain(corecut_text::title_fonts())
    {
        let blob = fontique::Blob::new(Arc::new(face));
        registered.extend(collection.register_fonts(blob, None));
    }
    let inter = registered
        .iter()
        .map(|(family, _)| *family)
        .find(|family| collection.family_name(*family) == Some(BUNDLED_INTERFACE));
    if let Some(inter) = inter {
        for script in INTER_SCRIPTS {
            if let Ok(script) = script.parse::<Script>() {
                collection.append_fallbacks(FallbackKey::from(script), std::iter::once(inter));
            }
        }
    }
    registered
}

/// Registers each bundled face with `collection` and appends it to the
/// fallback list of every script it is for, behind whatever the machine
/// has. What was added: each family with its faces, in [`FALLBACKS`]'
/// order.
fn register_fallbacks(
    collection: &mut fontique::Collection,
) -> Vec<(FamilyId, Vec<fontique::FontInfo>)> {
    let mut out = Vec::new();
    for fallback in &FALLBACKS {
        let blob = fontique::Blob::new(Arc::new(fallback.face));
        let registered = collection.register_fonts(blob, None);
        let families: Vec<FamilyId> = registered.iter().map(|(family, _)| *family).collect();
        for key in fallback_keys(fallback) {
            collection.append_fallbacks(key, families.iter().copied());
        }
        if registered.is_empty() {
            log::warn!(
                "fonts: the bundled {} face would not register; text in its scripts falls back to the system's fonts",
                fallback.family
            );
        }
        out.extend(registered);
    }
    out
}

/// The fallback lists `fallback` goes on, each once: a locale that shares
/// its script's default list, such as zh-Hans or ar, is not named, or
/// the face would be appended to that list twice.
fn fallback_keys(fallback: &Fallback) -> Vec<FallbackKey> {
    let mut keys = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for (script, locales) in fallback.scripts {
        let Ok(script) = script.parse::<Script>() else {
            continue;
        };
        for locale in *locales {
            let language = if locale.is_empty() {
                None
            } else {
                Language::parse(locale).ok()
            };
            let key = FallbackKey::new(script, language.as_ref());
            if seen.insert(key) {
                keys.push(key);
            }
        }
    }
    keys
}

#[cfg(test)]
mod tests {
    use super::*;

    fn collection() -> fontique::Collection {
        fontique::Collection::new(fontique::CollectionOptions {
            shared: false,
            system_fonts: false,
        })
    }

    /// Each bundled face registers as one family under its own name and
    /// goes on the fallback list of every script it is for, so a word in
    /// that script has somewhere to go on a machine with no font of its
    /// own for it.
    #[test]
    fn each_face_is_the_fallback_for_its_scripts() {
        let mut collection = collection();
        let registered = register_fallbacks(&mut collection);
        assert_eq!(registered.len(), FALLBACKS.len());
        for (fallback, (family, _)) in FALLBACKS.iter().zip(&registered) {
            assert_eq!(collection.family_name(*family), Some(fallback.family));
            for key in fallback_keys(fallback) {
                let listed: Vec<FamilyId> = collection.fallback_families(key).collect();
                assert_eq!(listed, vec![*family], "{} on {key:?}", fallback.family);
            }
        }
        // The lists a Chinese, Korean, Persian or Urdu word is looked up
        // by, named the way the shaper names them.
        for (script, locale, family) in [
            ("Hani", None, "Noto Sans CJK SC"),
            ("Hani", Some("zh-TW"), "Noto Sans CJK SC"),
            ("Hani", Some("ko"), "Noto Sans CJK SC"),
            ("Hang", None, "Noto Sans CJK SC"),
            ("Arab", None, "Noto Sans Arabic UI"),
            ("Arab", Some("ar"), "Noto Sans Arabic UI"),
            ("Arab", Some("fa"), "Noto Sans Arabic UI"),
            ("Arab", Some("ur"), "Noto Sans Arabic UI"),
            ("Hebr", Some("he"), "Noto Sans Hebrew"),
            ("Deva", Some("hi"), "Noto Sans Devanagari"),
            ("Beng", Some("bn"), "Noto Sans Bengali"),
            ("Thai", Some("th"), "Noto Sans Thai"),
        ] {
            let script: Script = script.parse().expect("a script");
            let language = locale.and_then(|locale| Language::parse(locale).ok());
            let key = FallbackKey::new(script, language.as_ref());
            let listed: Vec<FamilyId> = collection.fallback_families(key).collect();
            assert_eq!(listed.len(), 1, "{key:?}");
            assert_eq!(collection.family_name(listed[0]), Some(family), "{key:?}");
        }
    }

    #[test]
    fn installed_interface_takes_precedence_without_changing_title_defaults() {
        let mut collection = collection();
        // Simulate a local family lookup without a system font dependency.
        let face = corecut_text::BASE_FONTS[0];
        collection.register_fonts(
            fontique::Blob::new(Arc::new(face)),
            Some(fontique::FontInfoOverride {
                family_name: Some(LOCAL_INTERFACE),
                ..Default::default()
            }),
        );
        register_base(&mut collection);
        assert_eq!(interface_family(&mut collection), "CapCut Sans Text");
        assert_eq!(corecut_text::BUNDLED_FAMILY, "Hanken Grotesk");
    }

    /// Inter remains available when the platform lacks a complete UI family.
    #[test]
    fn offline_interface_uses_the_registered_inter_faces() {
        let mut collection = collection();
        register_base(&mut collection);
        assert_eq!(interface_family(&mut collection), "Inter");
        assert!(collection.family_id(BUNDLED_INTERFACE).is_some());
        for script in INTER_SCRIPTS {
            let script: Script = script.parse().expect("a script");
            let listed: Vec<FamilyId> = collection.fallback_families(script).collect();
            assert_eq!(listed.len(), 1, "{script:?}");
            assert_eq!(collection.family_name(listed[0]), Some("Inter"));
        }
    }

    /// Every bundled title face is also available to the inspector's font
    /// picker on a machine without any of the families installed.
    #[test]
    fn the_picker_registers_every_title_face() {
        let mut collection = collection();
        let registered = register_base(&mut collection);
        let count = corecut_text::title_fonts().len();
        assert_eq!(registered.len(), corecut_text::BASE_FONTS.len() + count);
        let ids: std::collections::HashSet<_> = registered
            .iter()
            .skip(corecut_text::BASE_FONTS.len())
            .map(|(id, _)| *id)
            .collect();
        assert_eq!(ids.len(), count);
        assert_eq!(interface_family(&mut collection), "Inter");
    }

    /// Every character every shipped locale uses has a glyph in the
    /// bundled interface face or in a face this module puts on
    /// a fallback list, so no word of the interface is a box on a machine
    /// with no font of its own for its script. Read off the faces' own
    /// character maps.
    #[test]
    fn every_locale_has_a_glyph_for_every_character() {
        const INTERFACE: &[u8] = include_bytes!("../../corecut-text/fonts/Inter-Regular.ttf");
        let mut collection = collection();
        let mut faces: Vec<(&[u8], fontique::FontInfo)> = Vec::new();
        let interface = collection.register_fonts(fontique::Blob::new(Arc::new(INTERFACE)), None);
        assert_eq!(
            collection.family_name(interface[0].0),
            Some(BUNDLED_INTERFACE)
        );
        faces.push((INTERFACE, interface[0].1[0].clone()));
        for (fallback, (_, infos)) in FALLBACKS.iter().zip(register_fallbacks(&mut collection)) {
            faces.push((fallback.face, infos[0].clone()));
        }
        let charmaps: Vec<_> = faces
            .iter()
            .map(|(bytes, info)| {
                info.charmap_index()
                    .charmap(bytes)
                    .expect("the face has a character map")
            })
            .collect();
        let mut failures = Vec::new();
        for (code, text) in crate::i18n::BUILT_IN {
            let mut missing: Vec<char> = text
                .chars()
                .filter(|ch| !ch.is_control())
                .filter(|ch| {
                    !charmaps
                        .iter()
                        .any(|charmap| charmap.map(*ch).is_some_and(|glyph| glyph != 0))
                })
                .collect();
            missing.sort_unstable();
            missing.dedup();
            if !missing.is_empty() {
                failures.push(format!("{code} has no glyph for {missing:?}"));
            }
        }
        assert!(failures.is_empty(), "{}", failures.join("\n"));
    }

    #[test]
    fn every_fallback_key_is_listed_once() {
        for fallback in &FALLBACKS {
            let keys = fallback_keys(fallback);
            let unique: std::collections::HashSet<_> = keys.iter().copied().collect();
            assert_eq!(keys.len(), unique.len(), "{}", fallback.family);
            let named: usize = fallback
                .scripts
                .iter()
                .map(|(_, locales)| locales.len())
                .sum();
            assert_eq!(keys.len(), named, "{}: {keys:?}", fallback.family);
        }
    }
}
