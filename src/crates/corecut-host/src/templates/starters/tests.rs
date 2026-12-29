// SPDX-License-Identifier: AGPL-3.0-or-later
use super::*;
use corecut_doc::model::Size;
fn pictures(s: &Starter) -> Vec<SlotFill> {
    s.recipe
        .art
        .iter()
        .enumerate()
        .rev()
        .map(|(i, _)| SlotFill {
            media_id: slot_id(i),
            item: Media {
                name: format!("Photo {i}"),
                path: format!("photo-{i}.jpg"),
                size: Size::new(1200, 800),
                kind: MediaKind::Image,
                ..Media::default()
            },
        })
        .collect()
}
#[test]
fn every_recipe_creates_editable_items_and_reopens() {
    let scratch = tempfile::tempdir().unwrap();
    assert_eq!(catalogue().len(), 560);
    let mut names = std::collections::HashSet::new();
    for (i, s) in catalogue().iter().enumerate() {
        let r = &s.recipe;
        assert!(names.insert(&r.name));
        let project = instantiate(
            &r.name,
            &scratch.path().to_string_lossy(),
            &format!("Project {i}"),
            pictures(s),
        )
        .unwrap_or_else(|e| panic!("{}: {e}", r.name));
        let opened = crate::session::read_document(Path::new(&project.path))
            .unwrap()
            .unwrap();
        assert_eq!(opened.media.iter().count(), r.art.len());
        assert_eq!(opened.items.iter().count(), r.art.len() + s.labels.len());
        let clips: Vec<_> = opened
            .items
            .iter()
            .filter(|(_, item)| matches!(item.content, Content::Media(_)))
            .collect();
        assert_eq!(clips.len(), r.art.len());
        if r.grid {
            assert!(clips.iter().all(|(_, item)| item.start == Tick::ZERO));
            assert_eq!(
                clips.iter().filter(|(_, item)| !item.sound.muted).count(),
                1
            );
            assert_eq!(
                clips
                    .iter()
                    .map(|(_, item)| item.lane)
                    .collect::<std::collections::HashSet<_>>()
                    .len(),
                r.art.len()
            );
        } else {
            assert_eq!(
                clips
                    .iter()
                    .filter(|(_, item)| item.cut_in.is_some())
                    .count(),
                if r.transition == "Cut" {
                    0
                } else {
                    r.art.len() - 1
                }
            );
        }
    }
}
#[test]
fn invalid_slots_are_rejected_before_creating_a_project() {
    let scratch = tempfile::tempdir().unwrap();
    let s = &catalogue()[0];
    let mut fills = pictures(s);
    fills[0].media_id = fills[1].media_id;
    assert!(
        instantiate(
            &s.recipe.name,
            &scratch.path().to_string_lossy(),
            "Bad",
            fills
        )
        .is_err()
    );
    assert_eq!(std::fs::read_dir(scratch.path()).unwrap().count(), 0);
}
#[test]
fn short_video_sets_the_next_cut_time() {
    let s = &catalogue()[0];
    let mut fills = pictures(s);
    let first = &mut fills.last_mut().unwrap().item;
    first.kind = MediaKind::Video;
    first.length = TickLen::new(ticks(0.7));
    let doc = build(s, fills).unwrap();
    assert!(
        doc.items
            .iter()
            .any(|(_, item)| item.start == Tick::new(ticks(0.7)))
    );
}

#[test]
#[ignore = "reads the local user's saved CapCut title layouts without printing content"]
fn saved_layouts_make_editable_titles() {
    assert!(!personal().is_empty(), "No readable local title layouts");
    for starter in personal() {
        let doc = build(starter, pictures(starter)).unwrap();
        assert!(doc.items.iter().any(
            |(_, item)| matches!(&item.content, Content::Title(t) if t.content == "Your text")
        ));
    }
    println!("Checked {} local layouts", personal().len());
}
