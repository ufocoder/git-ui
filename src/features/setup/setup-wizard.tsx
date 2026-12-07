import { Show, createEffect, createSignal, on, onCleanup } from "solid-js";
import { open } from "@tauri-apps/plugin-dialog";
import { SectionIcon } from "~/components/ui/repository-icons";
import { Button } from "~/components/ui/button";
import { TextField, TextFieldInput, TextFieldLabel } from "~/components/ui/text-field";
import AppearanceSettings from "~/features/settings/appearance-settings";
import { ThemeGallery } from "~/features/settings/theme-settings";
import { theme, saveTheme } from "~/lib/theme-preferences";
import { git, type GitSettings } from "~/lib/git";
import { t } from "~/lib/i18n";
import { setupIdentityChanges } from "~/lib/setup-identity";
import { CLONE_CANCELLED, repositoryFolderName, type CloneProgress } from "~/lib/clone-progress";
import CloneProgressView from "./clone-progress-view";
import { cancelSetupClone, cloneSetupProject, completeSetup, watchCloneProgress } from "~/lib/setup-preferences";

export default function SetupWizard(props: { onComplete: (action: "home" | "open", path?: string) => void }) {
  const [step, setStep] = createSignal(0);
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal("");
  const [settings, setSettings] = createSignal<GitSettings>();
  const [name, setName] = createSignal("");
  const [email, setEmail] = createSignal("");
  const [cloning, setCloning] = createSignal(false);
  const [url, setUrl] = createSignal("");
  const [parent, setParent] = createSignal("");
  const [folder, setFolder] = createSignal("");
  const [folderEdited, setFolderEdited] = createSignal(false);
  const [cloneId, setCloneId] = createSignal("");
  const [progress, setProgress] = createSignal<CloneProgress>();
  const [cancelling, setCancelling] = createSignal(false);
  const [cancelled, setCancelled] = createSignal(false);
  let disposed = false;
  let unlistenProgress: (() => void) | undefined;
  function stopProgressListener() {
    const stop = unlistenProgress; unlistenProgress = undefined; stop?.();
  }
  onCleanup(() => {
    disposed = true; stopProgressListener();
    if (cloneId()) void cancelSetupClone(cloneId()).catch(() => {});
  });
  function changeUrl(value: string) {
    setUrl(value);
    if (!folderEdited()) setFolder(repositoryFolderName(value));
  }
  async function cancelClone() {
    if (!cloneId() || !progress() || cancelling()) return;
    setCancelling(true);
    try { await cancelSetupClone(cloneId()); }
    catch (failure) { setError(String(failure)); setCancelling(false); }
  }
  createEffect(on(step, value => { if (value === 2 && !settings()) void loadIdentity(); }));
  async function loadIdentity() {
    setPending(true); setError("");
    try {
      const data = await git.getSettings("global");
      setSettings(data); setName(data.values["user.name"] ?? data.effective["user.name"] ?? "");
      setEmail(data.values["user.email"] ?? data.effective["user.email"] ?? "");
    } catch (failure) { setError(String(failure)); }
    finally { setPending(false); }
  }
  async function next() {
    if (pending()) return;
    if (step() < 2) { setError(""); setStep(step() + 1); return; }
    if (!settings()) return;
    setPending(true); setError("");
    try {
      const data = settings()!;
      const changes = setupIdentityChanges(data, name(), email());
      if (changes.length) setSettings(await git.saveSettings("global", changes));
      setStep(3);
    } catch (failure) { setError(String(failure)); }
    finally { setPending(false); }
  }
  async function finish(action: "home" | "open") {
    if (pending()) return;
    setPending(true); setError("");
    try { await completeSetup(); props.onComplete(action); }
    catch (failure) { setError(String(failure)); }
    finally { setPending(false); }
  }
  async function chooseParent() {
    setPending(true); setError("");
    try { const selected = await open({ directory: true, multiple: false, title: t("setup.clone-parent") }); if (selected) setParent(selected); }
    catch (failure) { setError(String(failure)); }
    finally { setPending(false); }
  }
  async function clone(event: SubmitEvent) {
    event.preventDefault();
    if (pending()) return;
    const id = crypto.randomUUID();
    setPending(true); setError(""); setCancelled(false); setProgress(undefined); setCloneId(id);
    try {
      const stop = await watchCloneProgress(value => { if (!disposed && value.id === cloneId()) setProgress(value); });
      if (disposed) { stop(); return; }
      unlistenProgress = stop;
      const path = await cloneSetupProject(id, url(), parent(), folder().trim());
      if (disposed) return;
      // A completion-write failure must not make the user repeat a successful clone.
      try { await completeSetup(); } catch { /* Opening the project also stores it in recent projects. */ }
      if (!disposed) props.onComplete("open", path);
    } catch (failure) {
      if (!disposed) {
        if (String(failure) === CLONE_CANCELLED) setCancelled(true);
        else setError(String(failure));
      }
    } finally {
      stopProgressListener();
      if (!disposed) { setCloneId(""); setPending(false); setCancelling(false); }
    }
  }
  const titles = () => [t("setup.appearance-title"), t("theme.title"), t("setup.git-title"), t("setup.project-title")];
  const descriptions = () => [t("setup.appearance-description"), t("setup.theme-description"), t("setup.git-description"), t("setup.project-description")];
  return <main class="flex h-dvh w-full flex-col overflow-hidden bg-background" aria-labelledby="setup-heading">
      <header class="mx-auto w-full max-w-3xl shrink-0 space-y-2 px-6 pb-6 pt-10 sm:px-8">
        <div class="flex justify-between gap-4 text-xs text-muted-foreground"><span>{t("setup.title")}</span><span aria-live="polite">{t("setup.step", { count: step() + 1, total: 4 })}</span></div>
        <h1 id="setup-heading" class="pt-2 text-2xl font-medium">{titles()[step()]}</h1>
        <p class="text-sm text-muted-foreground">{descriptions()[step()]}</p>
        <div class="pt-4">
          <div class="h-0.5 w-full bg-muted" role="progressbar" aria-label={t("setup.title")} aria-valuemin={0} aria-valuemax={4} aria-valuenow={step() + 1} aria-valuetext={t("setup.step", { count: step() + 1, total: 4 })}>
            <div class="h-full bg-primary" style={{ width: `${(step() + 1) * 25}%` }} />
          </div>
        </div>
      </header>
      <div class="min-h-0 flex-1 overflow-y-auto"><div class="mx-auto w-full max-w-3xl px-6 pb-8 sm:px-8">
        <Show when={step() === 0}><div class="space-y-4">
          <AppearanceSettings pending={pending()} setPending={setPending} />

        </div></Show>
        <Show when={step() === 1}><ThemeGallery draft={theme()} select={saveTheme} name="setup-color-theme" /></Show>
        <Show when={step() === 2}><div class="space-y-4">
          <p class="text-xs text-muted-foreground">{t("git-settings.global")}</p>
          <Show when={!settings() && !pending()}><Button variant="outline" onClick={() => void loadIdentity()}>{t("setup.retry")}</Button></Show>
          <TextField value={name()} onChange={setName} disabled={pending() || !settings()}><TextFieldLabel>{t("git-settings.author")}</TextFieldLabel><TextFieldInput id="setup-author-name" autocomplete="name" /></TextField>
          <TextField value={email()} onChange={setEmail} disabled={pending() || !settings()}><TextFieldLabel>{t("git-settings.email")}</TextFieldLabel><TextFieldInput id="setup-author-email" type="email" autocomplete="email" /></TextField>
          <p class="text-xs text-muted-foreground">{t("setup.identity-note")}</p>
        </div></Show>
        <Show when={step() === 3}><Show when={cloning()} fallback={<div class="space-y-3">
          <Button variant="outline" class="h-auto w-full justify-start gap-4 whitespace-normal p-4 text-left" disabled={pending()} onClick={() => void finish("open")}>
            <span class="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17V6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v2M5 11h16l-3 9H3Z" /></svg></span>
            <span class="min-w-0 flex-1"><span class="block">{t("setup.open-folder")}</span><span class="mt-1 block text-xs font-normal text-muted-foreground">{t("setup.open-description")}</span></span><span aria-hidden="true" class="text-muted-foreground">→</span>
          </Button>
          <Button variant="outline" class="h-auto w-full justify-start gap-4 whitespace-normal p-4 text-left" disabled={pending()} onClick={() => { setError(""); setCloning(true); }}>
            <span class="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><SectionIcon name="branches" /></span>
            <span class="min-w-0 flex-1"><span class="block">{t("setup.clone")}</span><span class="mt-1 block text-xs font-normal text-muted-foreground">{t("setup.clone-description")}</span></span><span aria-hidden="true" class="text-muted-foreground">→</span>
          </Button>
          <p class="pt-2 text-xs text-muted-foreground">{t("setup.project-later")}</p>
        </div>}>
          <Show when={cloneId() || cancelled()} fallback={<form id="setup-clone" class="space-y-3" onSubmit={event => void clone(event)}>
            <TextField value={url()} onChange={changeUrl} disabled={pending()}><TextFieldLabel>{t("setup.clone-url")}</TextFieldLabel><TextFieldInput id="setup-clone-url" required autocomplete="off" placeholder="https://github.com/owner/project.git" /></TextField>
            <div class="space-y-1"><p class="text-sm">{t("setup.clone-parent")}</p><Button variant="outline" class="h-auto w-full justify-start whitespace-normal break-all text-left" disabled={pending()} onClick={() => void chooseParent()}>{parent() || t("setup.choose-folder")}</Button></div>
            <TextField value={folder()} onChange={value => { setFolderEdited(true); setFolder(value); }} disabled={pending()}><TextFieldLabel>{t("setup.clone-folder")}</TextFieldLabel><TextFieldInput id="setup-clone-folder" required autocomplete="off" /></TextField>
            <p class="text-xs text-muted-foreground">{folderEdited() ? t("setup.folder-custom") : t("setup.folder-auto")}</p>
            <p class="text-xs text-muted-foreground">{t("setup.clone-note")}</p>
          </form>}>
            <CloneProgressView progress={progress()} cancelled={cancelled()} folder={folder()} parent={parent()} />
          </Show>
        </Show></Show>
        <Show when={error()}><p role="alert" class="mt-4 whitespace-pre-wrap break-all text-sm text-destructive">{error()}</p></Show>
      </div></div>
      <footer class="shrink-0 border-t bg-muted/30"><div class="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 px-6 py-4 sm:px-8">
        <Button variant="ghost" class={step() === 0 ? "invisible" : ""} disabled={pending() || step() === 0} onClick={() => { setError(""); if (cancelled()) { setCancelled(false); setProgress(undefined); } else if (cloning()) setCloning(false); else setStep(step() - 1); }}>{t("setup.back")}</Button>
        <div class="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={pending()} onClick={() => { if (step() < 3) { setError(""); setStep(step() + 1); } else void finish("home"); }}>{step() === 3 ? t("setup.home") : t("setup.skip")}</Button>
          <Show when={step() < 3}><Button disabled={pending() || (step() === 2 && !settings())} onClick={() => void next()}>{pending() ? t("common.loading") : step() === 2 ? t("setup.save-next") : t("setup.next")}</Button></Show>
          <Show when={cloneId()}><Button variant="outline" disabled={!progress() || cancelling()} onClick={() => void cancelClone()}>{cancelling() ? t("setup.clone-cancelling") : t("common.cancel")}</Button></Show>
          <Show when={step() === 3 && cloning() && !cloneId() && !cancelled()}><Button type="submit" form="setup-clone" disabled={pending() || !parent() || !url().trim() || !folder().trim()}>{pending() ? t("setup.cloning") : t("setup.clone")}</Button></Show>
        </div>
      </div></footer>
  </main>;
}
