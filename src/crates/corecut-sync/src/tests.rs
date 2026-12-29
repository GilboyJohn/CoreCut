// SPDX-License-Identifier: AGPL-3.0-or-later

use super::*;
use serde_json::json;
use std::{fs, path::Path};

fn wait(job: &Session, condition: impl Fn(&Status) -> bool) -> Status {
    let began = Instant::now();
    loop {
        let status = job.status();
        if condition(&status) {
            return status;
        }
        assert!(status.error.is_none(), "session failed: {:?}", status.error);
        assert!(
            began.elapsed() < Duration::from_secs(12),
            "session timed out"
        );
        thread::sleep(Duration::from_millis(25));
    }
}

fn edit(root: &Path, volume: f64) -> Result<()> {
    let payload = json!({
        "corecut-project": 1, "mint":{"0":4},
        "view":{"showing":"tl1","tabs":["tl1"]},
        "media":{"m3":{"path":root.join("test.mp4"),"name":"Opening","length":7_056_000_000_i64,"has_sound":true}},
        "sequences":{"tl1":{"name":"Cut 1","frame":{"width":1280,"height":720,"rate":{"num":30,"den":1}}}},
        "lanes":{"t2":{"sequence":"tl1","order":"i"}},
        "items":{"c4":{"lane":"t2","start":0,"len":1411200000,
            "content":{"media":{"media":"m3"}},"sound":{"volume":volume}}}
    });
    corecut_doc::save::save(
        &root.join("project.corecut"),
        payload.to_string().as_bytes(),
    )?;
    Ok(())
}

pub(super) fn source(dir: &Path) -> Result<PathBuf> {
    let root = dir.join("Sender");
    fs::create_dir(&root)?;
    fs::write(root.join("corecut.json"), json!({
        "corecut":"0.2.14","name":"Demo","video":{"width":1280,"height":720,"rateNum":30,"rateDen":1}
    }).to_string())?;
    let mut video = b"\0\0\0\x18ftypisom".to_vec();
    video.resize(320_000, 11);
    fs::write(root.join("test.mp4"), video)?;
    fs::write(root.join("private.txt"), "never sent")?;
    edit(&root, 0.25)?;
    Ok(root)
}

#[test]
fn two_receivers_follow_new_saves_without_overwriting_local_edits() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let root = source(temp.path())?;
    let sender = Session::share(root.clone(), Ipv4Addr::LOCALHOST, || Ok(()))?;
    wait(&sender, |s| s.ready);
    let code = sender.invite().unwrap();
    let a = Session::receive(&code, temp.path().into(), true)?;
    let b = Session::receive(&code, temp.path().into(), false)?;
    let first = wait(&a, |s| s.completed == 1).latest.unwrap();
    let second = wait(&b, |s| !s.active).latest.unwrap();
    assert_ne!(first, second);
    assert!(!first.join("private.txt").exists());
    let (old_edit, old_media) = project::pack(&first)?;
    assert_eq!(old_edit, project::pack(&second)?.0);
    assert_eq!(old_edit, project::pack(&root)?.0);
    assert_eq!(fs::read(&old_media[0])?, fs::read(root.join("test.mp4"))?);
    assert!(old_media[0].starts_with(first.parent().unwrap().join("Media")));
    // A quiet poll is idempotent. A receiver can keep editing while connected.
    thread::sleep(POLL * 3);
    assert_eq!(a.status().completed, 1);
    fs::write(first.join("corecut.json"), "local changes")?;
    edit(&root, 0.75)?;
    let updated = wait(&a, |s| s.completed == 2).latest.unwrap();
    let (new_edit, new_media) = project::pack(&updated)?;
    assert_ne!(old_edit, new_edit);
    assert_eq!(old_media, new_media);
    assert_eq!(new_edit, project::pack(&root)?.0);
    assert_eq!(
        fs::read_to_string(first.join("corecut.json"))?,
        "local changes"
    );
    assert_eq!(b.status().completed, 1);
    // Changing the source bytes should create new media and keep old bytes intact.
    let mut video = fs::read(root.join("test.mp4"))?;
    video.extend([8; 128]);
    fs::write(root.join("test.mp4"), &video)?;
    let newest = wait(&a, |s| s.completed == 3).latest.unwrap();
    let (_, media) = project::pack(&newest)?;
    assert_ne!(media, new_media);
    assert_eq!(fs::read(&media[0])?, video);
    assert_eq!(fs::metadata(&old_media[0])?.len(), 320_000);
    wait(&sender, |s| s.completed == 4);
    sender.stop();
    assert!(sender.invite().is_none());
    let final_state = wait(&a, |s| !s.active);
    assert!(final_state.error.is_some());
    assert_eq!(final_state.latest, Some(newest));
    Ok(())
}

#[test]
fn invalid_or_nonlocal_invites_never_start() {
    for addr in [
        "example.org:5000",
        "203.0.113.1:8000",
        "192.168.1.3:80",
        "0.0.0.0:3000",
        "[::]:8000",
        "192.168.1.1:0",
    ] {
        assert!(Invite::parse(&format!("CC1-{addr}-{}", BASE64.encode([0u8; 32]))).is_none());
    }
    assert!(Invite::parse("CC1-192.168.1.1:8999-short").is_none());
    assert!(
        Invite::parse(&format!(
            "CC1-192.168.42.1:55002-{}",
            BASE64.encode([255u8; 32])
        ))
        .is_some()
    );
}

#[test]
fn failed_save_cannot_be_shared() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let job = Session::share(source(temp.path())?, Ipv4Addr::LOCALHOST, || {
        Err("disk full".into())
    })?;
    let state = wait(&job, |s| !s.active);
    assert!(!state.ready);
    assert_eq!(state.error.as_deref(), Some("disk full"));
    assert!(job.invite().is_none());
    Ok(())
}

#[test]
fn wrong_key_cleans_incoming_folder_and_does_not_stop_sender() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let sender = Session::share(source(temp.path())?, Ipv4Addr::LOCALHOST, || Ok(()))?;
    wait(&sender, |s| s.ready);
    let mut bad = Invite::parse(&sender.invite().unwrap()).unwrap();
    bad.key[0] ^= 1;
    let receiver = Session::receive(&bad.encode(), temp.path().into(), false)?;
    let state = wait(&receiver, |s| !s.active);
    assert!(state.latest.is_none() && state.error.is_some());
    assert_eq!(fs::read_dir(temp.path())?.count(), 1);
    assert!(sender.status().ready);
    assert_eq!(sender.status().completed, 0);
    Ok(())
}

#[test]
fn expiry_and_cancellation_reject_new_work() {
    let mut control = Control::new();
    Arc::get_mut(&mut control).unwrap().until = Instant::now();
    assert!(control.check().is_err());
    let fresh = Control::new();
    fresh.finish(None);
    assert!(fresh.check().is_err());
}
/// A genuine authenticated peer can still lose power or serve a file that
/// changed while the project was indexed. Neither produces an openable edit.
#[test]
fn incomplete_corrupt_and_cancelled_transfers_leave_no_project() -> Result<()> {
    use sha2::{Digest, Sha256};
    use std::io::{Read, Write};
    for case in ["short", "corrupt", "cancel", "oversize"] {
        let temp = tempfile::tempdir()?;
        let original = source(temp.path())?;
        let (manifest, paths) = project::pack(&original)?;
        let mut data = fs::read(&paths[0])?;
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
        let invite = Invite {
            endpoint: SocketAddrV4::new(Ipv4Addr::LOCALHOST, listener.local_addr()?.port()),
            key: [83; 32],
        };
        let receiver = Session::receive(&invite.encode(), temp.path().into(), false)?;
        let (stream, _) = listener.accept()?;
        stream.set_read_timeout(Some(Duration::from_secs(4)))?;
        stream.set_write_timeout(Some(Duration::from_secs(4)))?;
        let mut channel = wire::accept(stream, &invite.key)?;
        channel.read_exact(&mut [0; 32])?;
        if case == "oversize" {
            channel.write_all(&[1; 32])?;
            channel.write_all(&u32::MAX.to_be_bytes())?;
        } else {
            let mut header = (manifest.len() as u32).to_be_bytes().to_vec();
            header.extend(manifest);
            header.extend(1_u32.to_be_bytes());
            header.extend((data.len() as u64).to_be_bytes());
            header.extend(Sha256::digest(&data));
            channel.write_all(&Sha256::digest(&header))?;
            channel.write_all(&header)?;
            let mut flag = [0; 1];
            channel.read_exact(&mut flag)?;
            assert_eq!(flag, [1]);
            if case == "corrupt" {
                *data.last_mut().unwrap() ^= 1;
                channel.write_all(&data)?;
            } else {
                channel.write_all(&data[..128])?;
                if case == "cancel" {
                    receiver.stop();
                }
            }
        }
        drop(channel);
        let state = wait(&receiver, |s| !s.active);
        assert!(state.latest.is_none());
        assert_eq!(state.error.is_some(), case != "cancel");
        // Stop returns promptly. Give the interrupted worker time to drop
        // its staging directory even on platforms with exclusive file locks.
        let began = Instant::now();
        while fs::read_dir(temp.path())?.count() != 1 {
            assert!(
                began.elapsed() < Duration::from_secs(5),
                "staging left for {case}"
            );
            thread::sleep(Duration::from_millis(25));
        }
        assert!(original.is_dir());
    }
    Ok(())
}

#[test]
fn follow_detects_preserved_timestamps_and_repairs_a_missing_copy() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let root = source(temp.path())?;
    let sender = Session::share(root.clone(), Ipv4Addr::LOCALHOST, || Ok(()))?;
    wait(&sender, |s| s.ready);
    let client = Session::receive(&sender.invite().unwrap(), temp.path().into(), true)?;
    let first = wait(&client, |s| s.completed == 1).latest.unwrap();
    let (_, before) = project::pack(&first)?;
    let file = root.join("test.mp4");
    let timestamp = fs::metadata(&file)?.modified()?;
    let mut updated = fs::read(&file)?;
    updated[301_001] = 23;
    fs::write(&file, &updated)?;
    fs::File::options()
        .write(true)
        .open(&file)?
        .set_modified(timestamp)?;
    let second = wait(&client, |s| s.completed == 2).latest.unwrap();
    let (_, after) = project::pack(&second)?;
    assert_ne!(before, after);
    assert_eq!(fs::read(&after[0])?, updated);
    fs::remove_file(&after[0])?;
    wait(&client, |s| s.completed == 3);
    assert_eq!(fs::read(&after[0])?, updated);
    assert_ne!(fs::read(&before[0])?, updated);
    assert_eq!(project::pack(&second)?.0, project::pack(&root)?.0);
    Ok(())
}
