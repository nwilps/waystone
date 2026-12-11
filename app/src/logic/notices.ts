/**
 * Quiet notices: things worth saying once, in plain words, that never stop
 * anything (no toasts). Pure: no DOM.
 */
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/everyday.txt");

/** What the dashboard and Settings say when the automatic backup failed (ADR-0014). */
export function backupWords(problem: string): string {
  return t("notices.backup-failed", { problem });
}
