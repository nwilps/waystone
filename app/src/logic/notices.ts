/**
 * Quiet notices: things worth saying once, in plain words, that never stop
 * anything (no toasts). Pure: no DOM.
 */

/** What the dashboard and Settings say when the automatic backup failed (ADR-0014). */
export function backupWords(problem: string): string {
  return `Today's automatic backup couldn't be made. ${problem} Your data is still saved; Waystone tries again next time it opens.`;
}
