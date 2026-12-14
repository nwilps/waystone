/**
 * DEV-TOOLS (ADR-0022, ADR-0031): Preview a date, dev mode only. Temporary.
 *
 * The control sits in Settings' Dev section (`devSettingsSection`), drawn
 * only once the shell says dev mode is on; the note under the dashboard's
 * title shows only while a day is previewed. The day itself, the one clock,
 * is in `logic/today.ts`, which ignores any preview outside a dev build, so
 * a build for real use can neither set one nor show these.
 */
import { Eye, Undo2 } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import { copyFrom } from "../logic/copy.ts";
import { isPreviewing, previewDate, setPreviewDate } from "../logic/today.ts";
import { longDate } from "../logic/dates-format.ts";
import { button, h, icon } from "../ui/dom.ts";

const t = copyFrom("interface/everyday.txt");

/** A date, Preview this day, and while previewing, Back to today. `close` closes Settings, which draws the dashboard again on that day. */
export function previewControl(today: Day, close: () => void): HTMLElement {
  const day = h("input", { type: "date", "aria-label": t("dev.preview-label"), value: previewDate() ?? today });
  const show = button(t("dev.preview-show"), () => {
    if (!day.value) return;
    setPreviewDate(day.value);
    close();
  }, { icon: Eye, className: "button quiet" });
  const back = isPreviewing()
    ? button(t("dev.preview-back"), () => {
        setPreviewDate(null);
        close();
      }, { icon: Undo2, className: "button quiet" })
    : null;
  return h("div", { class: "preview-section" }, h("h4", {}, t("dev.preview")), h("div", { class: "actions" }, day, show, back));
}

/** Previewing a date, said quietly under the dashboard's title, with the way back to today. Nothing unless a day is previewed. */
export function previewNote(back: () => void): HTMLElement | null {
  const day = previewDate();
  if (!day) return null;
  return h(
    "p",
    { class: "quiet preview-note", role: "status" },
    h("span", { class: "icon-text" }, icon(Eye), t("dev.preview-note", { date: longDate(day) })),
    button(t("dev.preview-back"), () => {
      setPreviewDate(null);
      back();
    }, { icon: Undo2, className: "button quiet" }),
  );
}
