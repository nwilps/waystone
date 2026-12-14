/**
 * The Past view (ADR-0015): the stones laid so far, newest first, each with
 * its report; and the pool of every memory (ADR-0024). Waystone keeps an untouched copy of every report (ADR-0002), so
 * one deleted or changed beyond recognition can be written out again.
 *
 * Charts of past quarters and the cairn-shaped history come later
 * (ADR-0016); for now the reports carry the scores.
 */
import { FileText } from "lucide";
import type { Client } from "../data/client.ts";
import type { Meeting, ReportCopy } from "../data/types.ts";
import { copyFrom } from "../logic/copy.ts";
import { slotOf } from "../logic/meetings.ts";
import { currentDay } from "../logic/today.ts";
import { openDialog } from "../ui/dialog.ts";
import { longDate } from "../logic/dates-format.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { writeMissingReport } from "./report-writer.ts";
import { memoriesPool } from "./memories.ts";
import { reportWords } from "./stone-laid.ts";

const t = copyFrom("interface/everyday.txt");

/** "The first meeting", "Q1 2027 meeting", "2027 yearly meeting". */
export function stoneName(meeting: Meeting, first: boolean): string {
  if (first) return t("past.first-meeting");
  const label = slotOf(meeting)?.label ?? meeting.periodStart.slice(0, 4);
  return meeting.kind === "yearly" ? t("past.yearly-meeting", { label }) : t("past.meeting", { label });
}

export async function pastDialog(client: Client): Promise<void> {
  const dialog = openDialog(t("past.title"));
  const [meetings, reports] = await Promise.all([client.listMeetings(), client.listReports()]);
  const first = meetings.find((m) => m.kind === "yearly")?.id;
  const held = meetings.filter((m) => m.finishedAt !== null).sort((a, b) => (a.finishedAt! < b.finishedAt! ? 1 : -1));
  const row = (meeting: Meeting, report: ReportCopy | undefined) => {
    const status = note();
    return h(
      "li",
      { class: "plan-item past-stone" },
      h(
        "span",
        {},
        stoneName(meeting, meeting.id === first),
        h("span", { class: "entry-detail" }, ` ${longDate(meeting.finishedAt!.slice(0, 10))}${report ? `, ${report.fileName}` : ""}`),
      ),
      // A meeting finished before reports were kept with it may have none:
      // its answers are all there, so it can still be written.
      button(report ? t("past.write-again") : t("past.write-report"), async () => {
        try {
          status.say(reportWords(report ? await client.writeReportAgain(meeting.id) : await writeMissingReport(client, meeting)));
        } catch (error) {
          status.say(String(error));
        }
      }, { icon: FileText, className: "button quiet" }),
      status.element,
    );
  };
  fill(
    dialog.body,
    h("h3", {}, t("past.stones")),
    held.length === 0
      ? h("p", {}, t("past.nothing-yet"))
      : h("ul", { class: "plan-list" }, held.map((m) => row(m, reports.find((r) => r.meetingId === m.id)))),
    held.length === 0
      ? h("p", { class: "quiet" }, t("past.stones-to-come"))
      : held.some((m) => m.kind === "quarterly")
        ? null
        : h("p", { class: "quiet" }, t("past.quarterly-to-come")),
    h("h3", {}, t("past.memories")),
    await memoriesPool(client, currentDay()),
  );
}
