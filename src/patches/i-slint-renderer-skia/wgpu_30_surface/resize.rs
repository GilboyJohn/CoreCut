// SPDX-License-Identifier: AGPL-3.0-or-later
//! CoreCut: the most recent size requested for one Windows swapchain.
use std::cell::Cell;

#[derive(Default)]
pub(crate) struct Pending(Cell<Option<Request>>);

#[derive(Clone, Copy)]
struct Request {
    width: u32,
    height: u32,
    count: u32,
}

impl Pending {
    pub(crate) fn request(&self, width: u32, height: u32) {
        if width == 0 || height == 0 {
            return;
        }
        let count = self.0.get().map_or(1, |r| r.count.saturating_add(1));
        self.0.set(Some(Request {
            width,
            height,
            count,
        }));
    }

    pub(crate) fn apply<E>(
        &self,
        configure: impl FnOnce(u32, u32, u32) -> Result<(), E>,
    ) -> Result<(), E> {
        let Some(request) = self.0.take() else {
            return Ok(());
        };
        let result = configure(request.width, request.height, request.count);
        // Keep a failed fence retryable. A new size requested during the
        // driver call always wins, even when the current resize failed.
        if result.is_err() && self.0.get().is_none() {
            self.0.set(Some(request));
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::Pending;

    fn take(queue: &Pending) -> Option<(u32, u32, u32)> {
        let mut result = None;
        queue
            .apply(|w, h, n| {
                result = Some((w, h, n));
                Ok::<_, ()>(())
            })
            .unwrap();
        result
    }

    #[test]
    fn resize_burst_commits_only_the_last_physical_size_per_frame() {
        let q = Pending::default();
        assert_eq!(take(&q), None);
        for delta in 1..=48 {
            q.request(1000 + delta, 700 + delta);
        }
        assert_eq!(take(&q), Some((1048, 748, 48)));
        assert_eq!(take(&q), None);
        q.request(1280, 720);
        assert_eq!(take(&q), Some((1280, 720, 1)));
    }

    #[test]
    fn minimization_and_dpi_changes_keep_the_two_surfaces_independent() {
        let main = Pending::default();
        let player = Pending::default();
        main.request(0, 0);
        assert_eq!(take(&main), None);
        main.request(1280, 900);
        player.request(1536, 864);
        main.request(0, 900);
        player.request(1536, 0);
        main.request(1920, 1350);
        assert_eq!(take(&player), Some((1536, 864, 1)));
        assert_eq!(take(&main), Some((1920, 1350, 2)));
    }

    #[test]
    fn fence_error_surfaces_and_can_retry() {
        let q = Pending::default();
        q.request(640, 360);
        assert_eq!(q.apply(|_, _, _| Err("fence")), Err("fence"));
        assert_eq!(take(&q), Some((640, 360, 1)));
    }

    #[test]
    fn reentrant_request_wins_on_both_success_and_failure() {
        for result in [Ok(()), Err(())] {
            let q = Pending::default();
            q.request(800, 600);
            let actual = q.apply(|_, _, _| {
                q.request(960, 540);
                result
            });
            assert_eq!(actual, result);
            assert_eq!(take(&q), Some((960, 540, 1)));
        }
    }
}
