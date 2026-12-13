/**
 * Applies light or dark (logic/theme.ts) as `data-theme` on the root, where
 * tokens.css picks its colours. The appearance is kept in Settings; a copy
 * kept here lets the window open in the right colours before the data is
 * read. "System" follows the computer's setting as it changes.
 */
import { appearanceOf, themeFor, type Appearance } from "../logic/theme.ts";

const STORED = "waystone-appearance";
let current: Appearance = "system";
let watching = false;

const systemDark = () => window.matchMedia?.("(prefers-color-scheme: dark)") ?? null;

export function applyAppearance(appearance: Appearance): void {
  current = appearance;
  try {
    localStorage.setItem(STORED, appearance);
  } catch {
    // Only a copy: Settings holds the real one.
  }
  document.documentElement.dataset.theme = themeFor(appearance, systemDark()?.matches ?? false);
  if (!watching) {
    watching = true;
    systemDark()?.addEventListener?.("change", () => applyAppearance(current));
  }
}

/** Before anything is drawn: the appearance last seen. */
export function startTheme(): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORED);
  } catch {
    stored = null;
  }
  applyAppearance(appearanceOf(stored));
}
