/**
 * The Past view (ADR-0015): earlier quarters and years, their scores and
 * reports. A stub until the quarterly meeting exists: the current quarter
 * stays hidden until its meeting (ADR-0010), so there is nothing to show yet.
 */
import type { Client } from "../data/client.ts";
import { openDialog } from "../ui/dialog.ts";
import { fill, h } from "../ui/dom.ts";

export async function pastDialog(client: Client): Promise<void> {
  const dialog = openDialog("Past");
  const onboarding = await client.getOnboarding();
  const finished = onboarding.meeting?.finishedAt;
  fill(
    dialog.body,
    h("p", {}, "Earlier quarters, their scores and their reports will be here after your first quarterly meeting."),
    finished ? h("p", { class: "quiet" }, `Your first stone was set on ${finished.slice(0, 10)}.`) : null,
  );
}
