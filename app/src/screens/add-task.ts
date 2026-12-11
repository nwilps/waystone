/**
 * Adding a task between meetings (ADR-0011): a title, its area, a priority
 * and an optional due date. It is scored in the quarter it's due, or this one.
 */
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { copyFrom } from "../logic/copy.ts";
import { activeItems } from "../logic/versions.ts";
import { openDialog } from "../ui/dialog.ts";
import { h } from "../ui/dom.ts";
import { taskQuarter } from "./check-in.ts";
import { goalForm } from "./goal-form.ts";

const t = copyFrom("interface/everyday.txt");

export async function addTaskDialog(client: Client, today: Day, onAdded: () => void): Promise<void> {
  const categories = activeItems(await client.listCategories(), today).map((c) => c.item);
  const dialog = openDialog(t("add-task.title"));
  if (categories.length === 0) {
    dialog.body.append(h("p", {}, t("add-task.no-areas")));
    return;
  }
  dialog.body.append(
    goalForm({
      categories,
      choices: ["task"],
      submitText: t("add-task.submit"),
      onCancel: () => dialog.close(),
      onSubmit: async (result) => {
        await client.saveTaskVersion({
          taskId: null,
          addedOn: today,
          title: result.name,
          categoryId: result.categoryId,
          priority: result.priority,
          quarter: taskQuarter(today, result.dueOn ?? null),
          dueOn: result.dueOn ?? null,
          status: "open",
        });
        dialog.close();
        onAdded();
      },
    }),
  );
}
