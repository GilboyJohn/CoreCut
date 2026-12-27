# CoreCut Engine

The video engine behind CoreCut. Rust, no GC, no hidden control flow.

## Layout

| Crate | What it is | Dependencies |
|---|---|---|
| `corecut-core` | Time, arena, frames, timeline model. The vocabulary every other crate speaks. | **none** (std only) |
| `corecut-media` | Getting pixels and samples in and out of files. Links FFmpeg (libav*), and is the only crate that knows it exists. | `corecut-core`, ffmpeg-the-third |
| `corecut-doc` | The edit itself: the document model, every edit as a command checked before it is kept, undo, and the project file. | serde, serde_json |
| [`corecut-sync`](crates/corecut-sync) | Invitation-only project transfers, local media relinking and one-way sync of saved revisions. | `corecut-doc`, snow, if-addrs, sha2, tempfile |
| `corecut-render` | Turning a timeline plus a timestamp into one finished frame. | `corecut-core`, wgpu (optional) |
| `corecut-effects` | Effect packages: manifests, WGSL shaders for pictures and FFmpeg chain templates for sound, the catalogue. Each built-in effect is a folder under `packages/`. | `corecut-doc`, serde, toml |
| `corecut-export` | Timeline to file: flatten, the frame-by-frame render loop, the paused monitor's true frame. | `corecut-core`, `corecut-media`, `corecut-render`, `corecut-doc`, `corecut-effects` |
| `corecut-api` | The CoreCut API: JSON requests in, responses and events out. Projects, edits, media, the catalogue, templates, exports as jobs, frames. | `corecut-host`, `corecut-export`, `corecut-effects`, `corecut-doc` |
| `corecut-server` | The API on a socket: JSON-RPC lines over TCP or a Unix socket. One dispatcher, many callers. | `corecut-api` |
| `corecut-cli` | A binary to drive the above: `probe`, `render`, `api` (the API over stdin and stdout) and `serve` (the API on a socket). | `corecut-server`, `corecut-api`, the engine crates |
| `corecut-host` | What the window needs that is not the edit: sessions, project folders, previews, playback, templates, job slots. | `corecut-media`, `corecut-doc`, `corecut-export`, cpal |
| `corecut-speech` | Transcription (whisper.cpp, in-process) and text to speech (Kokoro via ONNX Runtime). | `corecut-host`, `corecut-media`, whisper-rs, ort |
| `corecut` | The editor window: every pane, dialog and primitive, in Slint. The app a user launches. | slint, `corecut-host`, `corecut-speech` |
| `corecut-mobile` | Mobile bridge to the engine API and preview. | `corecut-api`, `corecut-host`, uniffi |

The dependency arrows point one way:

```
corecut -> corecut-speech -> corecut-host -> {export, doc, media} -> core
                                       -> render -> core
                                          export -> effects -> doc
corecut-cli -> corecut-server -> corecut-api -> corecut-host
```

If you ever find yourself wanting `core` to depend on `media`, something has
been put in the wrong crate.

`corecut` is the app. It opens project folders through `corecut-host`, reads
the engine's project to draw the bin and the lanes, and writes every edit as
a `corecut-doc` command.

## Build and run

Use the [desktop build instructions](../README.md#build-on-windows) from
the repository root. Run the following examples from `src/` after you set
up the native libraries. Replace the example paths with your media.

```sh
cargo run --locked -p corecut-cli -- probe some-video.mp4
cargo run --locked -p corecut-cli -- render some-video.mp4 out.mp4 --frames 120
cargo run --locked -p corecut-cli -- api < edits.jsonl
cargo run --locked -p corecut
```

The editor uses Slint with Skia. The engine links FFmpeg and builds
whisper.cpp with CMake. The mobile bridge and cross-compilation scripts
are included as engine sources. This checkout targets the desktop app.

## Driving CoreCut without the window

Start with [the API crate](crates/corecut-api/src) and
[the CLI](crates/corecut-cli/src). Keep automation local and protect any
generated access token.

Everything the window does to a project, a script can do through the CoreCut
API: `corecut-api` is the one dispatcher, and the transports only carry it.
On a line - stdin, TCP, a Unix socket - a call is JSON-RPC 2.0, one object
per line, and the response comes back with the call's id:

```jsonl
{"jsonrpc":"2.0","id":1,"method":"project.open","params":{"path":"/edits/Reel"}}
{"jsonrpc":"2.0","id":1,"result":{"project":{...},"canUndo":false,...}}
{"jsonrpc":"2.0","id":2,"method":"edit.apply","params":{"path":"/edits/Reel","command":{"op":"addTextClip","start":1.5}}}
{"jsonrpc":"2.0","id":2,"result":{...}}
{"jsonrpc":"2.0","id":3,"method":"export.run","params":{"path":"/edits/Reel","output":"/edits/reel.mp4"}}
{"jsonrpc":"2.0","id":3,"result":{"job":"j1","path":"/edits/Reel","output":"/edits/reel.mp4"}}
{"jsonrpc":"2.0","method":"export.progress","params":{"job":"j1","path":"/edits/Reel","frame":30,"total":900,"stage":"video"}}
{"jsonrpc":"2.0","method":"export.done","params":{"job":"j1","path":"/edits/Reel","output":"/edits/reel.mp4","width":1920,"height":1080}}
```

An `edit.apply` carries a `corecut-doc` command as it is, so every edit
the window can make is one a caller can make, with the same refusals. An
error is `{"code": -32001, "message": "...", "data": {"code": "notOpen"}}`:
the number is JSON-RPC's, the name in `data` is the API's - `parse`,
`invalid`, `notOpen`, `notFound`, `refused`, `busy`, `cancelled`, `failed`,
`unauthorized`. Exports are jobs: the response names one at once and its
events follow, to every connected caller, each naming its job and project.

`corecut-cli serve` puts the same lines on a socket. It binds loopback unless
told otherwise, and every connection, loopback included, presents a token
as its first line, `{"jsonrpc":"2.0","id":0,"method":"auth","params":{"token":"..."}}`:
the one given with `--token` (or `CORECUT_API_TOKEN`), or else one minted
at start and printed under the addresses, so only whoever started the
server can hand it out. There is no encryption; a bind off loopback belongs
behind something that has it. `version` is the call to make first: its
reply's `capabilities` names what the build serves (`events`, `json-rpc`,
`unix-socket`, `gpu`) before anything is asked of it.

## Reading this codebase cold

1. The layout table and dependency arrows above - the map of the whole system.
2. `crates/*/src/lib.rs` - every crate opens with a `//!` block saying what it is for.
3. `cargo doc --open` - the generated API map of the whole engine.

## Conventions

- **Time is exact.** All timestamps are `corecut_core::time::Rational` seconds, never `f64`.
  Frame-accurate editing and floating point do not mix.
- **Graphs use handles, not pointers.** `corecut_core::arena` explains why.
- **Shallow generics.** Concrete types until three call sites demand otherwise.
- **Threads, not async.** The render path is CPU-bound; `async` buys nothing here.
