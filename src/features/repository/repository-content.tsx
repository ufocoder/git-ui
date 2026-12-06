import type { CommitFlowState, CommitRequest } from "~/features/changes/commit-flow";
import FileActionsProvider from "~/components/sections/file-actions-provider";
import { LayoutScope, readPanelSizes, validPanelSizes } from "~/lib/layout-preferences";
import { t } from "~/lib/i18n";
import { Match, Show, Suspense, Switch, createEffect, createSignal, lazy } from "solid-js";
import { Resizable, ResizablePanel, ResizableHandle } from "~/components/ui/resizable";
import type { History, HistoryScope, RepositoryMode, StashAction } from "~/lib/git";
import { createCommitDraft, createConflictDraft, createHistorySearch } from "~/lib/repository-drafts";
const StashWorkspace = lazy(() => import("~/features/stash/stash-workspace"));
const ConflictResolution = lazy(() => import("~/features/conflicts/conflict-resolution"));
const CommitTable = lazy(() => import("~/features/history/commit-table"));
import { Button } from "~/components/ui/button";
import WorktreeCommit from "~/features/changes/worktree-commit";
import TerminalPanel from "~/components/sections/terminal-panel";

type RepositoryContentProps = {
  stashListMount?: HTMLDivElement;
  stashActionsMount?: HTMLDivElement;
  onSubmitCommit: (request: CommitRequest) => Promise<History>;
  commitPhase: CommitFlowState["kind"];
  onStash: (action: StashAction) => Promise<void>;
  mode: RepositoryMode;
  onModeChange: (mode: RepositoryMode) => void;
  scope: HistoryScope;
  historyBranch: string;
  onHistoryBranchChange: (branch: string) => void;
  history: History;
  disabled: boolean;
  terminalOpen: boolean;
  onRefresh: () => Promise<void>;
  onDiscard: (path: string) => void;
  onHistoryChange: (history: History) => void;
  onBusyChange: (busy: boolean) => void;
};
export default function RepositoryContent(props: RepositoryContentProps) {
  const [review, setReview] = createSignal(false);
  createEffect(() => setReview(!props.history.conflicts.length));
  const commitDraft = createCommitDraft();
  const conflictDraft = createConflictDraft();
  const historySearch = createHistorySearch();
  const [terminalSizes, setTerminalSizes] = createSignal(readPanelSizes(props.history.path, "workspace.terminal", [0.75, 0.25]));
  const sizes = () => props.terminalOpen ? terminalSizes() : [1, 0];
  return <FileActionsProvider onDiscard={props.onDiscard} history={props.history} disabled={props.disabled} onBusyChange={props.onBusyChange} onHistoryChange={props.onHistoryChange} onHistory={path => {
    historySearch.jumpRef[1]("");
    historySearch.filter[1]({ text: "", sha: "", author: "", file: path });
    historySearch.open[1](true); props.onModeChange("history");
  }}><LayoutScope.Provider value={() => props.history.path}><div class="flex h-full min-h-0 flex-col">
    <div class="min-h-0 flex-1">
    <Resizable layoutId="workspace.terminal" initialSizes={[0.75, 0.25]} orientation="vertical" sizes={sizes()} onSizesChange={next => {
    if (props.terminalOpen && validPanelSizes(next, 2)) setTerminalSizes(next);
  }} class="min-h-0 min-w-0">
    <ResizablePanel minSize={0.3} class="min-h-0 min-w-0 overflow-hidden">
      <Suspense fallback={<p role="status" class="p-4 text-sm text-muted-foreground">{t("common.loading")}</p>}>
        <Switch>
          <Match when={props.mode === "history"}>
            <CommitTable branch={props.historyBranch} onBranchChange={props.onHistoryBranchChange} search={historySearch} scope={props.scope} history={props.history} disabled={props.disabled} onHistoryChange={props.onHistoryChange} onBusyChange={props.onBusyChange} />
          </Match>
          <Match when={props.mode === "commit"}>
            <WorktreeCommit onSubmitCommit={props.onSubmitCommit} commitPhase={props.commitPhase} draft={commitDraft} history={props.history} disabled={props.disabled} onBusyChange={props.onBusyChange} onCommitted={props.onHistoryChange} onCommitCreated={() => props.onModeChange("history")} />
          </Match>
          <Match when={props.mode === "conflicts"}>
            <div class="flex h-full min-h-0 flex-col">
              <div class="flex shrink-0 gap-1 border-b px-4 py-1">
                <Button size="sm" variant={review() ? "ghost" : "secondary"} onClick={() => setReview(false)}>{t("conflict.resolve-tab")} · {props.history.conflicts.length}</Button>
                <Button size="sm" variant={review() ? "secondary" : "ghost"} onClick={() => setReview(true)}>{t("conflict.review")}</Button>
              </div>
              <div class="min-h-0 flex-1"><Show when={review()} fallback={<ConflictResolution draft={conflictDraft} history={props.history} disabled={props.disabled} onHistoryChange={props.onHistoryChange} onBusyChange={props.onBusyChange} onRefresh={props.onRefresh} onCreateCommit={() => props.onModeChange("commit")} />}>
                <WorktreeCommit onSubmitCommit={props.onSubmitCommit} commitPhase={props.commitPhase} draft={commitDraft} history={props.history} disabled={props.disabled} onBusyChange={props.onBusyChange} onCommitted={props.onHistoryChange} />
              </Show></div>
            </div>
          </Match>
          <Match when={props.mode === "stash"}>
            <StashWorkspace listMount={props.stashListMount} actionsMount={props.stashActionsMount} history={props.history} disabled={props.disabled} onAction={props.onStash} />
          </Match>
        </Switch>
      </Suspense>
    </ResizablePanel>
    <ResizableHandle withHandle class={props.terminalOpen ? "" : "hidden"} aria-label={t("terminal.resize")} />
    <ResizablePanel minSize={props.terminalOpen ? 0.12 : 0} maxSize={0.6} class="min-h-0 min-w-0 overflow-hidden" id="repository-terminal" aria-hidden={!props.terminalOpen}>
      <Show when={props.terminalOpen}><TerminalPanel busy={props.disabled} /></Show>
    </ResizablePanel>
  </Resizable>
    </div>
  </div></LayoutScope.Provider></FileActionsProvider>;
}
