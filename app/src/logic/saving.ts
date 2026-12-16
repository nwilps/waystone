/**
 * Everything still waiting to be saved, so nothing typed is lost when the
 * window closes or an update restarts Waystone (ADR-0014, ADR-0034).
 *
 * Text is saved after a short pause in typing and when its field is left
 * (`autosave` in `ui/dom.ts`), and a meeting's step saves the rest of its
 * fields when it is left (`stepper.ts`). Closing the window leaves neither: so
 * each registers here while it holds something unsaved, and `saveEverything`
 * runs them all. `main.ts` holds the window's close until it has; the updater
 * runs it before installing.
 */

const waiting = new Set<() => Promise<unknown>>();

/** Keep `save` until `forget` is called: it runs on every `saveEverything`. */
export function keepUntilSaved(save: () => Promise<unknown>): () => void {
  waiting.add(save);
  return () => void waiting.delete(save);
}

/**
 * Runs every save still waiting, together. Resolves once all have answered;
 * a save that fails does not stop the others. Answers how many failed.
 */
export async function saveEverything(): Promise<number> {
  const results = await Promise.allSettled([...waiting].map((save) => save()));
  return results.filter((r) => r.status === "rejected").length;
}

/**
 * The same, but never longer than `limit` milliseconds: a window must
 * still close if a save never answers. True when every save answered in time
 * and none failed.
 */
export async function saveEverythingWithin(limit: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((resolve) => (timer = setTimeout(() => resolve(false), limit)));
  try {
    return await Promise.race([saveEverything().then((failed) => failed === 0), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** How long a closing window waits for its saves, at most. */
export const CLOSE_WAIT = 3000;

/** The window, as far as closing goes: Tauri's `getCurrentWindow()`, or a stand-in in the tests. */
export interface Closable {
  /** Tauri runs `handler`, waits for it, then closes the window. */
  readonly onCloseRequested: (handler: () => Promise<void>) => Promise<unknown>;
}

/** Holds every close of `window` until what is waiting is saved, or `CLOSE_WAIT` has passed. */
export function saveBeforeClosing(window: Closable): Promise<unknown> {
  return window.onCloseRequested(async () => {
    await saveEverythingWithin(CLOSE_WAIT);
  });
}
