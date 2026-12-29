# Contributing to CoreCut

For web or Android editor changes follow the [CoreCut Mobile build and tests](mobile/README.md#tests-and-android-builds).
Keep drafts local, use synthetic footage, update the cache revision, and include
the tested browser, OS, codec and a screenshot of each changed screen.

A useful report can be as small as “The preview is in sync, but the exported
audio starts two frames late.” If you can reproduce it on a short test clip,
someone else can check a fix without needing your footage.

## Where to start

| I want to… | Start here |
| --- | --- |
| Try the editor | Follow the [setup guide](README.md) and try the small edit below. |
| Update the download page | [Preview the website](README.md#preview-the-website) and [verify the downloads](#update-the-download-page). |
| Report a problem | [Search existing issues](https://github.com/GilboyJohn/CoreCut/issues) or [file a bug](https://github.com/GilboyJohn/CoreCut/issues/new?template=bug_report.yml). |
| Suggest a tool | [Describe the edit you want to make](https://github.com/GilboyJohn/CoreCut/issues/new?template=feature_request.yml) and what gets in the way. |
| Improve a translation | Check the wording in the editor and edit the corresponding [language file](src/crates/corecut/locales). |
| Report a security concern | Use [private reporting](SECURITY.md). |

If an issue already covers your case, add the new information there. A second
operating system, a smaller example or a known working revision can narrow down
the cause.

## Report an editing problem

Use one report per problem. Name the build, operating system and shortest edit
that shows the difference. For a sync issue, include the timeline frame rate,
the first frame where the preview and export disagree, and whether reopening
changes the result. A timecode and a small synthetic sample can be enough.

Intermittent issues are welcome. Separate what you observed from a possible
cause. If you only read the code, link the relevant line and describe the test
you would try. For documentation, point to the step where you got stuck and
suggest a correction.

## Try a three-second edit

Use any clip you have permission to share. To make one from scratch with the
FFmpeg command-line tools, run this in a writable folder outside the checkout.

```powershell
ffmpeg -n -f lavfi -i testsrc2=size=1280x720:rate=30 -f lavfi -i sine=frequency=440:sample_rate=48000 -t 3 -c:v mpeg4 -q:v 5 -c:a aac corecut-sample.mp4
```

1. Create a 1280 × 720 project at 30 fps. Import the clip and drag it to the timeline.
2. Play the edit. Check the picture and audio, then export at 1920 × 1080.
3. Reopen the project. Its timeline should still be 1280 × 720. Confirm that the
   exported file is 1920 × 1080 and plays through to the end.

For a different problem, change the fewest steps needed to make it happen.
Strip personal paths, faces, tokens and client details from anything you share.

## Update the download page

Edit [the static site](website) independently of the [CoreCut Mobile editor](mobile/www).
Use the [local preview](README.md#preview-the-website) to try the editor tour
and the platform links with a keyboard and at phone width. Keep download
links usable with JavaScript disabled.

For a new release, match the [README](README.md) and site links to the
published GitHub tag. Check each filename and compare its SHA-256 with the
published checksum list. Keep the Windows publisher status and the web
app requirements accurate. Refresh the [desktop](assets/website-home.png),
[phone](assets/website-phone.png) and [download](assets/website-downloads.png)
views from the preview when they change. Include the viewports and checks
in your pull request.

## Maintain the resource pages

Edit the pipe-delimited records in [scripts/resources](scripts/resources).
Each file describes its columns. Use stable paths, distinct titles and
specific tasks with verifiable outcomes. Cite comparison sources and avoid
unsupported ranking claims. The API indexes read method and event names
from the Rust source. Rebuild from the repository root with Python 3.11+
and Node.js 24+.

```sh
python -I -B scripts/build_resources.py
python -I -B scripts/check_website.py
python -I -B scripts/test_blog_images.py
node --test scripts/test_website_tools.mjs scripts/website_downloads.test.cjs scripts/website_tour.test.cjs scripts/website_player.test.cjs
python -I -B scripts/build_website.py ../corecut-site
```

Include the generated files under `website/` in the same change. Use the
[local preview](README.md#preview-the-website) to test narrow and wide
screens and keyboard navigation. For file tools, use synthetic clips,
verify both audio and picture in the result and check how unavailable
codecs are reported in a second browser.

The last command writes to a new directory outside this repository. It
fingerprints the homepage scripts and base stylesheet, then rewrites each
page to use them. Preview it alongside the matching hosted CoreCut Mobile editor to
check the interactive style preview and the six walkthroughs. Publish static
assets before their HTML. Preserve the existing `/touch/` and `/touch-source.zip`
when overlaying the site. They are managed by the editor release.

After an authorized deployment, verify the public HTTPS URLs, host and
path redirects, and the live sitemap pointer in [robots.txt](website/robots.txt).
Use the verified Search Console property to submit the sitemap and inspect
both comparison URLs for the selected canonical. Keep verification files,
credentials and private analytics outside Git.

## Before you write code

Small fixes, documentation corrections and translations can go straight to a
pull request. For a new dependency, a project format change or a substantial
change to the editing workflow, describe the approach in an issue first.
Include how existing projects and keyboard shortcuts would be affected.

Fork the repository, create a branch from `main` and follow the
[Windows build instructions](README.md). Once the native dependencies are
available, build the editor from the repository root.

```powershell
Push-Location src
cargo build --locked -p corecut --bin corecut
Pop-Location
```

## Find the code

| Path | What to look for |
| --- | --- |
| [Editor interface](src/crates/corecut/ui) | Slint screens, menus, controls and themes |
| [Editor logic](src/crates/corecut/src) | Actions, selection, shortcuts and pane state |
| [Host](src/crates/corecut-host/src) | Project storage, playback and template handling |
| [Document model](src/crates/corecut-doc/src) | Edit commands, history and saved projects |
| [Project sharing](src/crates/corecut-sync) | Send a copy or follow saved revisions on a private network |
| [Export](src/crates/corecut-export/src) | Rendering the timeline to a file |
| [Studio library](studio) | Source generators and tests for effects, transitions and sounds |

## Check your change

Run the checks that cover the files you touched. For editor or host changes,
start with these commands from the repository root.

```powershell
Push-Location src
cargo fmt --all -- --check
cargo test --locked -p corecut-core -p corecut-doc -p corecut-sync --lib
cargo test --locked -p corecut -p corecut-host --lib -- --test-threads=1
Pop-Location
```

For another Rust crate, run its tests as well. If you fix a bug, add a test that
reproduces it when practical. For changes to project files, work on a copy and
check save, close, reopen and undo.

For interface text, keep translation keys and numbered placeholders in sync.
Check long labels in the window where they appear. Run the locale check from
the repository root.

```powershell
python -B scripts/locales.py --check
```

For changes under `studio/`, use Python with NumPy installed.

```powershell
python -B -m unittest discover -s studio -v
```

## Open a pull request

- Keep the change focused on one problem. Include a link to any relevant issue.
- Give reviewers a short way to reproduce the original behavior and verify the fix.
- List the checks you ran, their results and anything you could not test. For a
  visual change, include a screenshot using sample media.
- Leave build outputs, personal projects, logs and local settings out of the patch.
- Respond to review on the same branch. A draft pull request is a good place to
  ask for feedback on an unfinished approach.

### Author readiness

The person submitting the change owns the entire diff, including suggestions
from automated tools. Before requesting review, read the affected code and
explain the main trade-off. Reproduce a fix against the previous behavior
when practical. Keep related corrections on the same branch.

For documentation, check the rendered Markdown and follow the links. Capture
the relevant control with a sample project, add useful alt text and a caption
that explains the outcome. Check recent projects and the inspector for paths
or personal information. Leave untested platforms and checks visible in the PR.

## Licensing and conduct

Contributions to CoreCut use the same [AGPL-3.0-or-later license](LICENSE) as
the project. You retain your copyright. Preserve existing notices and use the
appropriate SPDX license identifier in new source files. For third-party code,
fonts, models or media, include the source, license and any required attribution
in your pull request. Submit only material you have the right to share.

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md) in issues, pull requests
and discussions.
