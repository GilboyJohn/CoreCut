// SPDX-License-Identifier: AGPL-3.0-or-later

//! Keep imported text editable. Only the family and style names are used
//! to select a local face. Never load a font from a path in a draft.

use super::animation::{combine, product, sum};
use super::*;
use corecut_doc::model::{Finish, Picture, TextAlign, TextOutline, TextRun, TextShadow};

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

fn solid_paint(layer: &Value) -> Option<Color> {
    let solid = &layer["content"]["solid"];
    let [r, g, b, ..] = solid["color"].as_array()?.as_slice() else {
        return None;
    };
    Some(Color {
        r: byte(r.as_f64()?),
        g: byte(g.as_f64()?),
        b: byte(b.as_f64()?),
        a: byte(alpha(&layer["alpha"]) * alpha(&solid["alpha"])),
    })
}

fn paint(layer: &Value, fallback: &Value, opacity: &Value, default: Color) -> Color {
    if let Some(color) = solid_paint(layer) {
        return color;
    }
    let mut color = treatments::color(fallback).map_or(default, |rgb| {
        Color::rgb((rgb >> 16) as u8, (rgb >> 8) as u8, rgb as u8)
    });
    color.a = byte(alpha(opacity));
    color
}

// The document requires disjoint Unicode scalar ranges. Some writers count
// UTF-16 code units instead. Only infer that unit from a matching final
// boundary, and never let a split surrogate or bad range drop the title.
fn spans<'a>(
    styles: &'a [Value],
    text: &str,
    note: &mut impl FnMut(&str),
) -> Vec<(u32, u32, &'a Value)> {
    const MAX_SPANS: usize = 1024;
    const INVALID: &str = "invalid or overlapping text style ranges omitted";
    let len = text.chars().count() as u32;
    if let [one] = styles
        && one["range"].is_null()
    {
        return vec![(0, len, one)];
    }
    if styles.len() > MAX_SPANS {
        note("more than 1024 style ranges in a title");
    }
    let mut spans = Vec::new();
    for style in styles.iter().take(MAX_SPANS) {
        let index = |i: usize| {
            style["range"][i]
                .as_u64()
                .and_then(|v| u32::try_from(v).ok())
        };
        if let (Some(start), Some(end)) = (index(0), index(1))
            && start < end
        {
            spans.push((start, end, style));
        } else {
            note(INVALID);
        }
    }
    spans.sort_by_key(|&(start, _, _)| start);
    let utf16 = spans.iter().any(|s| s.1 > len) && {
        let units = text.encode_utf16().count();
        spans.iter().any(|s| s.1 as usize == units)
    };
    let (mut chars, mut units, mut scalars) = (text.chars(), 0, 0);
    let mut boundary = |index| {
        if !utf16 {
            return (index <= len).then_some(index);
        }
        while units < index {
            units += chars.next()?.len_utf16() as u32;
            scalars += 1;
        }
        (units == index).then_some(scalars)
    };
    let mut previous = 0;
    spans.retain_mut(|(start, end, _)| {
        if *start >= previous
            && let Some(a) = boundary(*start)
            && let Some(b) = boundary(*end)
        {
            previous = *end;
            (*start, *end) = (a, b);
            true
        } else {
            note(INVALID);
            false
        }
    });
    spans
}

fn apply_runs(
    title: &mut Title,
    ranges: &[(u32, u32, &Value)],
    base: &Value,
    unit: f64,
    note: &mut impl FnMut(&str),
) {
    for &(start, end, style) in ranges {
        if !style["fill"].is_null() && solid_paint(&style["fill"]).is_none()
            || !style["effect"].is_null()
            || style["effects"].as_array().is_some_and(|v| !v.is_empty())
        {
            note("non-solid text fills or packaged lettering effects need review");
        }
        if start == 0 {
            continue;
        }
        if !style["font"].is_null() && style["font"] != base["font"] {
            note("multiple font faces in one title use one local family");
        }
        if !style["shadows"].is_null() && style["shadows"] != base["shadows"] {
            note("different shadows within a title use one shared style");
        }
        let stroke = &style["strokes"][0];
        let stroke_color = if let Some(strokes) = style["strokes"].as_array() {
            if strokes.len() > 1 && style["strokes"] != base["strokes"]
                || stroke["width"]
                    .as_f64()
                    .is_some_and(|w| (w * title.font_size - title.stroke_width).abs() > 1e-8)
            {
                note("different outline widths within a title use one shared width");
            }
            if strokes.is_empty() {
                Some(Color {
                    a: 0,
                    ..title.stroke_color
                })
            } else {
                solid_paint(stroke)
            }
        } else {
            None
        };
        let plain = TextRun {
            start,
            end,
            ..TextRun::default()
        };
        let run = TextRun {
            color: solid_paint(&style["fill"]).filter(|&c| c != title.color),
            stroke_color: stroke_color
                .filter(|&c| c != title.stroke_color && title.stroke_width > 0.),
            font_scale: style["size"]
                .as_f64()
                .filter(|v| *v > 0.)
                .map(|v| (v * unit / title.font_size).clamp(0.1, 10.))
                .filter(|v| (v - 1.).abs() > 1e-8),
            font_weight: style["bold"]
                .as_bool()
                .map(|b| if b { 700. } else { 400. })
                .filter(|&v| v != title.font_weight),
            italic: style["italic"].as_bool().filter(|&v| v != title.italic),
            underline: style["underline"]
                .as_bool()
                .filter(|&v| v != title.underline),
            strikethrough: style["strikethrough"]
                .as_bool()
                .filter(|&v| v != title.strikethrough),
            ..plain
        };
        if run != plain {
            title.runs.push(run);
        }
    }
}

fn decorations(
    title: &mut Title,
    style: &Value,
    material: &Value,
    height: f64,
    note: &mut impl FnMut(&str),
) {
    // Each extra outline or blur requires another raster pass. Bound work
    // per title, including on drafts containing arbitrary nested JSON.
    const MAX_LAYERS: usize = 8;
    let mut finish = Finish::default();
    if let Some(strokes) = style["strokes"].as_array() {
        if strokes.len() > MAX_LAYERS {
            note("more than eight text outlines");
        }
        for layer in strokes.iter().take(MAX_LAYERS).skip(1) {
            if let Some(color) = solid_paint(layer)
                && let Some(width) = layer["width"].as_f64().filter(|w| *w > 0.)
            {
                finish.outlines.push(TextOutline {
                    color,
                    width: width.min(1.),
                });
            } else {
                note("unreadable extra text outlines");
            }
        }
    }
    // Prefer explicit rich layers, even an empty list, over stale legacy
    // flags. Distances on the legacy material are in pixels. The title
    // renderer measures custom shadows in em, with positive angles down.
    if let Some(shadows) = style["shadows"].as_array() {
        title.shadow = false;
        if shadows.len() > MAX_LAYERS {
            note("more than eight text shadows");
        }
        for layer in shadows.iter().take(MAX_LAYERS) {
            if let Some(color) = solid_paint(layer) {
                finish.shadows.push(TextShadow {
                    color,
                    angle: -layer["angle"].as_f64().unwrap_or(-45.),
                    distance: layer["distance"].as_f64().unwrap_or_default().clamp(0., 2.),
                    blur: layer["blur"].as_f64().unwrap_or_default().clamp(0., 1.),
                    spread: layer["spread"].as_f64().unwrap_or_default().clamp(0., 1.),
                });
            } else {
                note("unsupported rich text shadow paint");
            }
        }
    } else if title.shadow && treatments::color(&material["shadow_color"]).is_some() {
        title.shadow = false;
        let pixels = material["shadow_distance"].as_f64().unwrap_or(5.);
        finish.shadows.push(TextShadow {
            color: paint(
                &Value::Null,
                &material["shadow_color"],
                &material["shadow_alpha"],
                Color::BLACK,
            ),
            angle: -material["shadow_angle"].as_f64().unwrap_or(-45.),
            distance: (pixels / (title.font_size * height)).clamp(0., 2.),
            blur: material["shadow_smoothing"]
                .as_f64()
                .unwrap_or_default()
                .clamp(0., 1.),
            spread: 0.,
        });
    }
    if !finish.shadows.is_empty() {
        note("text shadow placement and softness approximated");
    }
    if finish != Finish::default() {
        title.finish = Some(Box::new(finish));
    }
    if material["background_style"].as_u64().is_some_and(|n| n > 0)
        && treatments::color(&material["background_color"]).is_some()
    {
        title.plate = Some(paint(
            &Value::Null,
            &material["background_color"],
            &material["background_alpha"],
            Color::BLACK,
        ));
        let em = |name: &str, default: f64| {
            material[name].as_f64().unwrap_or(default).clamp(0., 1.) * title.font_size
        };
        title.plate_padding_x = em("background_width", 0.14);
        title.plate_padding_y = em("background_height", 0.14);
        title.plate_radius = em("background_round_radius", 0.);
        note("text backgrounds converted to centered plates");
    }
    if material["enable_path_typesetting"] == true
        || material["single_char_bg_enable"] == true
        || material["text_preset_resource_id"]
            .as_str()
            .is_some_and(|s| !s.is_empty())
    {
        note("text paths, individual letter backgrounds or packaged presets need review");
    }
}

pub(super) fn parse(material: &Value, frame: &Frame, note: &mut impl FnMut(&str)) -> (Title, f64) {
    let content = material["content"].as_str().unwrap_or("");
    let inner = serde_json::from_str::<Value>(content).unwrap_or(Value::Null);
    let words = inner["text"]
        .as_str()
        .or_else(|| material["text"].as_str())
        .unwrap_or(content);
    let styles = inner["styles"].as_array().map_or(&[][..], Vec::as_slice);
    let ranges = spans(styles, words, note);
    let style = match ranges.first() {
        Some(&(0, _, style)) => style,
        // Keep the first look of an older draft without usable offsets.
        None => styles.first().unwrap_or(&Value::Null),
        _ => &Value::Null,
    };
    let flag = |name: &str| style[name].as_bool().or_else(|| material[name].as_bool());
    let mut title = Title {
        content: words.to_owned(),
        italic: flag("italic")
            .unwrap_or_else(|| material["italic_degree"].as_f64().is_some_and(|v| v != 0.)),
        underline: flag("underline").unwrap_or(false),
        strikethrough: flag("strikethrough").unwrap_or(false),
        align: match material["alignment"].as_i64() {
            Some(0) => TextAlign::Left,
            Some(2) => TextAlign::Right,
            _ => TextAlign::Center,
        },
        shadow: material["has_shadow"].as_bool().unwrap_or(false),
        opacity: alpha(&material["global_alpha"]),
        ..Title::default()
    };
    if let Some(family) = material["font_name"].as_str().filter(|s| !s.is_empty()) {
        title.font_family = family.to_owned();
    }
    // A selected bold face need not set the separate synthetic bold flag.
    let face = material["font_title"].as_str().unwrap_or("");
    if let Some(bold) = flag("bold").or_else(|| {
        material["bold_width"]
            .as_f64()
            .filter(|v| *v > 0.)
            .map(|_| true)
    }) {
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
    let short = f64::from(frame.width.get().min(frame.height.get()));
    let unit = (EM_AT_1080 / 1080.) * (short / height);
    let mut lift = 0.;
    if let Some(size) = style["size"]
        .as_f64()
        .or_else(|| material["font_size"].as_f64())
        .filter(|v| *v > 0.)
    {
        title.font_size = (size * unit).clamp(0.005, 1.);
        lift = title.font_size * BASELINE_LIFT_EM;
    } else if let Some(size) = material["text_size"].as_f64().filter(|v| *v > 0.) {
        title.font_size = (size / height).clamp(0.0001, 1.);
    }
    if let Some(spacing) = material["letter_spacing"].as_f64().filter(|s| *s != 0.) {
        title.tracking = spacing.clamp(-1., 2.) * title.font_size;
        note("letter spacing converted to relative tracking");
    }
    if material["force_apply_line_max_width"] == true
        && let Some(width) = material["line_max_width"].as_f64().filter(|w| *w > 0.)
    {
        title.max_width = width.min(1.);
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
    decorations(&mut title, style, material, height, note);
    apply_runs(&mut title, &ranges, style, unit, note);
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
            "range":[0,3],
            "size":6.38,
            "fill":{"content":{"solid":{"color":[0.25,0.5,0.75]}}},
            "strokes":[{"width":0.045, "content":{"solid":{"color":[1,1,1]}}}]
        },{
            "range":[3,5],"size":9.57,"bold":false,"underline":true,
            "fill":{"content":{"solid":{"color":[1,0,0]}}},
            "strokes":[{"width":0.045, "content":{"solid":{"color":[0,0,0]}}}]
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
        let [run] = title.runs.as_slice() else {
            panic!("missing mixed lettering")
        };
        assert_eq!((run.start, run.end), (3, 5));
        assert_eq!(run.color, Some(Color::rgb(255, 0, 0)));
        assert_eq!(run.stroke_color, Some(Color::BLACK));
        assert_eq!(run.font_weight, Some(400.));
        assert_eq!(run.underline, Some(true));
        close(run.font_scale.unwrap(), 1.5);
        close(title.font_size * 1080., 65.8416);
        close(title.stroke_width * 1080., 2.962872);
        close(item.picture.offset_x.value, 0.325);
        close(item.picture.offset_y.value * 1080., 64.8 - 65.8416 * 0.146);
        let caption = doc.lanes.get(item.lane).unwrap().captions.as_ref().unwrap();
        assert!(caption.title.runs.is_empty());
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
            let (title, lift) = parse(&material, &frame, &mut |_| {});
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
            &mut |_| {},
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
    fn mixed_letters_keep_emphasis_with_scalar_and_utf16_ranges() {
        for (end, last) in [(2, 4), (3, 5)] {
            let material = json!({"content":json!({"text":"A🌟BC","styles":[
                {"range":[end,last],"italic":true,"strikethrough":true},
                {"range":[0,1],"size":9,"bold":false},
                {"range":[1,end],"size":18,"bold":true,
                    "fill":{"alpha":0.5,"content":{"solid":{"color":[1,0,0]}}}}
            ]}).to_string()});
            let (title, _) = parse(&material, &Frame::hd(), &mut |n| panic!("{n}"));
            assert_eq!(title.content, "A🌟BC");
            assert_eq!(title.font_weight, 400.);
            let [star, tail] = title.runs.as_slice() else {
                panic!("missing styled spans")
            };
            assert_eq!((star.start, star.end), (1, 2));
            close(star.font_scale.unwrap(), 2.);
            assert_eq!(star.font_weight, Some(700.));
            assert_eq!(
                star.color,
                Some(Color {
                    r: 255,
                    g: 0,
                    b: 0,
                    a: 128
                })
            );
            assert_eq!((tail.start, tail.end), (2, 4));
            assert_eq!(tail.italic, Some(true));
            assert_eq!(tail.strikethrough, Some(true));
        }
    }

    #[test]
    fn bad_ranges_and_unavailable_art_leave_words_and_valid_styles_intact() {
        let material = json!({"content":json!({"text":"A🌟BC","styles":[
            {"range":[0,1],"font":{"path":"unreadable.ttf"},"size":10},
            {"range":[1,2],"bold":true},
            {"range":[3,5],"underline":true,"font":{"path":"different.ttf"},
                "fill":{"content":{"render_type":"texture"}}},
            {"range":[4,5],"italic":true},
            {"range":[-1,0],"bold":true},
            {"range":[5,9000],"bold":true}
        ]}).to_string()});
        let mut notes = Vec::new();
        let (title, _) = parse(&material, &Frame::hd(), &mut |n| notes.push(n.to_owned()));
        assert_eq!(title.content, "A🌟BC");
        assert_eq!(title.font_family, Title::default().font_family);
        let [run] = title.runs.as_slice() else {
            panic!("bad ranges leaked")
        };
        assert_eq!((run.start, run.end, run.underline), (2, 4, Some(true)));
        assert!(notes.iter().any(|n| n.contains("ranges")));
        assert!(notes.iter().any(|n| n.contains("font faces")));
        assert!(notes.iter().any(|n| n.contains("non-solid")));
        assert!(notes.iter().all(|n| !n.contains(".ttf")));
    }

    #[test]
    fn colored_outlines_shadow_and_background_are_separate_editable_layers() {
        let material = json!({
            "content":json!({"text":"Morning","styles":[{"size":10,
                "strokes":[{"width":0.04,"content":{"solid":{"color":[1,1,1]}}},
                           {"width":0.06,"content":{"solid":{"color":[1,0,0]}}}]
            }]}).to_string(),
            "has_shadow":true,"shadow_color":"#447799","shadow_alpha":0.5,
            "shadow_distance":5.16,"shadow_angle":-45.,"shadow_smoothing":0.2,
            "background_style":1,"background_color":"#001122","background_alpha":0.25,
            "background_width":0.3,"background_height":0.1,"background_round_radius":0.05,
            "alignment":2,"force_apply_line_max_width":true,"line_max_width":0.8
        });
        let frame = timeline_frame(
            &json!({"canvas_config":{"width":1920,"height":1080}}),
            &Frame::hd(),
        )
        .unwrap();
        let (title, _) = parse(&material, &frame, &mut |_| {});
        assert_eq!(title.stroke_color, Color::WHITE);
        close(title.stroke_width, 0.04 * title.font_size);
        assert_eq!(title.align, TextAlign::Right);
        close(title.max_width, 0.8);
        assert!(!title.shadow);
        assert_eq!(
            title.plate,
            Some(Color {
                r: 0,
                g: 17,
                b: 34,
                a: 64
            })
        );
        close(title.plate_padding_x, 0.3 * title.font_size);
        close(title.plate_padding_y, 0.1 * title.font_size);
        close(title.plate_radius, 0.05 * title.font_size);
        let finish = title.finish.unwrap();
        assert_eq!(
            finish.outlines,
            [TextOutline {
                color: Color::rgb(255, 0, 0),
                width: 0.06
            }]
        );
        assert_eq!(finish.shadows.len(), 1);
        let shadow = finish.shadows[0];
        assert_eq!(
            shadow.color,
            Color {
                r: 68,
                g: 119,
                b: 153,
                a: 128
            }
        );
        close(shadow.angle, 45.);
        close(shadow.distance, 0.05);
        close(shadow.blur, 0.2);
    }

    #[test]
    fn rich_shadow_omits_stale_legacy_layer_and_bounds_expensive_passes() {
        let layer = json!({"distance":0.1,"angle":-30,"blur":0.2,"spread":0.03,
            "content":{"solid":{"color":[0,0,1]}}});
        for count in [0, 1, 200] {
            let material = json!({
                "content":json!({"text":"Evening","styles":[{"shadows":vec![layer.clone();count]}]}).to_string(),
                "has_shadow":true, "shadow_color":"#000000"
            });
            let mut notes = Vec::new();
            let (title, _) = parse(&material, &Frame::hd(), &mut |n| notes.push(n.to_owned()));
            assert!(!title.shadow);
            let shadows = title.finish.unwrap_or_default().shadows;
            assert_eq!(shadows.len(), count.min(8));
            assert!(shadows.iter().all(|s| s.color == Color::rgb(0, 0, 255)));
            assert_eq!(notes.iter().any(|n| n.contains("eight")), count > 8);
        }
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
