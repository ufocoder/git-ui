export type CloneStage = "connecting" | "counting" | "compressing" | "receiving" | "resolving" | "checkout";
export type CloneProgress = { id: string; stage: CloneStage; percent: number | null; current: number | null; total: number | null; transfer: string | null };
export const CLONE_CANCELLED = "__clone_cancelled__";

export function repositoryFolderName(source: string): string {
  const tail = source.trim().replace(/[?#].*$/, "").replace(/[\\/]+$/, "").split(/[\\/:]/).pop() ?? "";
  let decoded = tail;
  try { decoded = decodeURIComponent(tail); } catch { /* Keep incomplete pasted URLs editable. */ }
  return Array.from(decoded.replace(/\.git$/i, "")).map(character => character.charCodeAt(0) < 32 || /[<>:"/\\|?*]/.test(character) ? "-" : character).join("").replace(/[. ]+$/, "");
}
