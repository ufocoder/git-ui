import { invoke, isTauri } from "@tauri-apps/api/core";

const key = "git-ui.setup-completed";
export const setupCompleted = () => isTauri()
  ? invoke<boolean>("setup_completed")
  : Promise.resolve(localStorage.getItem(key) === "1");
export async function completeSetup() {
  if (isTauri()) await invoke("complete_setup");
  else localStorage.setItem(key, "1");
}
export const cloneSetupProject = (url: string, parent: string, name: string) =>
  invoke<string>("clone_setup_project", { url, parent, name });
