# Development

[Back to README](../README.md)

Run all commands from the repository root.

## Requirements

- Node.js 24 and npm, matching CI.
- Git available in `PATH`.
- For the desktop app: Rust stable and Cargo installed through
  [rustup](https://rustup.rs/), plus the platform dependencies below.
- For remote operations: configured SSH authentication or a Git credential helper.
  The app does not prompt for passwords in an interactive Git console.

```sh
node --version
npm --version
git --version
rustc --version
cargo --version
```

Rust and native system libraries are not required to preview the UI in a browser.

## Install dependencies

```sh
git clone https://github.com/ufocoder/git-ui.git
cd git-ui
npm ci
```

Use the committed lockfiles for reproducible installs.

## Web development

```sh
npm run dev
```

Open [localhost:1420](http://localhost:1420). Vite reloads the UI as you edit it.

Browser mode is for UI development. Folder selection, Git operations, and app
updates require the Rust/Tauri backend and are unavailable in a normal browser.
There is no separate HTTP server for Git operations. Recent projects are not
loaded outside Tauri.

To build and preview the web assets:

```sh
npm run build
npm run serve
```

The output is written to `dist/`; the preview command prints its address.
The development port is fixed at `1420`. Stop a standalone Vite process before
starting Tauri, which starts Vite automatically.

## macOS

Install Node.js 24, Git, Rust stable, and Xcode Command Line Tools:

```sh
xcode-select --install
```

Then start the desktop app:

```sh
npm run tauri -- dev
```

This starts Vite and the Rust backend from an isolated source snapshot, then opens the app. The first launch
can take longer while Cargo downloads and compiles dependencies. Local builds
use the host architecture by default; release builds support Apple Silicon and
Intel Macs.

## Safe development runtime

`npm run tauri -- dev` starts the app from a temporary source snapshot. This lets
you open this project's real working folder and switch its branches without
replacing the files used by Vite or the Rust process. Dependencies and the Cargo
build cache are shared; source files, configuration, and bundled locale data are
copied. Temporary files are removed when the command exits.

Restart the command to load source changes. For UI/backend editing with normal
hot reload, explicitly use:

```sh
npm run tauri -- dev --live
```

Live mode protects its own source checkout from branch switching, commit Checkout,
and stash save/apply. Use snapshot mode, a built app, or a different checkout for
those operations. Other Tauri commands, including release builds, use the original
working folder as before. Stop the previous dev process before restarting so port
1420 is available.

## Windows

1. Install Node.js 24 and Git for Windows, with Git available in `PATH`.
2. Install Visual Studio Build Tools with **Desktop development with C++** and
   the Windows SDK.
3. Install Microsoft Edge WebView2 Runtime if it is not already available.
4. Install Rust through rustup using the MSVC toolchain for your architecture.
5. Open a new PowerShell session in the project root:

```powershell
npm ci
npm run tauri -- dev
```

Build the Windows x64 installer from PowerShell on Windows:

```powershell
npm run tauri -- build --target x86_64-pc-windows-msvc --bundles nsis -- --locked
```

The installer is written to `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`.
For a local executable without an installer or an updater signature, use
`npm run tauri -- build --no-bundle -- --locked`.

## Linux

Install Node.js 24, Git, and Rust stable. On Debian/Ubuntu, install the native
build dependencies:

```sh
sudo apt update
sudo apt install build-essential curl wget file libwebkit2gtk-4.1-dev libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf xdg-utils
```

Then run:

```sh
npm ci
npm run tauri -- dev
```

A graphical session is required. See the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for other
Linux distributions and platform requirements.

## Desktop builds

Build on the target operating system. To verify a release binary without bundling
installers or signing update artifacts:

```sh
npm run tauri -- build --no-bundle -- --locked
```

To create installers:

```sh
npm run tauri -- build
```

Artifacts are written to `src-tauri/target/release/bundle/`, or
`src-tauri/target/<target>/release/bundle/` when using an explicit `--target`.

| Platform | Bundle formats |
| --- | --- |
| macOS | `.app`, `.dmg` |
| Windows | `.exe` (NSIS), `.msi` |
| Linux | `.deb`, `.rpm`, `.AppImage`, depending on available build tools |

Updater artifacts are enabled in the Tauri configuration. Full packaging requires
`TAURI_SIGNING_PRIVATE_KEY` matching `plugins.updater.pubkey`; normal development
and `--no-bundle` builds do not require it. See [Releases](releases.md) for signing
and publishing instructions.

## Checks

```sh
npm test                          # frontend utilities and locales
npm test -- tests/locales.test.mjs # a specific test file
npm run check                     # lint, types, frontend tests/build, Rust tests
npm run check -- --frontend        # frontend-only checks; also used by CI
```

The test runner expands file names itself and enables TypeScript stripping, so
commands work on Windows and macOS without shell glob differences. Checks stop
on the first failure. The full command requires the native dependencies listed
above. Windows native WebView scenarios remain a separate CI step; running the
local check on macOS does not verify Windows UI behavior.

Use `npm run lint:fix` for automatic lint fixes. CI also builds the native app on
macOS and Windows; release packaging is described in [Releases](releases.md).

## Development profile

Both `npm run tauri -- dev` and `npm run tauri -- dev --live` use the separate
identifier `com.ufocoder.git-ui.dev`. Release builds and native test builds keep
their own identifiers. App preferences, onboarding state, recent projects and
WebView storage are not copied from the installed application.

The development profile is stored under:

- macOS: `~/Library/Application Support/com.ufocoder.git-ui.dev`
- Windows: `%APPDATA%/com.ufocoder.git-ui.dev`
- Linux: `$XDG_DATA_HOME/com.ufocoder.git-ui.dev` (or `~/.local/share/com.ufocoder.git-ui.dev`)

The launcher sets `GIT_CONFIG_GLOBAL` to `gitconfig` inside this directory, so
editing global Git settings in development does not overwrite your personal Git
configuration. Existing global credential helpers and signing settings are not
copied; configure test values in the development profile if needed. Repository-local
Git settings and operations still affect whichever repository you open: use disposable
repositories for destructive tests.

To repeat onboarding, stop the development app, back up and remove only
`setup-completed` and `recent-projects.json` from this development profile, then
restart it. Do not clear the installed application's profile.

## Styling

Customize the application in `src/theme.css`. See [Application theme](theming.md)
for color, typography, control, diff, and graph tokens.

## Architecture

`src/App.tsx` owns application startup, project selection, and global dialogs.
It mounts `src/features/repository/repository-workspace.tsx` for the open
repository. The workspace owns the current Git snapshot and operation state.
Its child modes live in `src/features/history`, `changes`, `conflicts`, and
`stash`. Drafts and filters that must survive mode changes are owned by the
repository content component.

`src/lib/git.ts` is the Tauri adapter. Its request and response types are in
`src/lib/git-types.ts`. Controllers such as the commit flow accept small APIs
so their behavior can be tested without invoking Tauri or a remote server.

The Rust entry point registers commands and configures Tauri. Project lifetime
is managed in `projects.rs`. History reads, diffs, and mutations are in
`history.rs`, `diffs.rs`, and `repository_operations.rs`. Git subprocess
execution is shared through `git_command.rs`.

## Implementation guidelines

UI components should call `src/lib/git.ts` rather than invoke Git directly.
Keep process execution and filesystem operations in the Rust backend.

Use short, descriptive translation keys such as `stash.apply` and `diff.split`.
Add each key to `locales/ru.json`, `locales/en.json`, and `locales/zh.json`.
Use `src/lib/i18n.ts` in the frontend; the Rust backend uses the same dictionaries
through `locale.rs`. Keep keys and placeholders consistent across all languages.

In Simplified Chinese, retain specialized Git operation names in English:
Fetch, Pull, Push, Rebase, Cherry-pick, Merge, Squash, Revert, Reset, Amend,
Checkout, and Stash. Translate the surrounding explanations and common nouns
such as commits, branches, and tags into Chinese. This rule does not apply to
ordinary UI actions, such as resetting column widths.

To add a Solid UI component:

```sh
npx solidui-cli@latest add <component>
```

The generator configuration is in `ui.config.json`. Reuse the shared components
in `src/components/ui` for consistent controls and dialogs.

## Troubleshooting

- **Port 1420 is occupied:** stop the previous Vite or Tauri process.
- **Folder selection does not work in the browser:** use `npm run tauri -- dev`.
- **Git is missing:** check `git --version` in the environment launching the app.
- **Push or fetch fails:** check the remote URL, permissions, SSH setup, and
  credential helper. Inspect the Terminal panel for operation output.
- **Linux cannot find WebKitGTK:** install the development packages for version 4.1.
- **Windows cannot find a linker:** check C++ Build Tools and the Rust MSVC toolchain.
- **Packaging requires an updater key:** configure signing or use `--no-bundle`
  to verify the binary without installers.
