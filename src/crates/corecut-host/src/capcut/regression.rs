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
    assert_eq!(mask.y.keys[2].value, -0.3);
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
