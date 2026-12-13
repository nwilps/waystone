/**
 * Light and dark (docs/design/visual-pass.md): Waystone follows the system's
 * setting unless Settings says Light or Dark. Pure: the page applies it in
 * ui/theme.ts.
 */

/** What Settings offers. "system" follows the computer's own setting. */
export const APPEARANCES = ["system", "light", "dark"] as const;
export type Appearance = (typeof APPEARANCES)[number];
export type Theme = "light" | "dark";

/** A stored value as an appearance: anything unknown or missing is "system". */
export function appearanceOf(value: unknown): Appearance {
  return (APPEARANCES as readonly unknown[]).includes(value) ? (value as Appearance) : "system";
}

/** The theme shown for an appearance, given whether the system is set to dark. */
export function themeFor(appearance: Appearance, systemDark: boolean): Theme {
  if (appearance === "system") return systemDark ? "dark" : "light";
  return appearance;
}
