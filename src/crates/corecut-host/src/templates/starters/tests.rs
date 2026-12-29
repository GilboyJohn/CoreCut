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
    assert_eq!(catalogue().len(), 640);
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
        let cues = r.cuts.iter().filter(|c| c.text.is_some()).count();
        assert_eq!(
            opened.items.iter().count(),
            r.art.len() + s.labels.len() + cues
        );
        let mut clips: Vec<_> = opened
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
            clips.sort_by_key(|(_, clip)| clip.start);
            let mut start = 0;
            for (index, (_, clip)) in clips.iter().enumerate() {
                let cut = r.cut(index);
                let join = cut.map_or(&r.transition, |c| &c.transition);
                assert_eq!(clip.cut_in.is_some(), index > 0 && join != "Cut");
                assert_eq!(clip.start, Tick::new(start));
                assert_eq!(clip.len.get(), ticks(r.duration(index)));
                let scale = &clip.picture.scale;
                let end_zoom = scale.keys.last().map_or(scale.value, |key| key.value);
                assert_eq!(end_zoom, cut.map_or(r.zoom, |c| c.zoom) / 100.);
                start += clip.len.get();
            }
        }
    }
}
#[test]
fn shot_titles_follow_short_replacements_and_stay_on_one_lane() {
    let story = catalogue()
        .iter()
        .find(|s| s.recipe.name == "Creator week in review")
        .unwrap();
    let slots = info(story).slots;
    assert_eq!(
        slots.iter().map(|s| s.seconds).collect::<Vec<_>>(),
        [1.8, 0.7, 0.6, 0.8, 1.3, 1.7, 2.5]
    );
    let mut fills = pictures(story);
    for (i, seconds) in [(0, 0.3), (3, 0.2), (6, 0.9)] {
        let file = &mut fills
            .iter_mut()
            .find(|f| f.media_id == slot_id(i))
            .unwrap()
            .item;
        file.kind = MediaKind::Video;
        file.length = TickLen::new(ticks(seconds));
    }
    let doc = build(story, fills).unwrap();
    let mut titles: Vec<_> = doc
        .items
        .iter()
        .filter_map(|(_, item)| match &item.content {
            Content::Title(title) => Some((
                item.start,
                item.len.get(),
                title.content.as_str(),
                item.lane,
            )),
            _ => None,
        })
        .collect();
    titles.sort_by_key(|row| row.0);
    let lane = titles[0].3;
    assert_eq!(
        titles,
        [
            (Tick::ZERO, ticks(0.3), "My week", lane),
            (Tick::new(ticks(1.8)), ticks(1.3), "Midweek", lane),
            (Tick::new(ticks(4.8)), ticks(0.9), "The weekend", lane),
        ]
    );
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
