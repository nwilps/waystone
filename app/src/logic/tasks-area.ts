/**
 * The Tasks area (ADR-0038): Waystone's own area for the tasks that belong
 * to none of yours. A task added from the dashboard lands there. It is
 * never one of your areas: never listed with them, never asked a felt
 * score, never given a goal or the focus. Editing a task is the one place it
 * is offered, as "Generic". At a meeting it is scored like any area, Light
 * for good, from its tasks alone, and only when it had some. Pure: no DOM.
 */
import type { Category, Task } from "../data/types.ts";

/** Its fixed ID, the same on every device (migration 9). */
export const TASKS_AREA_ID = "tasks";

export const isTasksArea = (id: string | null | undefined) => id === TASKS_AREA_ID;

/** Your own areas: every category but the Tasks area. */
export const ownAreas = <C extends Pick<Category, "id">>(categories: readonly C[]): C[] => categories.filter((c) => !isTasksArea(c.id));

/**
 * Your areas, and the Tasks area after them only if one of `tasks` is in
 * it: a meeting or report with no generic task leaves it out entirely.
 */
export function withTasksAreaIfUsed<C extends Pick<Category, "id">>(categories: readonly C[], tasks: readonly Pick<Task, "versions">[]): C[] {
  const used = tasks.some((t) => t.versions.some((v) => isTasksArea(v.categoryId)));
  const area = categories.find((c) => isTasksArea(c.id));
  return used && area ? [...ownAreas(categories), area] : ownAreas(categories);
}
