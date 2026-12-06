import { Show, createSignal } from "solid-js";
import { t } from "~/lib/i18n";
import type { CommitOperation, History } from "~/lib/git";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";

export default function CommitOperationBar(props: { history: History; disabled: boolean; onShowConflicts?: () => void; onExecute: (head: string, branch: string, action: CommitOperation) => Promise<void> }) {
  const [confirmation, setConfirmation] = createSignal<{ kind: "abort" | "skip"; head: string; branch: string }>();
  const [pending, setPending] = createSignal(false);
  async function execute(head: string, branch: string, action: CommitOperation) {
    if (props.disabled || pending()) return;
    setPending(true);
    try { await props.onExecute(head, branch, action); }
    catch { /* The terminal displays operation errors. */ }
    finally { setPending(false); setConfirmation(undefined); }
  }
  function confirm(kind: "abort" | "skip") { setConfirmation({ kind, head: props.history.tip, branch: props.history.current_branch }); }
  const kind = () => props.history.operation?.kind ?? "merge";
  const cancelLabel = () => ({ "merge": () => t("operation.cancel-merge"), "rebase": () => t("operation.cancel-rebase"), "cherry-pick": () => t("operation.cancel-cherry-pick"), "revert": () => t("operation.cancel-revert") })[kind()]();
  const finishLabel = () => ({ "merge": () => t("operation.finish-merge"), "rebase": () => t("operation.finish-rebase"), "cherry-pick": () => t("operation.finish-cherry-pick"), "revert": () => t("operation.finish-revert") })[kind()]();
  return <>
    <Show when={props.history.operation}>{operation => <section class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2" aria-label={t("operation.title")}>
      <div class="min-w-0 space-y-1">
        <p class="text-sm font-medium">{({ "merge": () => t("operation.active-merge"), "rebase": () => t("operation.active-rebase"), "cherry-pick": () => t("operation.active-cherry-pick"), "revert": () => t("operation.active-revert") })[operation().kind]()}</p>
        <p class="text-xs text-muted-foreground">{operation().conflicts ? t("operation.conflicts", { count: operation().conflicts }) : (operation().staged || operation().kind === "merge") ? t("operation.ready") : t("operation.empty")}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <Show when={operation().conflicts > 0 && props.onShowConflicts}><Button size="sm" variant="secondary" disabled={props.disabled || pending()} onClick={props.onShowConflicts}>{t("conflict.title")}</Button></Show>
        <Button size="sm" variant="ghost" class="text-destructive hover:text-destructive" disabled={props.disabled || pending()} onClick={() => confirm("abort")}>{cancelLabel()}…</Button>
        <Show when={operation().kind !== "merge" && !operation().conflicts && !operation().staged}>
          <Button size="sm" variant="outline" disabled={props.disabled || pending()} onClick={() => confirm("skip")}>{t("operation.skip")}</Button>
        </Show>
        <Button size="sm" title={operation().conflicts ? t("operation.conflicts", { count: operation().conflicts }) : undefined} disabled={props.disabled || pending() || Boolean(operation().conflicts) || (!operation().staged && operation().kind !== "merge")}
          onClick={() => void execute(props.history.tip, props.history.current_branch, { kind: "continue" })}>{finishLabel()}</Button>
      </div>
    </section>}</Show>
    <Dialog open={Boolean(confirmation())} onOpenChange={open => { if (!open && !pending()) setConfirmation(undefined); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{confirmation()?.kind === "abort" ? cancelLabel() : t("operation.skip")}</DialogTitle>
          <DialogDescription>{confirmation()?.kind === "abort" ? t("operation.abort-description") : t("operation.skip-description")}</DialogDescription></DialogHeader>
        <DialogFooter class="gap-2">
          <Button variant="outline" disabled={pending()} onClick={() => setConfirmation(undefined)}>{t("operation.keep-resolving")}</Button>
          <Button variant="destructive" disabled={pending()} onClick={() => { const action = confirmation(); if (action) void execute(action.head, action.branch, { kind: action.kind, confirmed: true }); }}>{confirmation()?.kind === "abort" ? cancelLabel() : t("operation.skip")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
