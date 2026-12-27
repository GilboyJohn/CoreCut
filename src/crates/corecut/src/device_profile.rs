// SPDX-License-Identifier: AGPL-3.0-or-later
//! Conservative first-run preferences. The user's saved choices always win.

/// Returns (preview quality, proxy height in pixels). These are preview
/// settings only. Rendering and the saved project keep their original size.
pub fn preview_defaults(threads: usize, bytes: Option<u64>) -> (u32, u32) {
    let gib = 1_u64 << 30;
    if threads <= 4 || bytes.is_some_and(|n| n <= 4 * gib) {
        (2, 540)
    } else if threads <= 8 || bytes.is_some_and(|n| n <= 8 * gib) {
        (1, 720)
    } else {
        (1, 0)
    }
}

#[test]
fn limited_by_the_smaller_resource() {
    let gib = 1_u64 << 30;
    assert_eq!(preview_defaults(2, Some(32 * gib)), (2, 540));
    assert_eq!(preview_defaults(16, Some(4 * gib)), (2, 540));
    assert_eq!(preview_defaults(8, Some(16 * gib)), (1, 720));
    assert_eq!(preview_defaults(16, Some(8 * gib)), (1, 720));
    assert_eq!(preview_defaults(16, Some(32 * gib)), (1, 0));
    assert_eq!(preview_defaults(4, None), (2, 540));
    assert_eq!(preview_defaults(12, None), (1, 0));
}
