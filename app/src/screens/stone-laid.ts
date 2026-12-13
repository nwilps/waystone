/**
 * The end of a meeting: the stone is laid, and its report is written out, or
 * Waystone says plainly why not and offers to choose the folder (ADR-0002).
 */
import { ArrowRight, FolderOpen } from "lucide";
import type { Client } from "../data/client.ts";
import type { ReportWrite } from "../data/types.ts";
import { copyFrom } from "../logic/copy.ts";
import { cairn } from "../ui/cairn.ts";
import { button, fill, h } from "../ui/dom.ts";

const t = copyFrom("interface/shared.txt");

/** One sentence for what came of writing a report. */
export function reportWords(write: ReportWrite): string {
  if (write.path) return t("stone.report-written", { path: write.path });
  if (write.problem) return t("stone.report-problem", { problem: write.problem });
  return t("stone.report-kept");
}

export function stoneLaid(screen: HTMLElement, client: Client, meetingId: string, write: ReportWrite, heading: string, onDone: () => void, large = true, extra: Node | null = null): void {
  const status = h("p", { class: "report-status", role: "status" }, reportWords(write));
  const choose = button(t("stone.choose-folder"), async () => {
    try {
      const settings = await client.chooseReportFolder();
      if (!settings.reportFolder) return;
      const again = await client.writeReportAgain(meetingId);
      status.textContent = reportWords(again);
      if (again.path) choose.remove();
    } catch (error) {
      status.textContent = String(error);
    }
  }, { icon: FolderOpen, className: "button quiet" });
  fill(
    screen,
    h(
      "article",
      { class: "step step-laid panel" },
      h("h1", {}, heading),
      cairn(large ? 3 : 1),
      extra,
      status,
      h("div", { class: "actions" }, write.path ? null : choose, button(t("stone.back-to-dashboard"), () => onDone(), { icon: ArrowRight })),
    ),
  );
}
