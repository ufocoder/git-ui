import { Show, createEffect, createSignal, onCleanup } from "solid-js";
import { locale, t } from "~/lib/i18n";
import { git, type History, type StashAction } from "~/lib/git";
import { Portal } from "solid-js/web";
import StashSection from "./stash-section";
import CommitFiles from "~/components/sections/commit-files";
import { createStashDetailsCache, stashPresentation } from "./stash-details";

export default function StashWorkspace(props: { listMount?: HTMLDivElement; actionsMount?: HTMLDivElement; history: History; disabled: boolean; onAction: (action: StashAction) => Promise<void> }) {
  const [selected, setSelected] = createSignal("");
  const [actions, setActions] = createSignal<HTMLDivElement>();
  const [counts, setCounts] = createSignal<Record<string, number>>({});
  let disposed = false;
  const cachedDetails = createStashDetailsCache(git.getStashDetails);
  onCleanup(() => { disposed = true; cachedDetails.dispose(); });
  async function loadDetails(id: string) {
    const details = await cachedDetails(id);
    if (!disposed) setCounts(current => ({ ...current, [id]: new Set(details.files.map(file => file.path)).size }));
    return details;
  }
  createEffect(() => {
    if (!props.history.stashes.some(entry => entry.id === selected())) setSelected(props.history.stashes[0]?.id ?? "");
  });
  const entry = () => props.history.stashes.find(item => item.id === selected());
  return <>
    <Show when={props.listMount}><Portal mount={props.listMount}>
      <StashSection actionsMount={actions() ?? props.actionsMount} fileCounts={counts()} onVisible={id => void loadDetails(id).catch(() => {})}
        history={props.history} selected={selected()} onSelect={saved => setSelected(saved.id)} disabled={props.disabled} onAction={props.onAction} />
    </Portal></Show>
    <div class="flex h-full min-h-0 flex-col">
      <Show when={entry()} fallback={<p class="p-6 text-sm text-muted-foreground">{t("stash.empty")}</p>}>{saved => <>
        <header class="shrink-0 space-y-3 border-b px-4 py-4">
          <h2 class="break-words text-base font-medium">{stashPresentation(saved().message).title}</h2>
          <p class="flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>{saved().reference}</span><span>·</span><span>{stashPresentation(saved().message).branch ?? t("stash.unknown-branch")}</span><span>·</span>
            <time dateTime={saved().date}>{new Date(saved().date).toLocaleString(locale())}</time><Show when={counts()[saved().id] !== undefined}><span>·</span><span>{t("stash.file-count", { count: counts()[saved().id] })}</span></Show>
          </p>
          <div ref={setActions} />
          <p class="text-xs text-muted-foreground">{t("stash.actions-hint")}</p>
        </header>
        <div class="min-h-0 flex-1"><CommitFiles stash loadStashDetails={loadDetails} commit={{ hash: saved().id, subject: saved().message, author: saved().reference, date: saved().date, parents: [], refs: [] }} disabled={props.disabled} /></div>
      </>}</Show>
    </div>
  </>;
}
