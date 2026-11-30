import type { GitSettings, GitSettingChange } from "./git-types";

// Preserve inherited values unless the user actually edits a field.
export function setupIdentityChanges(settings: GitSettings, name: string, email: string): GitSettingChange[] {
  return [{ key: "user.name", value: name.trim() }, { key: "user.email", value: email.trim() }]
    .filter(field => field.value !== (settings.values[field.key] ?? settings.effective[field.key] ?? ""))
    .map(field => ({ ...field, value: field.value || null }));
}
