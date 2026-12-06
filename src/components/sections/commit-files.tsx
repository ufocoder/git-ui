import { diffLoader } from "~/lib/diff-loader";
import { useLayoutScope } from "~/lib/layout-preferences";
import { readFilePresentation, saveFilePresentation } from "~/lib/file-presentation";
import { PanelHeader } from "~/components/ui/panel-header";
import DirectoryDiffView from "./directory-diff-view";
import { filesInDirectory } from "~/lib/file-tree";
import { locale, t } from "~/lib/i18n";
import { Show, createEffect, createSignal, onCleanup, on, createMemo } from "solid-js";
import { git, type Commit, type CommitDetails, type CommitFile, type FileDiff } from "~/lib/git";
import { Resizable, ResizablePanel, ResizableHandle } from "~/components/ui/resizable";
import FileDiffView from "~/components/sections/file-diff-view";

import ChangedFilesBrowser from "./changed-files-browser";

export default function CommitFiles(props: { commit: Commit; stash?: boolean; loadStashDetails?: (id: string) => Promise<CommitDetails>; disabled: boolean }) {
  const project = useLayoutScope();
  const [presentation, setPresentation] = createSignal(readFilePresentation());
  const [message, setMessage] = createSignal("");
  const [files, setFiles] = createSignal<CommitFile[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal("");
  const [opening, setOpening] = createSignal(false);
  const [selectedDirectory, setSelectedDirectory] = createSignal("");
  const directoryFiles = createMemo(() => filesInDirectory(files(), selectedDirectory()));
  const [selectedFile, setSelectedFile] = createSignal("");
  const [diff, setDiff] = createSignal<FileDiff>();
  let messageViewport: HTMLParagraphElement | undefined;
  let diffRequest = 0;
  let generation = 0;
  createEffect(on(createMemo(() => `${props.commit.hash}:${Boolean(props.stash)}`), () => {
    if (messageViewport) messageViewport.scrollTop = 0;
    const hash = props.commit.hash;
    const request = ++generation;
    diffRequest++; setDiff(undefined); setOpening(false);
    setSelectedDirectory(""); setMessage(props.commit.subject); setFiles([]); setSelectedFile(""); setLoading(true); setError("");
    void (props.stash ? (props.loadStashDetails ?? git.getStashDetails)(hash) : git.getCommitDetails(hash))
      .then(result => { if (request === generation) { setFiles(result.files); setMessage(result.message); } })
      .catch(e => { if (request === generation) setError(String(e)); })
      .finally(() => { if (request === generation) setLoading(false); });
  }));
  onCleanup(() => { generation++; diffRequest++; });
  async function openFile(file: CommitFile) {
    if (props.disabled) return;
    const request = ++diffRequest;
    const spec = { project: project(), commit: props.commit.hash, path: file.path, stash: props.stash };
    const cached = diffLoader.peek(spec);
    setSelectedDirectory(""); setOpening(!cached); setDiff(cached); setSelectedFile(file.path);
    try {
      const result = await diffLoader.load(spec, () => request === diffRequest);
      if (request === diffRequest) setDiff(result);
    } catch { /* The Git API reports failures in the terminal. */ }
    finally { if (request === diffRequest) setOpening(false); }
  }
  const FileBrowser = () => <ChangedFilesBrowser presentation={presentation()} onPresentationChange={value => { setPresentation(value); saveFilePresentation(value); }}
            loading={loading()} error={error()} commit={props.commit.hash} files={files()} selectedPath={selectedDirectory() || selectedFile()} disabled={props.disabled} onSelect={file => void openFile(file)}
            onSelectDirectory={path => { if (!props.disabled) { diffRequest++; setOpening(false); setDiff(undefined); setSelectedFile(""); setSelectedDirectory(path); } }} />;
  createEffect(on(() => [files(), props.disabled] as const, ([current, disabled]) => {
    if (props.stash && !disabled && current.length && !selectedFile() && !selectedDirectory()) void openFile(current[0]);
  }));
  return (
    <Resizable layoutId={props.stash ? "stash.review" : "history.details"} orientation={props.stash ? "vertical" : "horizontal"} initialSizes={props.stash ? [0.3, 0.7] : [0.5, 0.5]} class="min-h-0 min-w-0">
      <ResizablePanel minSize={0.2} class="flex min-h-0 min-w-0 flex-col overflow-hidden">
        <Show when={!props.stash} fallback={<FileBrowser />}><Resizable layoutId={props.stash ? "stash.details.files" : "history.details.files"} orientation="vertical" initialSizes={[0.6, 0.4]} class="panel-surface min-h-0">
          <ResizablePanel minSize={0.25} class="flex min-h-0 flex-col overflow-hidden" aria-label={t("details.title")}>
          <PanelHeader class="px-4"><h2>{props.stash ? t("stash.entry") : props.commit.uncommitted ? t("details.uncommitted") : t("details.selected")}</h2></PanelHeader>
          <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-4">
            <dl class="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
              <dt class="text-muted-foreground">{t("details.hash")}</dt><dd class="break-all font-mono">{props.commit.uncommitted ? "*" : props.commit.hash}</dd>
              <dt class="text-muted-foreground">{props.stash ? t("stash.reference") : t("details.author")}</dt><dd class="break-words">{props.commit.author}</dd>
              <dt class="text-muted-foreground">{t("details.date")}</dt><dd><Show when={props.commit.date} fallback="—"><time dateTime={props.commit.date}>{new Date(props.commit.date).toLocaleString(locale())}</time></Show></dd>
            </dl>
            <p ref={element => { messageViewport = element; }} tabindex={0} aria-label={t("commit.message")} class="min-h-8 cursor-text select-text overflow-y-auto whitespace-pre-wrap break-words text-sm">{message()}</p>
            <Show when={props.commit.parents.length > 1}><p class="text-xs text-muted-foreground">{t("details.first-parent")}</p></Show>
          </div>
          </ResizablePanel>
          <ResizableHandle withHandle aria-label={t("details.resize-files")} />
          <ResizablePanel minSize={0.2} class="flex min-h-0 flex-col overflow-hidden">
          <FileBrowser />

          </ResizablePanel>
        </Resizable></Show>
      </ResizablePanel>
      <ResizableHandle withHandle aria-label={t("details.resize")} />
      <ResizablePanel minSize={0.25} class="min-h-0 min-w-0 overflow-hidden">
        <div class="flex h-full min-h-0 flex-col px-4 pb-4" aria-label={t("details.diff")}>
          <Show when={selectedDirectory()} fallback={<>
          <Show when={opening()}><p role="status" class="pt-4 text-sm text-muted-foreground">{t("details.loading-diff")}</p></Show>
          <Show when={diff()}>{data => <FileDiffView diff={data()} />}</Show>
          <Show when={!selectedFile()}><p class="flex min-h-[var(--panel-header-height)] shrink-0 items-center text-xs text-muted-foreground">{t("details.select-file")}</p></Show>
          </>}>
            <DirectoryDiffView path={selectedDirectory()} files={directoryFiles()} commit={props.commit.hash} stash={props.stash} />
          </Show>
        </div>
      </ResizablePanel>
    </Resizable>
  );
}
