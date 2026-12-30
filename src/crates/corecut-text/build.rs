// SPDX-License-Identifier: AGPL-3.0-or-later

//! Verify the shared font bundle before embedding it in the desktop renderer.
//! Only integer offsets are generated. Catalog strings never become Rust code.

use sha2::{Digest, Sha256};
use std::{env, fs, path::PathBuf};

const CATALOG: &str = "../../../mobile/title-catalog.json";
const BUNDLE: &str = "../../../mobile/www/title-fonts.bin";

fn main() {
    println!("cargo::rerun-if-changed={CATALOG}");
    println!("cargo::rerun-if-changed={BUNDLE}");
    let catalog: serde_json::Value =
        serde_json::from_slice(&fs::read(CATALOG).expect("title catalog")).expect("catalog JSON");
    let bytes = fs::read(BUNDLE).expect("title font bundle");
    let mut ranges = Vec::new();
    let mut start = 0usize;
    for font in catalog["fonts"].as_array().expect("font inventory") {
        let number = |field: &str| {
            font[field]
                .as_u64()
                .and_then(|n| usize::try_from(n).ok())
                .expect("font byte count")
        };
        assert_eq!(number("offset"), start, "gap or overlap in title fonts");
        let end = start.checked_add(number("length")).expect("font range");
        let face = bytes
            .get(start..end)
            .filter(|f| !f.is_empty())
            .expect("missing title font");
        assert_eq!(
            Some(format!("{:x}", Sha256::digest(face)).as_str()),
            font["sha256"].as_str(),
            "title font {} changed",
            font["family"]
        );
        ranges.push((start, end));
        start = end;
    }
    assert_eq!(start, bytes.len(), "unlisted title font data");
    let output = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("title_ranges.rs");
    fs::write(output, format!("&{ranges:?}")).expect("write verified font ranges");
}
