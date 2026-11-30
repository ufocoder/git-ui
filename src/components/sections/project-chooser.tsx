import WelcomeBackground from "./welcome-background";
import { displayProjectPath } from "~/lib/project-path";
import { t } from "~/lib/i18n";
import gitForkIcon from "~/assets/logo.svg";
import { For, Show, type JSX } from "solid-js";
import { Button } from "~/components/ui/button";

type ProjectChooserProps = {
  setupNeeded: boolean;
  onSetup: () => void;
  onSkipSetup: () => void;
  ready: boolean;
  requirement: JSX.Element;
  busy: boolean;
  choosingProject: boolean;
  recentProjects: string[];
  onSelectProject: () => void;
  onOpenRecent: (path: string) => void;
};
export default function ProjectChooser(props: ProjectChooserProps) {
  return (
    <>
    <WelcomeBackground />
    <div class="relative z-10 mx-auto w-full max-w-2xl space-y-8">
      <section class="flex flex-col items-center text-center" aria-labelledby="welcome-title">
        <h1 id="welcome-title" class="text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
          <span class="mb-3 flex items-center justify-center gap-3">
            <img src={gitForkIcon} width="48" height="48" class="size-10 shrink-0 sm:size-12" alt="" />
            <span>{t("home.name")}</span>
          </span>
          <span class="text-muted-foreground">{t("home.tagline")}</span>
        </h1>
        <Show when={props.ready} fallback={props.requirement}>
        <p class="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
          {t("home.features")}<br class="hidden sm:block" /> {t("home.description")}
        </p>
        <Show when={!props.setupNeeded}><Button size="lg" class="mt-6 h-12 gap-3 rounded-lg px-6" onClick={props.onSelectProject} disabled={props.busy} aria-busy={props.busy}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 17V6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v2" />
            <path d="M5 11h16a1 1 0 0 1 1 1.3l-2 6A2.5 2.5 0 0 1 17.6 20H5a2 2 0 0 1-2-2l1-6a1 1 0 0 1 1-1Z" />
          </svg>
          <span aria-hidden="true" class="h-6 w-px shrink-0 bg-current opacity-30" />
          {props.choosingProject ? t("init.opening") : t("home.select")}
        </Button></Show>
        </Show>
      </section>
      <Show when={props.ready && props.setupNeeded}>
        <section class="mx-auto max-w-lg space-y-4 text-center" aria-label={t("setup.title")}>
          <p class="text-sm leading-relaxed text-muted-foreground">{t("setup.welcome-description")}</p>
          <div class="flex flex-wrap justify-center gap-3">
            <Button disabled={props.busy} onClick={props.onSetup}>{t("setup.start")}</Button>
            <Button variant="ghost" disabled={props.busy} onClick={props.onSkipSetup}>{t("setup.skip")}</Button>
          </div>
        </section>
      </Show>
      <Show when={props.ready && !props.setupNeeded && props.recentProjects.length > 0}>
      <section aria-labelledby="recent-projects-title" class="mx-auto w-full max-w-lg">
        <div class="mb-2 flex items-center gap-3 px-3">
          <h2 id="recent-projects-title" class="shrink-0 text-xs font-medium text-muted-foreground">{t("home.recent")}</h2>
          <div class="h-px flex-1 bg-muted-foreground/30" aria-hidden="true" />
        </div>
          <ul class="max-h-60 space-y-1 overflow-y-auto">
            <For each={props.recentProjects.slice(0, 3)}>{path =>
              <li>
                <Button variant="ghost" class="group h-auto w-full justify-start gap-3 rounded-lg px-3 py-2.5 text-left" disabled={props.busy}
                  onClick={() => void props.onOpenRecent(path)}>
                  <span class="flex size-9 shrink-0 items-center justify-center rounded-lg border border-muted-foreground/30 bg-muted text-muted-foreground"><FolderIcon /></span>
                  <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span class="truncate text-sm font-medium">{path.split(/[\\/]/).filter(Boolean).pop() ?? path}</span>
                    <span class="truncate text-xs font-normal text-muted-foreground">{displayProjectPath(path)}</span>
                  </span>
                  <span aria-hidden="true" class="text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">→</span>
                </Button>
              </li>
            }</For>
          </ul>
      </section>
      </Show>
    </div>
    </>
  );
}

function FolderIcon() {
  return <svg aria-hidden="true" class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
  </svg>;
}
