# Releases and updates

[Back to README](../README.md) · [Development](development.md)

## GitHub Releases

The Release workflow in `.github/workflows/release.yml` is independent from CI.
It runs when a `v*` tag is pushed, or manually from
**Actions → Release → Run workflow**. A manual run uses the application version
on the selected branch and creates its tag if needed.

Before publishing:

1. Configure the updater signing secret as described below.
2. Keep the application version aligned in `package.json`, `package-lock.json`,
   `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json`.
3. Add `releases/<version>/en.md` and, when available, `ru.md` and `zh.md`.
   Keep descriptions short and focused on user-visible improvements.
4. Commit and push the release changes.
5. Run the workflow manually, or create and push the matching version tag:

```sh
git tag v0.1.0
git push origin v0.1.0
```

Replace `0.1.0` with the new application version. An existing tag must point to
exactly the commit being built. Published releases cannot be overwritten; use a
new version instead.

The workflow validates versions, runs the same `npm run check -- --frontend`
command as CI (lint, types, all frontend utility/locale/release tests, and build),
creates a draft, and builds:

| Platform | Architecture | Installers |
| --- | --- | --- |
| macOS | Apple Silicon and Intel | `.dmg`, app bundle |
| Windows | x64 | NSIS `-setup.exe` |

After all builds succeed, it validates updater metadata and publishes the release.
A failed build leaves the release as a draft; rerunning can reuse it. Versions
with suffixes such as `0.2.0-beta.1` are published as prereleases.

The workflow uses the automatic `GITHUB_TOKEN` with `contents: write` for publishing;
a personal access token is not required. macOS builds use ad-hoc signing. Apple
Developer signing, notarization, are not configured.
Updater signing is separate from operating-system code signing.

To check release validation locally:

```sh
node --test tests/release-meta.test.mjs tests/updater-manifest.test.mjs tests/release-notes.test.mjs
```

## Release descriptions

Release notes live in `releases/<version>/{en,ru,zh}.md`. English is required;
missing translations fall back to English. Empty files fail validation. Use short
bullet lists rather than raw commit logs. Prepare the notes before publishing, and keep their directory version aligned
with the application version and release tag.

The workflow validates notes before creating a draft, uses English as the main
GitHub Release description, and adds translations in collapsible sections. After
all platform builds complete, it adds `notes` (English) and `notesLocalized`
(translations) to the generated `latest.json`, preserving download URLs and
signatures. Both files are updated before the draft is published. Edit the source
files and rerun the workflow to change a draft's description.

The update dialog displays notes in the selected interface language inside a
scrollable area. Older updater manifests containing only `notes` remain supported.
Notes are displayed as plain text, so use `-` bullets and avoid complex Markdown
formatting or HTML. The application reads the release asset directly; showing
notes requires no additional GitHub API requests.

Preview the GitHub Release body locally without publishing:

```sh
node .github/scripts/release-notes.mjs v0.4.2 /tmp/git-ui-release-body.md
```

## Updater signing

1. Store the contents of the existing `.updater/update.key` file in the repository's
   Actions secret **TAURI_SIGNING_PRIVATE_KEY**. The file is ignored by Git; keep
   a secure backup. If the key has an empty password,
   **TAURI_SIGNING_PRIVATE_KEY_PASSWORD** may remain unset. Otherwise, set it to
   the key password.
2. Keep the corresponding public key in `plugins.updater.pubkey` in
   `src-tauri/tauri.conf.json`. Installed applications trust this public key.
3. Publish a new version using the Release workflow. It uploads signed update
   artifacts, signatures, and `latest.json` alongside installers.

Do not generate a new signing key for each release. Publishing fails if the
signing secret is missing or the updater manifest lacks a required platform.
Never commit the private key or include it in logs.

For a local signed bundle, set `TAURI_SIGNING_PRIVATE_KEY` to the absolute path
of the key file before running `npm run tauri -- build`. Set
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if needed. Local builds do not publish a
release or configure GitHub secrets.

## In-app updates

Choose **Check for updates** in the application menu on macOS, or the Help menu
on Windows/Linux. Menu labels follow the selected language. The dialog checks
the latest published stable GitHub release and offers to update or close.
Checks download `latest.json` directly from
`https://github.com/ufocoder/git-ui/releases/latest/download/latest.json`, without
calling `api.github.com` or consuming the unauthenticated REST API rate limit.
For older releases without that asset, the public latest-release redirect provides
the version for a manual download.
After confirmation, the app downloads the signed artifact, installs it, and
restarts. Development builds can check releases but cannot replace their running
executable. Releases without updater artifacts offer a manual installer download.

The default repository is set in `settings.json` under `updates.repository`.
An override can be stored in `update-settings.json` in the Tauri app-data directory.
The dialog does not display the repository source. Changing the repository does
not change the trusted public key in `src-tauri/tauri.conf.json`.
