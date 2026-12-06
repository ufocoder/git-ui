import { listen } from "@tauri-apps/api/event";
import type { CloneProgress } from "./clone-progress";
import { invoke, isTauri } from "@tauri-apps/api/core";

const key = "git-ui.setup-completed";
export const setupCompleted = () => isTauri()
  ? invoke<boolean>("setup_completed")
  : Promise.resolve(localStorage.getItem(key) === "1");
export async function completeSetup() {
  if (isTauri()) await invoke("complete_setup");
  else localStorage.setItem(key, "1");
}
export const cloneSetupProject = (id: string, url: string, parent: string, name: string) =>
  invoke<string>("clone_setup_project", { id, url, parent, name });
export const cancelSetupClone = (id: string) => invoke<void>("cancel_setup_clone", { id });
export const watchCloneProgress = (receive: (progress: CloneProgress) => void) =>
  listen<CloneProgress>("setup-clone-progress", event => receive(event.payload));
