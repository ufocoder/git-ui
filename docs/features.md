# User guide and features

[Back to README](../README.md)

## First-run setup

Git must be installed and available in `PATH`. On a fresh profile, the start
screen offers **Set up** and **Skip**. The full-screen wizard has four steps:

1. **Language and font size.** Choose English, Russian, or Simplified Chinese and
   adjust the interface text size. Changes apply immediately.
2. **Color theme.** Choose a palette from the preview gallery; it applies immediately.
3. **Git author details.** Review the existing name and email. **Save and continue**
   saves edited fields to global Git configuration, which affects other repositories
   using those settings. Skipping this step does not write the draft values.
4. **First project.** Open a local folder, clone a repository, or finish without
   a project. A folder without a Git repository can be initialized after confirmation.

Use **Back** to revisit a step or **Skip** to proceed without saving Git author
drafts. Appearance changes already applied remain in effect. Completing or
skipping setup is remembered between launches. Existing profiles with recent
projects go directly to the usual start screen. All preferences remain available
in Settings afterward.

### Cloning a repository

On the final wizard step, choose **Clone repository**, enter its HTTPS or SSH URL,
select the parent folder, and review the folder name suggested from the URL. You
can edit the name; later URL edits preserve your custom choice. The app creates the folder,
clones the repository, and opens it after success. An existing destination folder
is never overwritten. While cloning, the app shows the current Git stage and
percentage when Git reports one. **Cancel** stops Git and its child processes.
The app keeps partial files after cancellation or failure; use a different
folder name for another attempt or inspect the partial folder first.

Authentication uses Git's existing SSH setup and credential helpers. The app
does not provide an interactive Git password console. Keep credentials out of
shared screenshots and logs.

## Projects and settings

Open a local folder to work with a repository. If it has no Git repository,
the app offers to initialize one. The start screen displays up to three recent
projects. Click the repository name to switch projects in the same window.

Settings include **Appearance** (language and font size), **Themes** (palette
previews), and **Global Git** configuration. Supported interface languages are
English, Russian, and Simplified Chinese; first launch follows a supported system
language preference. Theme changes in Settings take effect when you choose
**Apply**; the wizard applies them immediately.

Git settings include author name, email, signing, default branch, pull behavior,
fetch pruning, automatic upstream setup, and line endings. Repository-specific Git
settings are available separately and take precedence over global values. Empty
fields use inherited configuration where available. Recent projects and setup
completion are stored in the application's data directory.

Development builds launched through the project script use an isolated app
profile and global Git configuration. See [Development profile](development.md#development-profile)
before testing setup or changing Git preferences in development.

## Commit tree

- Browse a virtualized, progressively loaded table with a graph, description,
  commit hash, author, and date.
- See local branch, remote branch, and tag labels on commits.
- Choose All branches to combine local and remote branch history, or select one
  local or remote branch to inspect its history without checking it out. Search and
  pagination follow that choice; uncommitted changes appear only when viewing
  the checked-out branch or all branches.
- Open search to filter by message, SHA, author, or file and directory path.
- Select a commit to inspect its message, file tree, and changes on the same page.
- Use the context menu to check out a commit, create a branch or tag, copy its
  SHA, cherry-pick, revert, or reset a branch using soft, mixed, or hard reset.
- Refresh without losing the selected commit, open file, or scroll position.

## Branch actions

Right-click a local branch to rename it, delete it, or rebase the current branch
onto it. Rebase requires a clean working tree and asks for confirmation. If
conflicts occur, resolve them in Conflicts mode, then continue, skip, or abort
the operation.

Deletion checks remotes and offers an optional remote deletion when the branch
exists there, including upstream branches with a different name. Remote deletion
is off by default and refuses a branch that changed after confirmation. Current,
checked-out, and unmerged local branches are protected from deletion.

## Changes and commits

The Changes mode separates staged and unstaged files. Select individual files or
whole folders, stage or unstage them, and review each version separately. Switch
between a tree and a flat list, and sort by path, name, or status.

Write the commit message in one multiline field. Use the first line as a summary
and add details below it if needed. Create the commit, optionally pushing it afterward.
Use the compact Options menu for cryptographic signing or amending the latest
commit, including changing only its message. Amend confirmation appears only
when amend is enabled. Returning to a new commit restores its draft. Cryptographic
signing uses the GPG or SSH key configured in Git; configure the key and signing
agent before enabling signing in the app.

Uncommitted changes are also available for read-only inspection from the commit
history. Staging controls belong to Changes mode.

## Reviewing files

Diffs support unified and split views, line numbers, collapsible context, and
navigation between change blocks. Select a directory to display its changed
files one after another.

The file and folder context menu can:

- Show history for the selected path, with an option to return to all history.
- Copy the full path to the clipboard.
- Restore the path from a commit after preview and confirmation. This updates
  only that path in the working tree and index; it does not move `HEAD`.
- Reveal the path in Finder, Windows Explorer, or the Linux file manager.

## Branches and remotes

The commit-tree sidebar contains local branches, tags, and remotes. Switch or
create branches, add tags and remotes, and inspect branch divergence.
Open the `⋯` menu beside a tag to push, rename, or delete it. The menu at the
Tags heading can push all local tags. Choose a remote before sending; existing remote tags are never
force-replaced. Delete a local tag using its menu action and confirmation
dialog. Optionally delete it from a selected remote too; remote deletion refuses
a tag whose object differs from the local tag.

Branch `⋯` menus offer checkout, Push for the current branch, local renaming,
and confirmed local deletion. Git refuses deleting the current branch or an
unmerged branch. Renaming a branch or tag does not rename its remote reference.

Fetch, pull, and push are available from the toolbar. The Push button displays
its upstream destination, or “Publish branch” when tracking is not configured.
Use its dropdown to change upstream; the Fetch tooltip shows the last fetch time. The first push can configure
`origin` and upstream tracking; create the remote repository on your hosting
service beforehand. Authentication uses your existing SSH or Git credential setup.

## Stashes and conflicts

Save working changes to a stash, optionally including untracked files. Inspect,
apply, or delete stash entries; deletion requires confirmation. Empty Stash mode
is disabled.

The Stash list shows the source branch, save date, and file count. Selecting a
record shows its files above the diff; the first file opens automatically.
**Apply Stash** keeps the saved entry. **Apply and delete** removes only that entry
after successful application; if applying fails or creates conflicts, the entry
is retained. Both actions let you choose whether to restore the saved staged state.

During a Git operation, **Resolve operation** contains conflict resolution and
**Review changes** for inspecting and staging files. The ordinary Changes mode
is disabled until the operation ends. After the last conflict is resolved, the
workspace switches to reviewing changes. Finish or cancel the operation from
its banner; cancellation requires confirmation.

The conflict editor shows current and incoming versions and an editable result.
Changed lines are highlighted relative to the common ancestor. Use the shared
previous/next navigation to move between blocks. Choose the current, incoming,
or both versions of an individual marked block, or choose an entire file version.
Saving stages the file and opens the next conflicting file. If conflict markers
remain, the app warns before saving and requires explicit confirmation to keep them.
Binary files, symbolic links, and files larger than 2 MB support choosing a
version; resolve submodule conflicts with external tools.

## Workspace and shortcuts

Projects, settings, update checks, and repository workflows use one main window.
Resize the sidebar and content panes; layout preferences persist across sessions.
Local repository data refreshes when returning to the app. The Terminal panel
shows operation output and errors.

Press `Command+R` on macOS or `Ctrl+R` on Windows/Linux to refresh the repository
without reloading the window. Open **Help → Keyboard shortcuts**, or press `F1`,
for the full shortcut reference. Menu labels follow the selected language.

See [release documentation](releases.md) for in-app updates.
