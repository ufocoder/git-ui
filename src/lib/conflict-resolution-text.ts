import type { LineBlock } from "./conflict-lines.ts";

export type ConflictTextBlock = LineBlock & { ours: string; theirs: string; from: number; to: number };

// Keep original line endings and untouched text, including a missing final newline.
export function conflictTextBlocks(text: string): ConflictTextBlock[] {
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const blocks: ConflictTextBlock[] = [];
  let start = -1, separator = -1, ancestor = -1, offset = 0, from = 0;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].replace(/\r?\n$/, "");
    if (/^<{7,}(?: |$)/.test(line)) { start = index; separator = -1; ancestor = -1; from = offset; }
    else if (start >= 0 && /^\|{7,}(?: |$)/.test(line)) ancestor = index;
    else if (start >= 0 && /^={7,}$/.test(line)) separator = index;
    else if (start >= 0 && separator > start && /^>{7,}(?: |$)/.test(line)) {
      blocks.push({ start, end: index, from, to: offset + lines[index].length,
        ours: lines.slice(start + 1, ancestor > start && ancestor < separator ? ancestor : separator).join(""),
        theirs: lines.slice(separator + 1, index).join("") });
      start = -1;
    }
    offset += lines[index].length;
  }
  return blocks;
}

export function hasConflictMarkers(text: string): boolean {
  return /^(?:<{7,}(?: |$)|={7,}\r?$|>{7,}(?: |$)|\|{7,}(?: |$))/m.test(text);
}

export function resolveTextBlock(text: string, block: ConflictTextBlock, side: "ours" | "theirs" | "both"): string {
  const replacement = side === "both" ? block.ours + block.theirs : block[side];
  return text.slice(0, block.from) + replacement + text.slice(block.to);
}
