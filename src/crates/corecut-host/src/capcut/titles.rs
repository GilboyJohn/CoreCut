// SPDX-License-Identifier: AGPL-3.0-or-later

//! Keep imported text editable. Only the family and style names are used
//! to select a local face. Never load a font from a path in a draft.

use super::animation::{combine, product, sum};
use super::*;
use corecut_doc::model::Picture;

// Measured from the glyph advances and baselines of centred desktop
// captions at several sizes. The rich size is a canvas unit, not the
// legacy integer text_size. Font metrics can vary with the installed face.
const EM_AT_1080: f64 = 10.32;
const BASELINE_LIFT_EM: f64 = 0.146;

fn alpha(value: &Value) -> f64 {
    value.as_f64().unwrap_or(1.).clamp(0., 1.)
}

fn byte(v: f64) -> u8 {
    (v.clamp(0., 1.) * 255.).round() as u8
}

fn paint(layer: &Value, fallback: &Value, opacity: &Value, default: Color) -> Color {
    let solid = &layer["content"]["solid"];
    if let Some([r, g, b, ..]) = solid["color"].as_array().map(Vec::as_slice)
        && let (Some(r), Some(g), Some(b)) = (r.as_f64(), g.as_f64(), b.as_f64())
    {
        return Color {
            r: byte(r),
            g: byte(g),
            b: byte(b),
            a: byte(alpha(&layer["alpha"]) * alpha(&solid["alpha"])),
        };
    }
    let mut color = treatments::color(fallback).map_or(default, |rgb| {
        Color::rgb((rgb >> 16) as u8, (rgb >> 8) as u8, rgb as u8)
    });
    color.a = byte(alpha(opacity));
    color
}

pub(super) fn parse(material: &Value, frame: &Frame) -> (Title, f64) {
    let content = material["content"].as_str().unwrap_or("");
    let inner = serde_json::from_str::<Value>(content).unwrap_or(Value::Null);
    let style = &inner["styles"][0];
    let flag = |name: &str| style[name].as_bool().or_else(|| material[name].as_bool());
    let mut title = Title {
        content: inner["text"]
            .as_str()
            .or_else(|| material["text"].as_str())
            .unwrap_or(content)
            .to_owned(),
        italic: flag("italic").unwrap_or(false),
        underline: flag("underline").unwrap_or(false),
        shadow: material["has_shadow"].as_bool().unwrap_or(false),
        opacity: alpha(&material["global_alpha"]),
        ..Title::default()
    };
    if let Some(family) = material["font_name"].as_str().filter(|s| !s.is_empty()) {
        title.font_family = family.to_owned();
    }
    // A selected bold face need not set the separate synthetic bold flag.
    let face = material["font_title"].as_str().unwrap_or("");
    if let Some(bold) = flag("bold") {
        title.font_weight = if bold { 700. } else { 400. };
    } else if !face.is_empty() && face.eq_ignore_ascii_case(&title.font_family) {
        title.font_weight = 400.;
    } else if let Some(suffix) = face.strip_prefix(&title.font_family) {
        for word in suffix.split_ascii_whitespace() {
            if word.eq_ignore_ascii_case("bold") {
                title.font_weight = 700.;
            } else if word.eq_ignore_ascii_case("regular") {
                title.font_weight = 400.;
            } else if word.eq_ignore_ascii_case("italic") && flag("italic").is_none() {
                title.italic = true;
            }
        }
    }
    let height = f64::from(frame.height.get());
    let mut lift = 0.;
    if let Some(size) = style["size"].as_f64().filter(|v| *v > 0.) {
        let short = f64::from(frame.width.get().min(frame.height.get()));
        title.font_size = (size * (EM_AT_1080 / 1080.) * (short / height)).clamp(0.005, 1.);
        lift = title.font_size * BASELINE_LIFT_EM;
    } else if let Some(size) = material["text_size"].as_f64().filter(|v| *v > 0.) {
        title.font_size = size / height;
    }
    title.color = paint(
        &style["fill"],
        &material["text_color"],
        &material["text_alpha"],
        title.color,
    );
    // An explicit empty stroke list turns off a stale material border.
    let stroke = &style["strokes"][0];
    let width = if style["strokes"].is_array() {
        stroke["width"].as_f64()
    } else {
        material["border_width"].as_f64()
    };
    title.stroke_width = width.unwrap_or_default().clamp(0., 1.) * title.font_size;
    title.stroke_color = paint(
        stroke,
        &material["border_color"],
        &material["border_alpha"],
        title.stroke_color,
    );
    (title, lift)
}

// The lift is local to the letters. Apply the accumulated transforms
// before shifting the position keys, including those of a parent compound.
pub(super) fn align_baseline(p: &mut Picture, lift: f64, frame: &Frame) {
    let scale = product(&p.scale, &p.stretch_y);
    let shift = if p.flip_v { lift } else { -lift };
    let dy = combine(&scale, &p.rotation, |s, r| shift * s * r.to_radians().cos());
    p.offset_y = sum(&p.offset_y, &dy);
    if p.rotation.value != 0. || !p.rotation.keys.is_empty() {
        let aspect = f64::from(frame.width.get()) / f64::from(frame.height.get());
        let dx = combine(&scale, &p.rotation, |s, r| {
            -shift * s * r.to_radians().sin() / aspect
        });
        p.offset_x = sum(&p.offset_x, &dx);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use corecut_doc::model::Key;
    use serde_json::json;

    fn close(actual: f64, expected: f64) {
        assert!((actual - expected).abs() < 1e-8, "{actual} vs {expected}");
    }

    #[test]
    fn rich_caption_size_outline_and_position_survive_reopen() {
        let content = json!({"text":"NORTH", "styles":[{
            "size":6.38,
            "fill":{"content":{"solid":{"color":[0.25,0.5,0.75]}}},
            "strokes":[{"width":0.045, "content":{"solid":{"color":[1,1,1]}}}]
        }]})
        .to_string();
        let edit = json!({
            "canvas_config":{"width":1920,"height":1080},
            "materials":{"texts":[{
                "id":"t","type":"subtitle","content":content,
                "font_name":"Example","font_title":"Example Bold",
                "text_size":38,"font_size":9.2,"has_shadow":false,
                "border_color":"#000000","border_width":0.06
            }]},
            "tracks":[{"type":"text","segments":[{
                "material_id":"t","target_timerange":{"start":0,"duration":1000000},
                "clip":{"transform":{"x":0.65,"y":-0.12}}
            }]}]
        });
        let imported = import_draft(&Draft {
            name: "Example".into(),
            folder: ".".into(),
            timelines: vec![DraftTimeline {
                name: String::new(),
                edit,
            }],
        })
        .unwrap();
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("caption.corecut");
        corecut_doc::save::save_document(&file, &imported.document).unwrap();
        let doc = corecut_doc::save::open(&file).unwrap().document;
        let item = doc.items.iter().next().unwrap().1;
        let Content::Title(title) = &item.content else {
            panic!("missing title")
        };
        assert_eq!(title.content, "NORTH");
        assert_eq!(title.font_family, "Example");
        assert_eq!(title.font_weight, 700.);
        assert!(!title.shadow);
        assert_eq!(title.color, Color::rgb(64, 128, 191));
        assert_eq!(title.stroke_color, Color::WHITE);
        close(title.font_size * 1080., 65.8416);
        close(title.stroke_width * 1080., 2.962872);
        close(item.picture.offset_x.value, 0.325);
        close(item.picture.offset_y.value * 1080., 64.8 - 65.8416 * 0.146);
        let caption = doc.lanes.get(item.lane).unwrap().captions.as_ref().unwrap();
        close(caption.offset_y, item.picture.offset_y.value);
        close(caption.title.font_size, title.font_size);
    }

    #[test]
    fn rich_title_follows_canvas_and_respects_disabled_border() {
        let material = json!({
            "font_name":"Example","font_title":"Example",
            "border_width":0.08,"global_alpha":0.45,
            "content":json!({"text":"↑", "styles":[{
                "size":12,"strokes":[],
                "fill":{"alpha":0.5,"content":{"solid":{"alpha":0.5,"color":[1,0,0]}}}
            }]}).to_string()
        });
        for (width, height, em) in [
            (1920, 1080, 123.84),
            (1280, 720, 82.56),
            (1080, 1920, 123.84),
        ] {
            let frame = timeline_frame(
                &json!({"canvas_config":{"width":width,"height":height}}),
                &Frame::hd(),
            )
            .unwrap();
            let (title, lift) = parse(&material, &frame);
            close(title.font_size * f64::from(height), em);
            close(lift, 0.146 * title.font_size);
            assert_eq!(title.font_weight, 400.);
            assert_eq!(title.color.a, 64);
            assert_eq!(title.opacity, 0.45);
            assert_eq!(title.stroke_width, 0.);
        }
    }

    #[test]
    fn legacy_pixel_size_and_position_are_unchanged() {
        let (title, lift) = parse(
            &json!({
                "text":"Example","text_size":43.2,"text_color":"#0055FF",
                "border_color":"#102030","border_width":0.05,
                "bold":false,"underline":true,"has_shadow":true
            }),
            &Frame::hd(),
        );
        assert_eq!(title.content, "Example");
        close(title.font_size * f64::from(Frame::hd().height.get()), 43.2);
        close(title.stroke_width, 0.05 * title.font_size);
        assert_eq!(title.color, Color::rgb(0, 85, 255));
        assert_eq!(title.stroke_color, Color::rgb(16, 32, 48));
        assert_eq!(title.font_weight, 400.);
        assert!(title.underline && title.shadow);
        assert_eq!(lift, 0.);
    }

    #[test]
    fn anchor_tracks_scale_rotation_and_the_existing_motion() {
        let frame = Frame::hd();
        let mut p = Picture::default();
        p.offset_y.keys = vec![
            Key::linear(Tick::ZERO, 0.2),
            Key::linear(Tick::new(20), 0.4),
        ];
        p.scale.keys = vec![Key::linear(Tick::ZERO, 1.), Key::linear(Tick::new(10), 2.)];
        align_baseline(&mut p, 0.01, &frame);
        assert_eq!(p.offset_y.keys.len(), 3);
        close(p.offset_y.keys[0].value, 0.19);
        close(p.offset_y.keys[1].value, 0.28);
        close(p.offset_y.keys[2].value, 0.38);
        assert!(p.offset_x.keys.is_empty());
        let mut turned = Picture::default();
        turned.rotation.value = 90.;
        turned.stretch_y.value = 2.;
        turned.flip_v = true;
        align_baseline(&mut turned, 0.01, &frame);
        close(turned.offset_y.value, 0.);
        close(
            turned.offset_x.value,
            -0.02 * f64::from(frame.height.get()) / f64::from(frame.width.get()),
        );
    }
}
