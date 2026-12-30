// SPDX-License-Identifier: AGPL-3.0-or-later

//! Original titles shared with the web editor. Each is a normal text clip,
//! including its smaller second line, so edits, undo and export use the
//! existing title pipeline. All faces are embedded by corecut-text.

use super::{PresetMotion, PresetRun, PresetStyle, TextPreset};
use serde::Deserialize;

const CATALOG: &str = include_str!("../../../../../mobile/title-catalog.json");

#[derive(Deserialize)]
struct Catalog {
    templates: Vec<Template>,
}

#[derive(Deserialize)]
enum Entrance {
    Still,
    Lift,
    Pop,
    Reveal,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Template {
    id: String,
    name: String,
    category: String,
    text: String,
    subtitle: Option<String>,
    font: String,
    weight: f64,
    italic: bool,
    size: f64,
    color: String,
    accent: Option<String>,
    stroke: String,
    stroke_width: f64,
    shadow: bool,
    align: String,
    offset_y: f64,
    motion: Entrance,
    tags: Vec<String>,
}

impl Template {
    fn preset(self, order: i64) -> TextPreset {
        let mut words = self.text;
        let mut runs = Vec::new();
        if let Some(subtitle) = self.subtitle.filter(|s| !s.trim().is_empty()) {
            words.push('\n');
            let start = words.chars().count() as u32;
            words.push_str(&subtitle);
            runs.push(PresetRun {
                start,
                end: words.chars().count() as u32,
                color: self.accent,
                font_scale: Some(0.48),
                ..Default::default()
            });
        }
        let style = PresetStyle {
            content: Some(words),
            runs: Some(runs),
            font_family: Some(self.font),
            font_size: Some(self.size),
            font_weight: Some(self.weight),
            italic: Some(self.italic),
            color: Some(self.color),
            stroke_color: Some(self.stroke),
            stroke_width: Some(self.stroke_width),
            align: Some(self.align),
            shadow: Some(self.shadow),
            line_height: Some(1.02),
            ..Default::default()
        }
        .over(&self.name);
        let mut tags = self.tags;
        // Keep the entrance editable. Desktop's native motion picker
        // offers a fade in place of the web editor's horizontal reveal.
        let (tag, enter) = match self.motion {
            Entrance::Still => ("Still", None),
            Entrance::Lift => ("Lift", Some("rise")),
            Entrance::Pop => ("Pop", Some("pop")),
            Entrance::Reveal => ("Reveal", Some("fade")),
        };
        tags.push(tag.to_owned());
        let motion = PresetMotion {
            enter: enter.map(str::to_owned),
            enter_seconds: Some(0.55),
            ..Default::default()
        }
        .motion();
        TextPreset {
            id: self.id,
            version: 1,
            name: self.name,
            style,
            offset_y: Some(self.offset_y),
            font: None,
            language: "Latin".to_owned(),
            category: self.category,
            order,
            tags,
            motion,
        }
    }
}

pub(super) fn bundled() -> Vec<TextPreset> {
    let catalog: Catalog = match serde_json::from_str(CATALOG) {
        Ok(catalog) => catalog,
        Err(error) => {
            log::error!("text: the built-in title catalog could not be read: {error}");
            return Vec::new();
        }
    };
    catalog
        .templates
        .into_iter()
        .enumerate()
        .map(|(n, template)| template.preset(n as i64 + 1))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::AppDirs;
    use corecut_text::Fonts;
    use std::collections::HashSet;

    #[test]
    fn each_offline_title_uses_its_own_installed_face_and_editable_lines() {
        let catalog: Catalog = serde_json::from_str(CATALOG).unwrap();
        let fonts = Fonts::bundled();
        let families = fonts.families();
        let mut ids = HashSet::new();
        let mut used = HashSet::new();
        assert!(catalog.templates.len() >= 150);
        for template in catalog.templates {
            let text = template.text.clone();
            let subtitle = template.subtitle.clone().unwrap_or_default();
            let accent = template.accent.as_deref().and_then(super::super::parse_hex);
            let moving = !matches!(template.motion, Entrance::Still);
            let item = template.preset(1);
            let style = &item.style;
            assert!(item.font.is_none(), "no path to a developer's machine");
            assert!(!item.id.contains(':') && ids.insert(item.id.clone()));
            assert!(
                families.contains(&style.font_family),
                "{}",
                style.font_family
            );
            used.insert(style.font_family.clone());
            let missing =
                fonts.missing(&style.font_family, style.font_weight as u16, &style.content);
            assert!(
                missing.is_empty(),
                "{} lacks {missing:?}",
                style.font_family
            );
            assert_eq!(item.motion.is_some(), moving);
            assert!(!text.is_empty());
            if !subtitle.is_empty() {
                assert_eq!(style.content, format!("{text}\n{subtitle}"));
                let run = &style.runs[0];
                assert_eq!(run.start as usize, text.chars().count() + 1);
                assert_eq!(run.end as usize, style.content.chars().count());
                assert_eq!(run.color, accent);
                assert!(run.font_scale.unwrap() < 1.);
            }
        }
        assert_eq!(used.len(), corecut_text::title_fonts().len());
    }

    #[test]
    fn fresh_text_shelf_is_offline_and_keeps_personal_overrides() {
        let root = tempfile::tempdir().unwrap();
        let dirs = AppDirs::under(root.path());
        let items = super::super::all(&dirs);
        assert_eq!(items[0].id, super::super::PLAIN_TITLE);
        assert_eq!(items.len(), bundled().len() + 1);
        assert!(!super::super::fonts_dir(&dirs).exists());
        let folder = super::super::dir(&dirs);
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(
            folder.join("example.toml"),
            format!("id = {:?}\nname = 'My title'\n", items[1].id),
        )
        .unwrap();
        let edited = super::super::all(&dirs);
        assert_eq!(items.len(), edited.len());
        assert!(
            edited
                .iter()
                .any(|item| item.id == items[1].id && item.name == "My title")
        );
    }
}
