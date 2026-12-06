import { Show } from "solid-js";
import { t } from "~/lib/i18n";
import { displayProjectPath } from "~/lib/project-path";
import type { CloneProgress, CloneStage } from "~/lib/clone-progress";

const labels = (): Record<CloneStage, string> => ({
  connecting: t("setup.clone-connecting"), counting: t("setup.clone-counting"), compressing: t("setup.clone-compressing"),
  receiving: t("setup.clone-receiving"), resolving: t("setup.clone-resolving"), checkout: t("setup.clone-checkout"),
});
export default function CloneProgressView(props: { progress?: CloneProgress; cancelled: boolean; folder: string; parent: string }) {
  const label = () => props.cancelled ? t("setup.clone-cancelled") : labels()[props.progress?.stage ?? "connecting"];
  const percent = () => props.progress?.percent;
  const destination = () => displayProjectPath(props.parent).replace(/[\\/]$/, "") + (props.parent.includes("\\") ? "\\" : "/") + props.folder;
  return <section class="space-y-5" aria-label={t("setup.cloning")}>
    <div><p class="break-all font-medium">{props.folder}</p><p class="mt-1 break-all text-xs text-muted-foreground">{destination()}</p></div>
    <div class="space-y-2">
      <div class="flex justify-between gap-4 text-sm"><span role="status" aria-live="polite">{label()}</span><Show when={!props.cancelled && percent() != null}><span class="tabular-nums">{percent()}%</span></Show></div>
      <Show when={!props.cancelled}>
        <div class="h-1 bg-muted" role="progressbar" aria-label={label()} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent() ?? undefined}>
          <Show when={percent() != null}><div class="h-full bg-primary" style={{ width: `${percent()}%` }} /></Show>
        </div>
        <div class="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
          <Show when={props.progress?.current != null && props.progress?.total != null}><span class="tabular-nums">{t("setup.clone-items", { count: props.progress!.current!, total: props.progress!.total! })}</span></Show>
          <Show when={props.progress?.transfer}><span class="tabular-nums">{props.progress?.transfer}</span></Show>
        </div>
      </Show>
    </div>
    <Show when={props.cancelled}><p class="text-sm text-muted-foreground">{t("setup.clone-cancelled-note")}</p></Show>
  </section>;
}
