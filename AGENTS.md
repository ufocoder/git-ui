# Working on GIT UI

- Communicate in Russian, briefly and directly. Complete agreed tasks without repeated confirmations.
- Stack: SolidJS + TypeScript, Tauri + Rust; the landing page is in `website/`.

## Interface

- Keep the UI simple and compact: minimize duplicate text, borders, and decorative elements. Align spacing, adjacent panel heights, and controls.
- Use existing components and styles. Style destructive actions and their confirmations consistently in red.
- Support keyboard navigation without unnecessary Tab stops or overlapping focus outlines.
- When asked to suggest or show options without implementing them, prepare visual alternatives without changing the application.
- Preserve the appearance during refactoring and optimization unless UI changes are requested.

## Code and validation

- Separate UI, state, and Git operations; reuse shared logic and avoid repeatedly traversing large lists.
- Use virtualization, limited concurrent loading, and correct cache invalidation for large diffs, trees, and conflicts.
- Add all new user-facing strings to the English, Russian, and Chinese locales.
- Validate changes with appropriate tests. Run `npm run check` for lint, types, frontend tests/build, and Rust tests; `npm run check -- --frontend` skips Rust. Use `npm test` for frontend tests.
- Check the landing page offline with `node website/scripts/build.mjs --offline`.
- Account for Windows and macOS differences in paths, line endings, processes, and Git behavior. Passing local tests does not replace CI verification.
- Test destructive Git scenarios only in disposable repositories with an isolated profile, never in user projects.

## Commits and releases

- Commit when requested, grouping changes by purpose; use concise English commit messages. Push, move existing tags, and publish only within an explicit request.
- For a new version, synchronize `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and `src-tauri/tauri.conf.json`.
- Add short release notes in `releases/<version>/{en,ru,zh}.md`; use the tag `v<version>`. Order: checks → commit → tag → push.
- Do not report a release as published until the Release workflow succeeds: it remains a draft while builds run.
- In-app update checks must avoid the GitHub API: use the published `latest.json`.
