/**
 * Adding a Signal between meetings (ADR-0009), from the Signals panel's plus:
 * the goal form with only its Signal choice, as Settings has it, rated from
 * today.
 */
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { copyFrom } from "../logic/copy.ts";
import { openDialog } from "../ui/dialog.ts";
import { goalForm } from "./goal-form.ts";

const t = copyFrom("interface/everyday.txt");

export function addSignalDialog(client: Client, today: Day, onAdded: () => void): void {
  const dialog = openDialog(t("add-signal.title"));
  dialog.body.append(
    goalForm({
      categories: [],
      choices: ["signal"],
      showMeaning: true,
      submitText: t("add-signal.submit"),
      onCancel: () => dialog.close(),
      onSubmit: async (result) => {
        await client.saveSignalVersion({ signalId: null, name: result.name, effectiveOn: today });
        // Adding one answers the first check-in's offer (ADR-0026): it isn't made again.
        await client.setSignalsOffered(true);
        dialog.close();
        onAdded();
      },
    }),
  );
}
