// SPDX-License-Identifier: AGPL-3.0-or-later
//! Read only saved user layouts. Never load sticker packages, media paths,
//! account data or original text into the shared template catalogue.
use super::*;

#[derive(Clone)]
pub(crate) struct Label {
    pub start: i64,
    pub end: i64,
    pub x: f64,
    pub y: f64,
    pub size: f64,
}
pub(crate) struct Layout {
    pub portrait: bool,
    pub seconds: f64,
    pub labels: Vec<Label>,
}

fn layout(edit: &Value) -> Option<Layout> {
    let mut budget = expand::Budget::default();
    let tracks = expand::tracks(edit, corecut_doc::Rate::FPS_30, &mut budget, &mut |_| {}).ok()?;
    let mut labels = Vec::new();
    let mut end = 0;
    for clip in tracks.into_iter().flatten() {
        end = end.max(clip.end);
        if !matches!(clip.material.group, "texts" | "captions") {
            continue;
        }
        let (mut x, mut y, mut scale) = (0., 0., 1.);
        for layer in &clip.layers {
            let v = &layer.segment["clip"];
            x += scale * number(v, &["transform", "x"]).unwrap_or_default() / 2.;
            y -= scale * number(v, &["transform", "y"]).unwrap_or_default() / 2.;
            scale *= number(v, &["scale", "x"]).unwrap_or(1.).clamp(0.1, 4.);
        }
        if labels.len() >= 64 || !x.is_finite() || !y.is_finite() {
            return None;
        }
        labels.push(Label {
            start: clip.start.max(0),
            end: clip.end,
            x: x.clamp(-0.46, 0.46),
            y: y.clamp(-0.46, 0.46),
            size: (number(clip.material.raw, &["text_size"]).unwrap_or(36.) * scale / 600.)
                .clamp(0.03, 0.16),
        });
    }
    let seconds = end as f64 / corecut_doc::TICKS_PER_SECOND as f64;
    if labels.is_empty() || !(0.1..=60.).contains(&seconds) {
        return None;
    }
    let canvas = [
        &edit["canvas_config"],
        &edit["materials"]["drafts"][0]["draft"]["canvas_config"],
    ]
    .into_iter()
    .find(|c| c["width"].as_u64().unwrap_or(0) > 0);
    let portrait = canvas.is_none_or(|c| c["height"].as_u64() > c["width"].as_u64());
    Some(Layout {
        portrait,
        seconds,
        labels,
    })
}

fn from_folder(root: &Path) -> Vec<Layout> {
    if !direct_path(root, true) {
        return vec![];
    }
    let mut pending = vec![(root.to_owned(), 0)];
    let mut result = vec![];
    let mut bytes = 16 * 1024 * 1024;
    let mut entries = 2048;
    while let Some((folder, depth)) = pending.pop() {
        if result.len() >= 128 || bytes == 0 || entries == 0 {
            break;
        }
        if let Some(Ok(edit)) = edit_in(&folder, &mut bytes) {
            if let Some(layout) = layout(&edit) {
                result.push(layout)
            }
            continue;
        }
        if depth >= 5 {
            continue;
        }
        let Ok(items) = std::fs::read_dir(&folder) else {
            continue;
        };
        let mut children = Vec::new();
        for item in items.take(entries) {
            entries -= 1;
            let Ok(entry) = item else { continue };
            if local(&entry.path()).is_some_and(|meta| meta.is_dir()) {
                children.push((entry.path(), depth + 1))
            }
        }
        children.sort_unstable();
        pending.extend(children.into_iter().rev());
    }
    result
}

pub(crate) fn personal() -> Vec<Layout> {
    let Some(base) = std::env::var_os("LOCALAPPDATA") else {
        return vec![];
    };
    from_folder(&PathBuf::from(base).join("CapCut/User Data/Presets"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn title_layout_ignores_files_and_clips_to_the_outer_trim() {
        let child = serde_json::json!({
            "canvas_config":{"width":1080,"height":1920},
            "materials":{"texts":[{"id":"t","content":"fictional","text_size":30}]},
            "tracks":[{"type":"text","segments":[{"material_id":"t",
                "target_timerange":{"start":500000,"duration":2500000},
                "clip":{"transform":{"x":0.2,"y":-0.2}}}]}]
        });
        let test = serde_json::json!({
            "materials":{"videos":[{"id":"v","type":"video","extra_type_option":2}],
                "drafts":[{"id":"d","type":"combination","draft":child}]},
            "tracks":[{"type":"video","segments":[{"material_id":"v","extra_material_refs":["d"],
                "target_timerange":{"start":0,"duration":2000000},
                "source_timerange":{"start":0,"duration":2000000},
                "clip":{"transform":{"x":0.1,"y":0.1}}}]}]
        });
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("draft_content.json");
        std::fs::write(&file, test.to_string()).unwrap();
        let layouts = from_folder(dir.path());
        assert_eq!(layouts.len(), 1);
        let l = &layouts[0];
        assert!(l.portrait);
        assert_eq!(l.seconds, 2.);
        assert_eq!(l.labels.len(), 1);
        assert!((l.labels[0].x - 0.15).abs() < 0.001);
        assert!((l.labels[0].y - 0.05).abs() < 0.001);
        assert_eq!(std::fs::read_to_string(file).unwrap(), test.to_string());
    }
}
