// SPDX-License-Identifier: AGPL-3.0-or-later

use super::*;
use corecut_doc::{Rate, TICKS_PER_SECOND as SECOND};
use serde_json::json;

fn imported(edits: Vec<Value>) -> Imported {
    let timelines = edits
        .into_iter()
        .enumerate()
        .map(|(i, edit)| DraftTimeline {
            name: format!("Edit {}", i + 1),
            edit,
        })
        .collect();
    import_draft(&Draft {
        name: "Synthetic edits".into(),
        folder: ".".into(),
        timelines,
    })
    .unwrap()
}

fn segment(id: &str, start: i64, duration: i64) -> Value {
    json!({"material_id":id,"target_timerange":{"start":start,"duration":duration}})
}

fn color_draft(edit: Value) -> Draft {
    Draft {
        name: "Color checks".into(),
        folder: ".".into(),
        timelines: vec![DraftTimeline {
            name: "Rushes".into(),
            edit,
        }],
    }
}

fn grade_segment(start: i64) -> Value {
    let mut cut = segment("video", start, 1_000_000);
    cut["hdr_settings"] = json!({"mode":4, "nits":1000, "intensity":1.0});
    cut
}

fn shared_footage(path: &str) -> Value {
    let mut picture = segment("picture", 0, 1_000_000);
    picture["volume"] = json!(0.);
    let mut sound = segment("original", 0, 1_000_000);
    sound["volume"] = json!(0.5);
    let child = json!({"materials":{
        "videos":[{"id":"picture","type":"video","path":path,
            "width":2460,"height":1080,"duration":3_000_000}],
        "audios":[{"id":"original","type":"video_original_sound","path":path,
            "name":"Original sound","duration":1_000_000}]
    },"tracks":[{"type":"video","segments":[picture]},
                 {"type":"video","segments":[picture]},
                 {"type":"audio","segments":[sound]}]});
    json!({"canvas_config":{"width":1080,"height":1920},"fps":60,
        "materials":{"drafts":[{"id":"group","draft":child}]},
        "tracks":[{"type":"video","segments":[segment("group",0,1_000_000)]}]})
}

#[test]
fn shared_footage_keeps_both_picture_tracks_and_original_sound_after_reopen() {
    use corecut_export::ClipKind;
    let dir = tempfile::tempdir().unwrap();
    let draft = dir.path().join("Portrait");
    std::fs::create_dir(&draft).unwrap();
    let source = draft.join("draft_content.json");
    let edit = shared_footage("scene.mp4").to_string();
    std::fs::write(&source, &edit).unwrap();
    let run = || {
        import(&draft, dir.path().to_str().unwrap())
            .unwrap()
            .project
    };
    let first = run();
    let original = crate::session::document_path(Path::new(&first.path));
    let before = std::fs::read(&original).unwrap();
    let second = run();
    assert_ne!(first.path, second.path);
    assert_eq!(std::fs::read(&original).unwrap(), before);
    assert_eq!(std::fs::read_to_string(source).unwrap(), edit);
    let path = crate::session::document_path(Path::new(&second.path));
    let doc = corecut_doc::save::open(&path).unwrap().document;
    let sequence = doc.view.tabs[0];
    let frame = &doc.sequences.get(sequence).unwrap().frame;
    assert_eq!(
        (frame.width.get(), frame.height.get(), frame.rate.num()),
        (1080, 1920, 60)
    );
    assert_eq!(doc.media.len(), 1);
    let (id, file) = doc.media.iter().next().unwrap();
    assert_eq!(file.kind, MediaKind::Video);
    assert_eq!(file.name, "scene.mp4");
    assert_eq!(file.size, corecut_doc::model::Size::new(2460, 1080));
    assert_eq!(file.length, TickLen::new(3 * SECOND));
    assert!(file.has_sound);
    assert_eq!(doc.items.index().using_media(id).count(), 3);
    let clips = corecut_export::flatten::clips(&doc, sequence, None);
    assert_eq!(clips.len(), 3);
    assert!(clips[0].kind == ClipKind::Audio && !clips[0].muted);
    assert_eq!(clips[0].volume, 0.5);
    for clip in &clips[1..] {
        assert!(clip.kind == ClipKind::Video && !clip.hidden);
        assert_eq!(
            (clip.media_width, clip.media_height),
            (Some(2460), Some(1080))
        );
        assert_eq!(clip.volume, 0.);
    }
}

#[test]
fn shared_footage_in_either_tab_order_keeps_silent_pictures_silent() {
    use corecut_export::ClipKind;
    let picture = json!({"materials":{"videos":[{"id":"v","type":"video",
        "path":"shared.mp4","width":640,"height":480,"has_audio":false,"duration":1_000_000}]},
        "tracks":[{"type":"video","segments":[segment("v",0,1_000_000)]}]});
    let mut dialogue = segment("a", 0, 1_000_000);
    dialogue["source_timerange"] = json!({"start":1_000_000,"duration":1_000_000});
    let sound = json!({"materials":{"audios":[{"id":"a","type":"video_original_sound",
        "path":"shared.mp4","name":"Dialogue"}]},
        "tracks":[{"type":"audio","segments":[dialogue]}]});
    for pair in [[&picture, &sound], [&sound, &picture]] {
        let doc = imported(pair.into_iter().cycle().take(4).cloned().collect()).document;
        assert_eq!(doc.media.len(), 1);
        assert_eq!(
            doc.media.iter().next().unwrap().1.length,
            TickLen::new(2 * SECOND)
        );
        assert_eq!(doc.items.len(), 4);
        for (tab, &sequence) in doc.view.tabs.iter().enumerate() {
            let clips = corecut_export::flatten::clips(&doc, sequence, None);
            assert_eq!(clips.len(), 1);
            let clip = &clips[0];
            if pair[tab % 2] == &picture {
                assert!(clip.kind == ClipKind::Video && clip.muted);
            } else {
                assert!(clip.kind == ClipKind::Audio && !clip.muted);
                assert_eq!(clip.has_audio, Some(true));
                assert_eq!(clip.source_start, 1.);
            }
        }
    }
}

#[test]
fn shared_footage_decodes_picture_and_mixes_original_sound_once() {
    use corecut_export::{PreviewFrameRequest, audio_pieces, flatten, preview_frame};
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("scene.mkv");
    std::fs::write(
        &path,
        include_bytes!("../../../corecut-media/fixtures/keyframes-3s-apart.mkv"),
    )
    .unwrap();
    let doc = imported(vec![shared_footage(path.to_str().unwrap())]).document;
    let clips = flatten::clips(&doc, doc.view.tabs[0], None);
    let audible: Vec<_> = clips
        .iter()
        .filter(|clip| !clip.muted && clip.volume > 0. && clip.has_audio == Some(true))
        .flat_map(audio_pieces)
        .collect();
    assert_eq!(audible.len(), 1);
    let mut heard = false;
    corecut_media::audio::mix_pcm(&audible, &[], 0., 1., |bytes| {
        heard |= bytes.iter().any(|&b| b != 0);
        Ok(())
    })
    .unwrap();
    assert!(heard);
    let pool = corecut_media::ReaderPool::new(16 * 1024 * 1024, 2);
    let frame = preview_frame(
        &pool,
        &PreviewFrameRequest {
            time: 0.5,
            width: 72,
            height: 128,
            rate_num: 60,
            rate_den: 1,
            canvas: [0, 0, 0, 255],
            color_space: Default::default(),
            clips,
        },
    )
    .unwrap();
    assert!(
        frame
            .chunks_exact(4)
            .any(|p| p[..3].iter().any(|&v| v > 64))
    );
}

#[test]
fn missing_sound_slots_are_separate_reusable_and_do_not_hide_skipped_clips() {
    let mut cut = segment("one", 0, 500_000);
    cut["volume"] = json!(0.25);
    cut["extra_material_refs"] = json!(["fade"]);
    let edit = json!({"materials":{
        "audios":[{"id":"one","type":"sound","name":"Wind"},
                  {"id":"two","type":"sound","name":"Wind"}],
        "audio_fades":[{"id":"fade","fade_in_duration":120_000}]
    },"tracks":[{"type":"audio","segments":[cut,segment("one",500_000,500_000),
      segment("two",1_000_000,500_000),segment("missing",1_500_000,500_000)]}]});
    let converted = imported(vec![edit]);
    let tmp = tempfile::tempdir().unwrap();
    let path = tmp.path().join("slots.corecut");
    corecut_doc::save::save_document(&path, &converted.document).unwrap();
    let doc = corecut_doc::save::open(&path).unwrap().document;
    assert_eq!(doc.items.len(), 3, "{:?}", converted.notes);
    assert_eq!(doc.media.len(), 2);
    assert!(
        doc.media
            .iter()
            .all(|(_, m)| m.placeholder && m.path.is_empty() && m.name == "Wind")
    );
    let first = doc
        .items
        .iter()
        .find(|(_, i)| i.start == Tick::ZERO)
        .unwrap()
        .1;
    assert_eq!(first.sound.volume.value, 0.25);
    assert_eq!(first.sound.fade_in.get(), SECOND * 12 / 100);
    assert!(converted.details.contains("3 silent sound placements"));
    assert!(converted.details.contains("skipped placements 1"));
    assert!(!converted.details.contains("Wind"));
}

#[test]
fn updated_lettering_fixture_stays_editable_after_reopen() {
    let example = Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(3)
        .unwrap()
        .join("examples/migration/Lettering");
    let output = tempfile::tempdir().unwrap();
    let result = import(&example, output.path().to_str().unwrap()).unwrap();
    let root = Path::new(&result.project.path);
    let doc = corecut_doc::save::open(&crate::session::document_path(root))
        .unwrap()
        .document;
    let (_, item) = doc.items.iter().next().unwrap();
    let Content::Title(title) = &item.content else {
        panic!("expected editable lettering")
    };
    assert_eq!(title.content, "Summer nights");
    assert_eq!(item.len.get(), 3 * SECOND);
    assert_eq!(title.runs.len(), 1);
    assert_eq!(title.runs[0].italic, Some(true));
    assert!(title.runs[0].font_scale.is_some_and(|s| s > 1.));
    assert!(title.finish.is_some());
    let report = std::fs::read_to_string(root.join("Import report.txt")).unwrap();
    assert!(report.contains("Titles and captions 1 | audio clips 0"));
    assert!(!report.contains(&title.content));
}

#[test]
fn localized_title_moves_loops_and_reveal_steps_survive_reopen() {
    let caption = |id: &str, start| {
        let mut cut = segment("txt", start, 2_000_000);
        cut["extra_material_refs"] = json!([{"material_id":id}]);
        cut
    };
    let text = "A\u{301} 👩‍💻 Go";
    let edit = json!({"materials":{
        "texts":[{"id":"txt","text":text}],
        "material_animations":[
            {"id":"translated","animations":[
                {"resource_id":"7314651687149376001","name":"Local","type":"in","duration":400_000},
                {"resource_id":6724919382104871427_i64,"type":"out","duration":200_000},
                {"type":"loop","name":"Breathe","duration":500_000}]},
            {"id":"chars","animations":[{"type":"in","name":"Typewriter","duration":800_000}]},
            {"id":"words","animations":[{"type":"in","name":"Word by word","duration":900_000}]},
            {"id":"off","enabled":false,"animations":[{"type":"in","name":"Bounce Left","duration":200_000}]}
        ]},"tracks":[{"type":"text","segments":[caption("translated",0),caption("chars",2_000_000),
            caption("words",4_000_000),caption("off",6_000_000)]}]});
    let result = imported(vec![edit]);
    let tmp = tempfile::tempdir().unwrap();
    let path = tmp.path().join("sample.corecut");
    corecut_doc::save::save_document(&path, &result.document).unwrap();
    let doc = corecut_doc::save::open(&path).unwrap().document;
    assert_eq!(doc.items.len(), 4, "{:?}", result.notes);
    for (_, item) in doc.items.iter() {
        let Content::Title(t) = &item.content else {
            panic!("expected text")
        };
        assert_eq!(t.content, text);
        match item.start.get() / SECOND {
            0 => {
                assert!(!item.picture.offset_x.keys.is_empty());
                assert_eq!(item.picture.motion.exit.as_ref().unwrap().name, "fade");
                assert_eq!(
                    item.picture.motion.repeat.as_ref().unwrap().lap.get(),
                    SECOND / 2
                );
                assert_eq!(item.masks.len(), 1);
            }
            2 => {
                assert_eq!(
                    t.words.iter().map(|w| (w.from, w.to)).collect::<Vec<_>>(),
                    [(0, 2), (3, 6), (7, 8), (8, 9)]
                );
                assert_eq!(t.words[1].start, 0.2);
                assert_eq!(t.word_looks.as_ref().unwrap().upcoming.opacity, Some(0.));
            }
            4 => {
                assert_eq!(t.words.len(), 3);
                assert_eq!(t.words[2].start, 0.6);
                assert_eq!(t.words[2].to, 9);
            }
            6 => {
                assert!(item.picture.scale.keys.is_empty());
                assert!(item.masks.is_empty());
            }
            _ => panic!("unexpected start"),
        }
    }
}

#[test]
fn parent_fade_does_not_restart_on_the_second_child() {
    let child = json!({"materials":{"texts":[{"id":"line","text":"Sample"}]},
        "tracks":[{"type":"text","segments":[segment("line",0,500_000),segment("line",500_000,1_500_000)]}]});
    let mut group = segment("group", 0, 2_000_000);
    group["extra_material_refs"] = json!(["nested", "fade"]);
    let imported = imported(vec![
        json!({"materials":{"drafts":[{"id":"nested","draft":child}],
        "material_animations":[{"id":"fade","animations":[{"type":"in","name":"Fade In","duration":1_000_000}]}]},
        "tracks":[{"segments":[group]}]}),
    ]);
    let mut items: Vec<_> = imported
        .document
        .items
        .iter()
        .map(|(_, item)| item)
        .collect();
    items.sort_by_key(|i| i.start);
    assert_eq!(items.len(), 2);
    assert!(items.iter().all(|i| i.picture.motion.enter.is_none()));
    let a = &items[0].picture.opacity.keys;
    let b = &items[1].picture.opacity.keys;
    assert_eq!(a.last().unwrap().value, 0.5);
    assert_eq!(b[0].value, 0.5);
    assert_eq!(b[1].at.get(), SECOND / 2);
    assert_eq!(b[1].value, 1.);
}

#[test]
fn sound_aliases_share_a_file_and_report_points_to_failed_attachments() {
    let mut missing = segment("bad", 1_250_000, 250_000);
    missing["extra_material_refs"] = json!(["private-ref"]);
    let mut sound = segment("one", 0, 500_000);
    sound["volume"] = json!(0.42);
    sound["extra_material_refs"] = json!(["off", "on", "on"]);
    let edit = json!({"materials":{
        "audios":[{"id":"one","name":"High chime","type":"sound","path":"local.wav"},
            {"id":"two","name":"Short chime","type":"sound","path":"local.wav"},
            {"id":"bad","type":"sound","path":"https://not-used.invalid/private"}],
        "audio_fades":[{"id":"off","enable":false,"fade_out_duration":250_000},
            {"id":"on","fade_in_duration":100_000}]
        },"tracks":[{"type":"audio","segments":[sound,segment("two",500_000,500_000),missing]}]});
    let result = imported(vec![edit]);
    assert_eq!(result.document.media.len(), 1);
    assert_eq!(result.document.items.len(), 2);
    for (_, item) in result.document.items.iter() {
        if item.start == Tick::ZERO {
            assert_eq!(item.name, "High chime");
            assert_eq!(item.sound.volume.value, 0.42);
            assert_eq!(item.sound.fade_out.get(), 0);
            assert_eq!(item.sound.fade_in.get(), SECOND / 10);
        } else {
            assert_eq!(item.name, "Short chime");
        }
    }
    assert!(
        result
            .details
            .contains("audio clips 2 (marked as sounds 2)")
    );
    assert!(
        result
            .details
            .contains("Timeline 1 | track 1 | 00:00:01.250 | Skipped | missing material reference")
    );
    for word in ["High chime", "local.wav", "private-ref", "https:"] {
        assert!(!result.details.contains(word));
    }
}

#[test]
fn source_grade_after_the_key_and_before_other_filters_survives_reopen() {
    let mut cut = grade_segment(0);
    cut["extra_material_refs"] = json!(["light", "mono", "yellow", "neutral", "key", "wheel"]);
    cut["enable_hsl"] = json!(true);
    cut["enable_color_wheels"] = json!(true);
    cut["enable_adjust"] = json!(true);
    let draft = color_draft(json!({"materials":{
        "videos":[{"id":"video","path":"clip.mp4","has_audio":false}],
        "effects":[{"id":"light","type":"brightness","value":0.25}],
        "filters":[{"id":"mono","name":"Mono"}],
        "chromas":[{"id":"key","color":"#b4cc59ff"}],
        "hsl":[{"id":"yellow","hsl_color_type":3,"saturation":75,"hue":-5,
                "lightness":12,"interacting":false,"custom_color":"#FFF2F224"},
               {"id":"neutral","hsl_color_type":1,"saturation":0}],
        "log_color_wheels":[{"id":"wheel","intensity":0.5,
            "highlight":{"red":-0.018,"green":0.01,"blue":-0.046,"luma":0,"saturation":0},
            "shadow":{"red":0},"midtone":{"green":0},"offset":{"blue":0}}]
    },"tracks":[{"type":"video","segments":[cut]}]}));
    let result = import_with_probe(&draft, |_| {
        Some(VideoInfo {
            audio: true,
            hlg: true,
        })
    })
    .unwrap();
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("example.corecut");
    corecut_doc::save::save_document(&file, &result.document).unwrap();
    let doc = corecut_doc::save::open(&file).unwrap().document;
    let media = doc.media.iter().next().unwrap().1;
    assert_eq!(media.color, ColorSpace::Hlg);
    assert!(!media.has_sound, "keep the explicit sound flag");
    assert_eq!(
        doc.sequences.get(doc.view.tabs[0]).unwrap().frame.color,
        ColorSpace::Sdr
    );
    let effects: Vec<_> = doc
        .items
        .iter()
        .next()
        .unwrap()
        .1
        .effects
        .iter()
        .filter_map(Entry::known)
        .collect();
    assert_eq!(
        effects
            .iter()
            .map(|fx| fx.package.as_str())
            .collect::<Vec<_>>(),
        [
            "corecut.chroma-key",
            "corecut.source-grade",
            "corecut.mono",
            "corecut.adjust"
        ]
    );
    assert_eq!(
        effects[0].params["color"].value,
        Some(f64::from(0xb4cc59ff_u32))
    );
    for (key, value) in [
        ("hlg", 1.),
        ("hue_center", 60.),
        ("hue_shift", -5.),
        ("saturation", 75.),
        ("lightness", 12.),
        ("red", -0.009),
        ("green", 0.005),
        ("blue", -0.023),
    ] {
        assert!(
            (effects[1].params[key].value.unwrap() - value).abs() < 1e-10,
            "{key}"
        );
    }
    assert_eq!(effects[3].params["brightness"].value, Some(25.));
}

#[test]
fn hdr_is_per_cut_and_the_probe_is_shared_with_audio_discovery() {
    let mut partial = grade_segment(2_000_000);
    partial["hdr_settings"]["intensity"] = json!(0.5);
    let mut invalid = grade_segment(3_000_000);
    invalid["hdr_settings"]["nits"] = json!(400);
    let mut off = grade_segment(4_000_000);
    off["hdr_settings"]["intensity"] = json!(0);
    let mut hidden = grade_segment(5_000_000);
    hidden["visible"] = json!(false);
    let mut mode = grade_segment(6_000_000);
    mode["hdr_settings"]["mode"] = json!(1);
    let mut draft = color_draft(json!({
        "materials":{"videos":[{"id":"video","path":"plain.mov"}]},
        "tracks":[{"type":"video","segments":[segment("video", 0, 1_000_000),
            grade_segment(1_000_000),partial,invalid,off,hidden,mode]}]
    }));
    for hlg in [true, false] {
        let mut calls = 0;
        let result = import_with_probe(&draft, |_| {
            calls += 1;
            Some(VideoInfo { audio: false, hlg })
        })
        .unwrap();
        assert_eq!(calls, 1);
        assert_eq!(result.document.items.len(), 7);
        assert!(!result.document.media.iter().next().unwrap().1.has_sound);
        for (_, item) in result.document.items.iter() {
            let needs_grade = hlg && (SECOND..3 * SECOND).contains(&item.start.get());
            assert_eq!(item.effects.len(), usize::from(needs_grade));
            if needs_grade {
                let intensity = item.effects[0].known().unwrap().params["hlg"].value;
                assert_eq!(
                    intensity,
                    Some(if item.start.get() == SECOND { 1. } else { 0.5 })
                );
            }
        }
    }
    let edit = &mut draft.timelines[0].edit;
    edit["materials"]["videos"][0]["has_audio"] = json!(true);
    let mut calls = 0;
    let result = import_with_probe(&draft, |_| {
        calls += 1;
        Some(VideoInfo {
            audio: false,
            hlg: true,
        })
    })
    .unwrap();
    assert_eq!(calls, 1, "first HDR cut after an ordinary cut");
    assert!(result.document.media.iter().next().unwrap().1.has_sound);
    assert_eq!(
        result
            .document
            .items
            .iter()
            .filter(|(_, i)| !i.effects.is_empty())
            .count(),
        2
    );
    let mut calls = 0;
    let missing = import_with_probe(&draft, |_| {
        calls += 1;
        None
    })
    .unwrap();
    assert_eq!(calls, 1);
    assert!(
        missing
            .document
            .items
            .iter()
            .all(|(_, i)| i.effects.is_empty())
    );
    for space in [ColorSpace::Hlg, ColorSpace::Pq] {
        assert!(!source_grade::hdr_requested(
            &grade_segment(0),
            &Frame {
                color: space,
                ..Frame::hd()
            }
        ));
    }
}

#[test]
fn hdr_import_uses_the_video_tag_not_the_file_name_or_draft_claim() {
    use corecut_core::time::FrameRate;
    use corecut_media::{EncodeOptions, Encoder, FrameSink, VideoCodec};

    let dir = tempfile::tempdir().unwrap();
    let check = |name: &str, expected_hlg: bool| {
        let mut draft = color_draft(json!({
            "materials":{"videos":[{"id":"video","path":name,"has_audio":false,"color_space":"hlg"}]},
            "tracks":[{"type":"video","segments":[grade_segment(0)]}]
        }));
        draft.folder = dir.path().to_string_lossy().into_owned();
        let result = import_draft(&draft).unwrap();
        let media = result.document.media.iter().next().unwrap().1;
        assert_eq!(media.color == ColorSpace::Hlg, expected_hlg);
        let item = result.document.items.iter().next().unwrap().1;
        assert_eq!(item.effects.len(), usize::from(expected_hlg));
    };
    std::fs::write(
        dir.path().join("HLG.mp4"),
        include_bytes!("../../../corecut-media/fixtures/vfr-still-screen.mp4"),
    )
    .unwrap();
    check("HLG.mp4", false);
    // Some distributions have no software ten-bit encoder. The synthetic
    // probe tests still exercise HLG and the shared cache on those builds.
    if VideoCodec::Hevc.ten_bit_only_on_hardware() {
        return;
    }
    let options = EncodeOptions {
        codec: VideoCodec::Hevc,
        preset: "ultrafast".into(),
        software_only: true,
        threads: 1,
        ..EncodeOptions::default()
    };
    for (name, pq) in [("one.mp4", false), ("two.mp4", true)] {
        let mut encoder = Encoder::create_mislabelled_hdr(
            dir.path().join(name),
            64,
            64,
            FrameRate::from_int(25),
            &options,
            pq,
        )
        .unwrap();
        for _ in 0..3 {
            encoder
                .write_frame(&corecut_core::Frame::black(64, 64))
                .unwrap();
        }
        encoder.finish().unwrap();
        check(name, !pq);
    }
}

#[test]
fn disabled_and_neutral_controls_are_inert_and_active_bands_are_independent() {
    let mut disabled = segment("video", 0, 1_000_000);
    disabled["extra_material_refs"] = json!(["red", "yellow", "shadow", "highlight", "light"]);
    disabled["enable_adjust"] = json!(false);
    disabled["enable_hsl"] = json!(false);
    disabled["enable_color_wheels"] = json!(false);
    let mut neutral = segment("video", 1_000_000, 1_000_000);
    neutral["extra_material_refs"] = json!(["empty", "zero", "ignored"]);
    let mut active = segment("video", 2_000_000, 1_000_000);
    active["extra_material_refs"] = json!(["red", "yellow", "red", "highlight", "green-screen"]);
    let mut unsupported = segment("video", 3_000_000, 1_000_000);
    unsupported["extra_material_refs"] = json!(["unknown", "invalid", "shadow", "bad-key"]);
    let draft = color_draft(json!({"materials":{
        "videos":[{"id":"video","path":"example.mp4","has_audio":true}],
        "effects":[{"id":"light","type":"brightness","value":0.25},
                   {"id":"ignored","type":"saturation","value":1,"enabled":false}],
        "chromas":[{"id":"green-screen","color":"#00ff00"},{"id":"bad-key","color":"b4cc59xx"}],
        "hsl":[{"id":"red","hsl_color_type":1,"hue":18},
               {"id":"yellow","hsl_color_type":3,"lightness":-7},
               {"id":"empty","hsl_color_type":1,"hue":0},
               {"id":"unknown","hsl_color_type":18,"hue":5},
               {"id":"invalid","hsl_color_type":1,"saturation":1000}],
        "log_color_wheels":[{"id":"zero","intensity":0,"highlight":{"blue":0.2}},
            {"id":"highlight","intensity":1,"highlight":{"red":0.1}},
            {"id":"shadow","shadow":{"red":0.1},"highlight":{"blue":-2}}]
    },"tracks":[{"type":"video","segments":[disabled,neutral,active,unsupported]}]}));
    let result = import_with_probe(&draft, |_| panic!("no HDR or sound check needed")).unwrap();
    assert_eq!(result.document.items.len(), 4);
    for (_, item) in result.document.items.iter() {
        if item.start.get() != 2 * SECOND {
            assert!(item.effects.is_empty());
            continue;
        }
        let fx: Vec<_> = item.effects.iter().filter_map(Entry::known).collect();
        assert_eq!(fx.len(), 3);
        assert_eq!(fx[0].params["color"].value, Some(f64::from(0x00ff00ff_u32)));
        assert_eq!(fx[1].params["hue_center"].value, Some(0.));
        assert_eq!(fx[1].params["red"].value, Some(0.1));
        assert_eq!(fx[2].params["hue_center"].value, Some(60.));
        assert!(!fx[2].params.contains_key("red"));
        assert!(fx.iter().all(|fx| !fx.params.contains_key("hlg")));
    }
    assert!(result.notes.iter().any(|n| n.contains("unsupported HSL")));
    assert!(result.notes.iter().any(|n| n.contains("only RGB")));
}

#[test]
fn a_custom_root_can_win_and_fall_back_without_writing_into_either_root() {
    let temp = tempfile::tempdir().unwrap();
    let user = temp.path().join("User Data");
    let default = user.join("Projects/com.lveditor.draft");
    let custom = temp.path().join("Videos/com.lveditor.draft");
    let edit = include_str!("../../../../../examples/migration/Harbor/draft_content.json");
    let folder = custom.join("Example");
    std::fs::create_dir_all(&folder).unwrap();
    std::fs::create_dir_all(user.join("Config")).unwrap();
    std::fs::create_dir_all(&default).unwrap();
    let config = user.join("Config/globalSetting");
    let configure = |path: &Path| {
        std::fs::write(
            &config,
            format!("[General]\ncurrentCustomDraftPath={}\n", path.display()),
        )
        .unwrap();
    };
    configure(temp.path());
    assert_eq!(onboarding::local_roots(&user), [default.clone()]);
    configure(&custom);
    assert_eq!(
        onboarding::local_roots(&user),
        [default.clone(), custom.clone()]
    );
    std::fs::write(folder.join("draft_content.json"), edit).unwrap();
    let roots = [default.as_path(), custom.as_path()];
    let target = temp.path().join("Projects");
    let result = import_newest(&roots, &target.to_string_lossy())
        .unwrap()
        .unwrap();
    assert_eq!(result.skipped_newer, 0);
    for root in roots {
        let forbidden = root.join("changed");
        assert!(
            import_newest(&roots, &forbidden.to_string_lossy())
                .unwrap()
                .is_err()
        );
        assert!(!forbidden.exists());
    }
    let bad = default.join("Unreadable");
    std::fs::create_dir(&bad).unwrap();
    std::fs::write(bad.join("draft_content.json"), "unreadable").unwrap();
    let file = std::fs::File::options()
        .write(true)
        .open(folder.join("draft_content.json"))
        .unwrap();
    file.set_modified(std::time::SystemTime::now() - std::time::Duration::from_secs(600))
        .unwrap();
    let retry = import_newest(&roots, &target.to_string_lossy())
        .unwrap()
        .unwrap();
    assert_eq!(retry.skipped_newer, 1);
    assert_ne!(retry.project.path, result.project.path);
    assert_eq!(
        std::fs::read_to_string(folder.join("draft_content.json")).unwrap(),
        edit
    );
}

#[test]
fn uniform_xy_automation_does_not_square_height_and_split_alpha_follows_trim() {
    let mut picture = segment("picture", 0, 2_000_000);
    picture["uniform_scale"] = json!({"on":true});
    picture["source_timerange"] = json!({"start":5_000_000,"duration":2_000_000});
    let curve = |property: &str| {
        json!({
            "property_type":property,
            "keyframe_list":[{"time_offset":5_000_000,"values":[0.5]},
                             {"time_offset":7_000_000,"values":[1.]}]
        })
    };
    picture["common_keyframes"] = json!([
        curve("KFTypeScaleX"),
        curve("KFTypeScaleY"),
        curve("KFTypeAlpha")
    ]);
    let edit = json!({"materials":{"videos":[{"id":"picture","path":"scene.mp4"}]},
                      "tracks":[{"type":"video","segments":[picture]}]});
    let doc = imported(vec![edit]).document;
    let p = &doc.items.iter().next().unwrap().1.picture;
    assert_eq!(p.scale.keys[0].value, 0.5);
    assert!(p.stretch_y.keys.is_empty());
    assert_eq!(p.stretch_y.value, 1.);
    assert_eq!(p.opacity.keys[0].at, Tick::ZERO);
    assert_eq!(p.opacity.keys[1].at, Tick::new(2 * SECOND));
}

#[test]
fn independent_frames_and_editable_bounces_survive_a_balloon_cut() {
    let mut first = segment("picture", 0, 2_000_000);
    first["extra_material_refs"] = json!(["transition"]);
    let mut second = segment("picture", 2_000_000, 2_000_000);
    second["extra_material_refs"] = json!(["motion"]);
    second["clip"] = json!({"transform":{"x":0.25}});
    let edit = json!({"materials":{
        "videos":[{"id":"picture","type":"photo","path":"local.jpg"}],
        "transitions":[{"id":"transition","name":"Balloon Party","duration":1_200_000}],
        "material_animations":[{"id":"motion","animations":[
            {"name":"Bounce Left","type":"in","duration":500_000},
            {"name":"Fade Out","type":"out","duration":350_000}
        ]}]},
        "tracks":[{"type":"video","segments":[first,second]}]});
    let mut portrait = edit.clone();
    portrait["canvas_config"] = json!({"width":720,"height":1280});
    portrait["fps"] = json!(24);
    let result = imported(vec![edit, portrait]);
    let doc = result.document;
    assert_eq!(doc.items.len(), 4, "{:?}", result.notes);
    let other = &doc.sequences.get(doc.view.tabs[1]).unwrap().frame;
    assert_eq!(
        (other.width.get(), other.height.get(), other.rate.num()),
        (720, 1280, 24)
    );
    assert_eq!(
        doc.sequences
            .get(doc.view.tabs[0])
            .unwrap()
            .frame
            .width
            .get(),
        1920
    );
    for (_, item) in doc.items.iter().filter(|(_, item)| item.start.get() > 0) {
        let transition = item.cut_in.as_ref().unwrap();
        assert_eq!(transition.effect.package, "corecut.party-rise");
        assert_eq!(transition.len.get(), SECOND * 6 / 5);
        let motion = &item.picture.offset_x.keys;
        assert_eq!(motion.len(), 6);
        assert!(motion[0].value > 1. && motion[2].value < 0.125);
        assert_eq!(motion[5].value, 0.125);
        assert_eq!(item.picture.motion.exit.as_ref().unwrap().name, "fade");
    }
}

#[test]
fn repeated_nested_edits_resolve_root_and_local_materials_without_merging_tabs() {
    let mut picture = segment("image", 0, 2_000_000);
    picture["clip"] = json!({"transform":{"x":0.25}});
    picture["common_keyframes"] = json!([{"property_type":"KFTypePositionY","keyframe_list":[
        {"time_offset":0,"values":[0.]},{"time_offset":2_000_000,"values":[1.]}
    ]}]);
    let leaf = json!({"materials":{"videos":[{"id":"image","path":"child.png","type":"photo"}]},
        "tracks":[{"type":"video","segments":[picture]},
                  {"type":"audio","segments":[segment("tone",0,2_000_000)]}]});
    let mut inner = segment("group", 0, 2_000_000);
    inner["extra_material_refs"] = json!(["inner"]);
    let mid = json!({"tracks":[{"type":"video","segments":[inner]}]});
    let place = |start| {
        let mut s = segment("container", start, 750_000);
        s["source_timerange"] = json!({"start":500_000,"duration":1_500_000});
        s["speed"] = json!(2.);
        s["clip"] = json!({"transform":{"x":0.25}});
        s["volume"] = json!(0.25);
        s["extra_material_refs"] = json!(["outer", "fade"]);
        s
    };
    let root = json!({"materials":{
        "videos":[{"id":"image","type":"photo","path":"must-not-shadow-child.png"}],
        "audios":[{"id":"tone","path":"tone.wav","duration":1_999_999}],
        "audio_fades":[{"id":"fade","fade_out_duration":250_000}],
        "drafts":[{"id":"inner","draft":leaf},{"id":"outer","draft":mid}]
    },"tracks":[{"type":"video","segments":[place(0),place(750_000)]}]});
    let result = imported(vec![root.clone(), root]);
    let doc = result.document;
    assert_eq!(doc.view.tabs.len(), 2);
    assert_eq!(doc.media.len(), 2);
    assert_eq!(doc.items.len(), 8, "{:?}", result.notes);
    assert!(doc.media.iter().any(|(_, m)| m.name == "child.png"));
    for sequence in &doc.view.tabs {
        let lanes: Vec<_> = doc.lanes.index().of(*sequence).map(|(l, _)| l).collect();
        assert_eq!(lanes.len(), 2);
        for (i, lane) in lanes.iter().enumerate() {
            let items: Vec<_> = doc.items.index().on_lane(*lane).collect();
            assert_eq!(items.len(), 2);
            assert_eq!(items[0].2, items[1].1);
            assert_eq!(items[1].2.get(), SECOND * 3 / 2);
            let item = doc.items.get(items[0].0).unwrap();
            let Content::Media(cut) = &item.content else {
                panic!("expected editable media")
            };
            if i == 0 {
                let TimeMap::Linear { src_in, speed } = &cut.time else {
                    panic!("expected linear audio")
                };
                assert_eq!(src_in.get(), SECOND / 2);
                assert_eq!((speed.num(), speed.den()), (2, 1));
                assert_eq!(item.sound.volume.value, 0.25);
                assert_eq!(item.sound.volume.keys.last().unwrap().value, 0.);
            } else {
                assert_eq!(item.picture.offset_x.value, 0.25);
                let keys = &item.picture.offset_y.keys;
                assert_eq!(keys.first().unwrap().value, -0.125);
                assert_eq!(keys.last().unwrap().value, -0.5);
            }
        }
    }
}

#[test]
fn compound_cycle_stops_at_current_branch_and_keeps_unrelated_placements() {
    let mut s = segment("nested", 0, 1_000_000);
    s["extra_material_refs"] = json!(["ref"]);
    let nested = json!({"tracks":[{"type":"video","segments":[s.clone()]}]});
    let root = json!({"materials":{"drafts":[{"id":"ref","draft":nested}],
        "texts":[{"id":"label","text":"Still editable"}]},
        "tracks":[{"type":"video","segments":[s,segment("label",1_000_000,1_000_000)]}]});
    let result = imported(vec![root]);
    assert_eq!(result.document.items.len(), 1);
    assert!(result.notes.iter().any(|s| s.contains("cyclic")));
}

#[test]
fn adjacent_rate_changes_retain_the_last_frame_and_exact_source_ratio() {
    let mut retimed = segment("tone", 33_333, 66_667);
    retimed["speed"] = json!(1.5);
    retimed["source_timerange"] = json!({"start":100_000,"duration":100_000});
    let root = json!({"fps":30,"materials":{"audios":[{"id":"tone","path":"sound.wav","duration":199_999}]},
        "tracks":[{"type":"audio","segments":[segment("tone",0,33_333),retimed,segment("tone",100_000,33_333)]}]});
    let result = imported(vec![root]);
    let doc = result.document;
    assert_eq!(doc.items.len(), 3, "{:?}", result.notes);
    let mut items: Vec<_> = doc.items.iter().map(|(_, i)| i).collect();
    items.sort_by_key(|i| i.start);
    assert_eq!(items[0].end(), Some(items[1].start));
    assert_eq!(items[1].end(), Some(items[2].start));
    assert_eq!(items[2].end(), Rate::FPS_30.frame_start(4));
    let Content::Media(cut) = &items[1].content else {
        panic!("expected editable audio")
    };
    let TimeMap::Linear { speed, .. } = &cut.time else {
        panic!("expected linear audio")
    };
    assert_eq!((speed.num(), speed.den()), (100_000, 66_667));
    assert_eq!(
        expand::ticks(10_250, Rate::FPS_30),
        Some(SECOND * 10250 / 1_000_000)
    );
}

#[test]
fn split_volume_keys_and_animated_mask_keep_editable_values() {
    let mut layer = segment("blur", 0, 1_000_000);
    layer["common_keyframes"] = json!([{"property_type":"KFTypeCommonMaskPositionY","material_id":"mask","keyframe_list":[
        {"time_offset":0,"values":[0.1]},{"time_offset":0,"values":[0.2]},
        {"time_offset":500_000,"values":[0.3]}]}]);
    let mut sound = segment("sound", 0, 1_000_000);
    sound["source_timerange"] = json!({"start":5_000_000,"duration":1_000_000});
    sound["common_keyframes"] = json!([{"property_type":"KFTypeVolume","keyframe_list":[
        {"time_offset":4_000_000,"values":[0.1]}]}]);
    let root = json!({"materials":{"audios":[{"id":"sound","path":"note.wav"}],
        "video_effects":[{"id":"blur","name":"Blur","enable_mask":true,
            "effect_mask":[{"constant_material_id":"mask","resource_type":"circle",
                "config":{"width":0.2,"height":0.4,"invert":true}}]}]},
        "tracks":[{"type":"effect","segments":[layer]},{"type":"audio","segments":[sound]}]});
    let result = imported(vec![root]);
    assert_eq!(result.document.items.len(), 2, "{:?}", result.notes);
    assert!(
        result
            .notes
            .iter()
            .any(|n| n.contains("outside the source trim"))
    );
    let Entry::Known(mask) = result
        .document
        .items
        .iter()
        .find_map(|(_, item)| item.masks.first())
        .unwrap()
    else {
        panic!("expected native mask")
    };
    assert!(mask.invert);
    assert_eq!(mask.y.keys.len(), 3);
    assert_eq!(mask.y.keys[0].at, Tick::new(-1));
    assert_eq!(mask.y.keys[2].value, -0.15);
}

#[test]
fn effect_mask_centres_use_half_frames_without_rescaling_clip_masks() {
    let mut still = segment("image", 0, 1_000_000);
    still["extra_material_refs"] = json!(["matte"]);
    let config = json!({"centerX":-0.3,"centerY":0.2,"width":0.2,"height":0.2,"feather":0.25});
    let source = json!({"materials":{
        "videos":[{"id":"image","type":"photo","path":"test.png"}],
        "common_mask":[{"id":"matte","resource_type":"rectangle","config":config}],
        "video_effects":[{"id":"fx","name":"Blur","enable_mask":true,"effect_mask":[
            {"id":"iris","resource_type":"circle","config":config}
        ]}]},
        "tracks":[{"type":"video","segments":[still]},
                  {"type":"effect","segments":[segment("fx",0,1_000_000)]}]});
    let doc = imported(vec![source]).document;
    assert_eq!(doc.items.len(), 2);
    for (_, item) in doc.items.iter() {
        let [Entry::Known(mask)] = &item.masks[..] else {
            panic!("expected one editable mask")
        };
        let (expected, feather) = match item.content {
            Content::Layer => ((-0.15, -0.1), 0.175),
            Content::Media(_) => ((-0.3, -0.2), 0.25),
            _ => panic!("unexpected layer"),
        };
        assert_eq!((mask.x.value, mask.y.value), expected);
        assert!((mask.feather.value - feather).abs() < 1e-9);
    }
}

#[test]
fn moving_adjustment_mask_after_save_only_blurs_covered_pixels() {
    // The CPU fallback does not apply treatment shaders. GPU jobs must run
    // this check with CORECUT_REQUIRE_GPU set, even on software adapters.
    if corecut_render::WgpuCompositor::new().is_none() {
        assert!(std::env::var_os("CORECUT_REQUIRE_GPU").is_none());
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("checker.png");
    let size = 128;
    let mut encoder = png::Encoder::new(std::fs::File::create(&path).unwrap(), size, size);
    encoder.set_color(png::ColorType::Rgb);
    let mut writer = encoder.write_header().unwrap();
    let pixels: Vec<u8> = (0..size * size)
        .flat_map(|n| {
            if (n / size + n % size) % 2 == 0 {
                [0; 3]
            } else {
                [255; 3]
            }
        })
        .collect();
    writer.write_image_data(&pixels).unwrap();
    writer.finish().unwrap();
    let mut effect = segment("blur", 0, 2_000_000);
    // +/- half way from the centre to each edge is x=32 and 96 at 128px.
    effect["common_keyframes"] = json!([{"property_type":"KFTypeCommonMaskPositionX",
        "material_id":"iris","keyframe_list":[
            {"time_offset":0,"values":[-0.5]},
            {"time_offset":1_000_000,"values":[0.5]}]}]);
    let source = json!({"canvas_config":{"width":size,"height":size},"materials":{
        "videos":[{"id":"image","type":"photo","width":size,"height":size,"path":path}],
        "video_effects":[{"id":"blur","name":"Blur","enable_mask":true,"effect_mask":[
            {"id":"iris","resource_type":"circle","config":{"width":0.25,"height":0.25}}
        ]}]},
        "tracks":[{"type":"video","segments":[segment("image",0,2_000_000)]},
                  {"type":"effect","segments":[effect]}]});
    let doc = imported(vec![source]).document;
    let saved = dir.path().join("animated.corecut");
    corecut_doc::save::save_document(&saved, &doc).unwrap();
    let doc = corecut_doc::save::open(&saved).unwrap().document;
    let pool = corecut_media::ReaderPool::new(16 * 1024 * 1024, 2);
    for (time, inside, outside) in [(0., 32, 96), (1., 96, 32)] {
        let frame = corecut_export::preview_frame(
            &pool,
            &corecut_export::PreviewFrameRequest {
                time,
                width: size,
                height: size,
                rate_num: 30,
                rate_den: 1,
                canvas: [0, 0, 0, 255],
                color_space: Default::default(),
                clips: corecut_export::flatten::clips(&doc, doc.view.tabs[0], None),
            },
        )
        .unwrap();
        let contrast = |x: usize| {
            let i = (64 * 128 + x) * 4;
            frame[i].abs_diff(frame[i + 4])
        };
        assert!(contrast(inside) < 30, "blur missing at {time}");
        assert!(
            contrast(outside) > 180,
            "unmasked picture changed at {time}"
        );
    }
}

#[test]
fn mask_curves_follow_their_own_material_and_portrait_canvas() {
    let mut layer = segment("fx", 0, 1_000_000);
    let key = |id: &str, kind: &str, value: f64| {
        json!({
            "property_type":format!("KFTypeCommonMask{kind}"), "material_id":id,
            "keyframe_list":[{"time_offset":500_000,"values":[value]}]
        })
    };
    layer["common_keyframes"] = json!([
        key("first", "Width", 0.5),
        key("first", "Height", 0.25),
        key("first", "Rotation", 45.),
        key("first", "RoundCorner", -1.),
        key("first", "Feather", 1.2),
        key("first", "Opacity", 0.75),
        key("second", "Rotation", 90.),
        key("first", "Unknown", 1.)
    ]);
    let mask = |name: &str| {
        json!({"constant_material_id":name,"resource_type":"rectangle",
        "config":{"width":0.2,"height":0.4,"opacity":0.8}})
    };
    let root = json!({"canvas_config":{"width":720,"height":1440},
        "materials":{"video_effects":[{"id":"fx","name":"Blur","enable_mask":true,
         "effect_mask":[mask("first"),mask("second")]}]},
        "tracks":[{"type":"effect","segments":[layer]}]});
    let result = imported(vec![root]);
    let flat = corecut_export::flatten::clips(&result.document, result.document.view.tabs[0], None);
    assert_eq!(flat.len(), 1);
    assert_eq!(flat[0].masks.len(), 2);
    assert_eq!(flat[0].masks[0].at(0.5).shape.rotation, 45.);
    assert_eq!(flat[0].masks[1].at(0.5).shape.rotation, 90.);
    let masks = &result.document.items.iter().next().unwrap().1.masks;
    let [Entry::Known(first), Entry::Known(second)] = &masks[..] else {
        panic!("expected both masks")
    };
    let corecut_doc::model::MaskSource::Shape {
        width,
        height,
        roundness,
        ..
    } = &first.source
    else {
        panic!("expected shape")
    };
    assert_eq!(width.keys[0].value, 0.5);
    assert_eq!(height.keys[0].value, 0.5);
    assert_eq!(roundness.keys[0].value, 0.);
    assert_eq!(first.rotation.keys[0].value, 45.);
    assert_eq!(first.feather.keys[0].value, 1.);
    assert_eq!(first.opacity.keys[0].value, 0.75);
    assert_eq!(first.opacity.keys[0].at, Tick::new(SECOND / 2));
    assert_eq!(second.opacity.value, 0.8);
    assert!(second.feather.keys.is_empty());
    assert_eq!(second.rotation.keys[0].value, 90.);
    assert!(
        result
            .notes
            .iter()
            .any(|n| n.contains("unsupported mask keyframe"))
    );
}

#[test]
fn direct_paths_distinguish_offline_media_from_directories_and_devices() {
    let root = tempfile::tempdir().unwrap();
    let file = root.path().join("sample.mov");
    std::fs::write(&file, b"sample").unwrap();
    assert!(direct_path(root.path(), true));
    assert!(direct_path(&file, false));
    assert!(direct_path(&root.path().join("offline/sample.mov"), false));
    assert!(!direct_path(root.path(), false));
    assert!(!direct_path(&file.join("child.mp4"), false));
    assert!(!direct_path(
        &root.path().join("offline/../file.wav"),
        false
    ));
    #[cfg(windows)]
    for name in ["AUX.mp4", "LPT1", "NUL.mov", "COM1.mp4", "part.mov:stream"] {
        assert!(!direct_path(&root.path().join(name), false));
    }
}

#[cfg(unix)]
#[test]
fn media_with_a_linked_parent_is_never_passed_to_relinking() {
    use std::os::unix::fs::symlink;
    let root = tempfile::tempdir().unwrap();
    let other = tempfile::tempdir().unwrap();
    symlink(other.path(), root.path().join("alias")).unwrap();
    let path = root.path().join("alias/absent.mov");
    assert!(!direct_path(&path, false));
    let root = json!({"materials":{"videos":[{"id":"clip","path":path}]},"tracks":[{"segments":[segment("clip",0,1_000_000)]}]});
    let output = imported(vec![root]);
    assert!(output.document.media.len() == 0);
    assert!(
        output
            .notes
            .iter()
            .any(|n| n.contains("linked, inaccessible"))
    );
}

#[test]
fn json_budget_is_shared_between_edits() {
    let root = tempfile::tempdir().unwrap();
    let file = root.path().join("edit.json");
    std::fs::write(&file, b"{}").unwrap();
    let mut remaining = 3;
    assert!(super::json(&file, &mut remaining).unwrap().is_ok());
    assert!(super::json(&file, &mut remaining).unwrap().is_err());
    assert_eq!(remaining, 0);
}
