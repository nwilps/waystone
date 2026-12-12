/**
 * The onboarding's two optional screens after the focus (ADR-0028). "Order
 * what matters": each goal in High, Medium or Low, every one Medium until
 * moved, by dragging or with a goal's own buttons. "Elevate a goal": at
 * most one goal that also counts toward the overall score directly
 * (ADR-0006). Both end up where they always did: a goal's priority and its
 * elevated flag, in a new goal version. Pure: no DOM.
 */
import type { Priority } from "../data/types.ts";

/** The three groups, most first. */
export const PRIORITY_ORDER: readonly Priority[] = ["High", "Medium", "Low"];

/** Goals in their groups, each group in the order given. */
export function byPriority<G extends { readonly priority: Priority }>(goals: readonly G[]): Record<Priority, G[]> {
  const out: Record<Priority, G[]> = { High: [], Medium: [], Low: [] };
  for (const g of goals) out[g.priority].push(g);
  return out;
}

/** The group one step up ("up") or down from `priority`; null at either end. */
export function shifted(priority: Priority, direction: "up" | "down"): Priority | null {
  const at = PRIORITY_ORDER.indexOf(priority) + (direction === "up" ? -1 : 1);
  return PRIORITY_ORDER[at] ?? null;
}

/**
 * The changes that leave `chosen` the only elevated goal, or none when it
 * is null: every goal whose flag differs from what it should be.
 */
export function elevationChanges<G extends { readonly id: string; readonly elevated: boolean }>(goals: readonly G[], chosen: string | null): { readonly goal: G; readonly elevated: boolean }[] {
  return goals.flatMap((goal) => {
    const elevated = goal.id === chosen;
    return goal.elevated === elevated ? [] : [{ goal, elevated }];
  });
}

/** The one goal elevated, if any; with more than one (set before this screen existed), the first. */
export function elevatedOf<G extends { readonly id: string; readonly elevated: boolean }>(goals: readonly G[]): string | null {
  return goals.find((g) => g.elevated)?.id ?? null;
}
