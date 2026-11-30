import { For, Show, createEffect, createSignal, on } from "solid-js";
import { open } from "@tauri-apps/plugin-dialog";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "~/components/ui/dialog";
import { TextField, TextFieldInput, TextFieldLabel } from "~/components/ui/text-field";
import { SelectField } from "~/components/ui/select";
import AppearanceSettings from "~/features/settings/appearance-settings";
import ThemePreview from "~/components/sections/theme-preview";
import { themes, theme, saveTheme } from "~/lib/theme-preferences";
import { git, type GitSettings } from "~/lib/git";
import { t } from "~/lib/i18n";
import { setupIdentityChanges } from "~/lib/setup-identity";
import { cloneSetupProject, completeSetup } from "~/lib/setup-preferences";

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
  createEffect(on(step, value => { if (value === 1 && !settings()) void loadIdentity(); }));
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
    if (step() === 0) { setError(""); setStep(1); return; }
    if (!settings()) return;
    setPending(true); setError("");
    try {
      const data = settings()!;
      const changes = setupIdentityChanges(data, name(), email());
      if (changes.length) setSettings(await git.saveSettings("global", changes));
      setStep(2);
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
    setPending(true); setError("");
    try {
      const path = await cloneSetupProject(url(), parent(), folder().trim());
      // A completion-write failure must not make the user repeat a successful clone.
      try { await completeSetup(); } catch { /* The project remains available in recent projects after opening. */ }
      props.onComplete("open", path);
    } catch (failure) { setError(String(failure)); }
    finally { setPending(false); }
  }
  const titles = () => [t("setup.appearance-title"), t("setup.git-title"), t("setup.project-title")];
  const descriptions = () => [t("setup.appearance-description"), t("setup.git-description"), t("setup.project-description")];
  return <Dialog open onOpenChange={value => { if (!value) void finish("home"); }}>
    <DialogContent class="flex h-[min(650px,calc(100dvh_-_2rem))] w-[calc(100%_-_2rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0">
      <DialogHeader class="shrink-0 px-6 pb-5 pt-6 sm:px-8">
        <div class="flex justify-between gap-4 pr-7 text-xs text-muted-foreground"><span>{t("setup.title")}</span><span aria-live="polite">{t("setup.step", { count: step() + 1, total: 3 })}</span></div>
        <DialogTitle class="pt-2 text-xl">{titles()[step()]}</DialogTitle>
        <DialogDescription>{descriptions()[step()]}</DialogDescription>
        <div class="flex gap-1.5 pt-4" aria-hidden="true"><For each={[0, 1, 2]}>{index => <span class={`h-0.5 flex-1 rounded ${index <= step() ? "bg-primary" : "bg-muted"}`} />}</For></div>
      </DialogHeader>
      <div class="min-h-0 flex-1 overflow-y-auto px-6 pb-6 sm:px-8">
        <Show when={step() === 0}><div class="space-y-4">
          <AppearanceSettings pending={pending()} setPending={setPending} />
          <SelectField label={t("theme.title")} value={theme()} disabled={pending()} onChange={saveTheme}
            options={themes.map(item => ({ value: item.id, label: item.id === "default" ? t("theme.light") : item.id === "dark" ? t("theme.dark") : item.name }))} />
          <ThemePreview theme={theme()} dark={themes.find(item => item.id === theme())?.dark ?? false} />
        </div></Show>
        <Show when={step() === 1}><div class="space-y-4">
          <p class="text-xs text-muted-foreground">{t("git-settings.global")}</p>
          <Show when={!settings() && !pending()}><Button variant="outline" onClick={() => void loadIdentity()}>{t("setup.retry")}</Button></Show>
          <TextField value={name()} onChange={setName} disabled={pending() || !settings()}><TextFieldLabel>{t("git-settings.author")}</TextFieldLabel><TextFieldInput autocomplete="name" /></TextField>
          <TextField value={email()} onChange={setEmail} disabled={pending() || !settings()}><TextFieldLabel>{t("git-settings.email")}</TextFieldLabel><TextFieldInput type="email" autocomplete="email" /></TextField>
          <p class="text-xs text-muted-foreground">{t("setup.identity-note")}</p>
        </div></Show>
        <Show when={step() === 2}><Show when={cloning()} fallback={<div class="space-y-3">
          <Button variant="outline" class="h-auto w-full justify-start px-4 py-4" disabled={pending()} onClick={() => void finish("open")}>{t("home.select")}</Button>
          <Button variant="outline" class="h-auto w-full justify-start px-4 py-4" disabled={pending()} onClick={() => { setError(""); setCloning(true); }}>{t("setup.clone")}</Button>
        </div>}>
          <form id="setup-clone" class="space-y-3" onSubmit={event => void clone(event)}>
            <TextField value={url()} onChange={setUrl} disabled={pending()}><TextFieldLabel>{t("setup.clone-url")}</TextFieldLabel><TextFieldInput required autocomplete="off" placeholder="https://github.com/owner/project.git" /></TextField>
            <div class="space-y-1"><p class="text-sm">{t("setup.clone-parent")}</p><Button variant="outline" class="h-auto w-full justify-start whitespace-normal break-all text-left" disabled={pending()} onClick={() => void chooseParent()}>{parent() || t("setup.choose-folder")}</Button></div>
            <TextField value={folder()} onChange={setFolder} disabled={pending()}><TextFieldLabel>{t("setup.clone-folder")}</TextFieldLabel><TextFieldInput required autocomplete="off" /></TextField>
            <p class="text-xs text-muted-foreground">{t("setup.clone-note")}</p>
          </form>
        </Show></Show>
        <Show when={error()}><p role="alert" class="mt-4 whitespace-pre-wrap break-all text-sm text-destructive">{error()}</p></Show>
      </div>
      <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-6 py-4">
        <Button variant="ghost" class={step() === 0 ? "invisible" : ""} disabled={pending() || step() === 0} onClick={() => { setError(""); if (cloning()) setCloning(false); else setStep(step() - 1); }}>{t("setup.back")}</Button>
        <div class="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={pending()} onClick={() => { if (step() < 2) { setError(""); setStep(step() + 1); } else void finish("home"); }}>{step() === 2 ? t("setup.home") : t("setup.skip")}</Button>
          <Show when={step() < 2}><Button disabled={pending() || (step() === 1 && !settings())} onClick={() => void next()}>{pending() ? t("common.loading") : step() === 1 ? t("setup.save-next") : t("setup.next")}</Button></Show>
          <Show when={step() === 2 && cloning()}><Button type="submit" form="setup-clone" disabled={pending() || !parent() || !url().trim() || !folder().trim()}>{pending() ? t("setup.cloning") : t("setup.clone")}</Button></Show>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
