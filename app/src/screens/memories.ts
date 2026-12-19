/**
 * Memories outside a meeting (ADR-0024): the dashboard's memory of the day,
 * the same all day; adding one from the dashboard at any time (the memory
 * panel's plus), with its year; the pool of every memory, in Past; and
 * Settings ▸ Memories (ADR-0038), by year, where each can be changed, kept
 * out of the memory of the day, or retired. Every memory not kept out or
 * retired can be the memory of the day.
 */
import { BookmarkX, Eye, EyeOff, Pencil, Plus, X } from "lucide";
import type { Client } from "../data/client.ts";
import type { Meeting, Memory } from "../data/types.ts";
import { copyFrom } from "../logic/copy.ts";
import { byYear, inTheRotation, memoryOfTheDay, memoryText, memoryYear, shownMemories } from "../logic/memories.ts";
import { openDialog } from "../ui/dialog.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { inlineForms } from "../ui/inline-form.ts";
import { settingRow } from "../ui/setting-row.ts";
import { memoryField } from "../ui/writing.ts";
import { stoneName } from "./past.ts";

const t = copyFrom("interface/everyday.txt");
const meetings = copyFrom("interface/meetings.txt");
const shared = copyFrom("interface/shared.txt");

/** The dashboard's memory of the day: one a day, no skipping. `refresh` draws it again once one is added. */
export function memoryOfTheDayCard(client: Client, today: string): { element: HTMLElement; refresh: () => Promise<void> } {
  const card = h("section", { class: "memory-of-the-day", "aria-label": t("memories.a-memory") });
  const draw = async () => {
    const memory = memoryOfTheDay(inTheRotation(await client.listAllMemories()), today);
    fill(
      card,
      memory
        ? h("blockquote", { class: "memory" }, h("p", {}, memory.text), h("span", { class: "memory-year" }, String(memory.year)))
        : h("p", { class: "quiet" }, t("memories.gather")),
    );
  };
  void draw();
  return { element: card, refresh: draw };
}

/**
 * Adding a memory from the dashboard, as a meeting asks for one: the one
 * line asking for it, the field, the year it belongs to (this year to
 * start), and Save. With `editing`, changing one added that way: its words
 * and its year.
 */
export function addMemoryDialog(client: Client, today: string, onAdded: () => void, editing?: Memory): void {
  const dialog = openDialog(null);
  const { form, field } = memoryForm(client, today, editing, () => (dialog.close(), onAdded()));
  dialog.body.append(form);
  queueMicrotask(() => field.focus());
}

/**
 * The memory's form, the dialog's and Settings' alike: the line asking for
 * it, the field, its year and Save. With `onCancel`, the small cross that
 * lets it go, as every form opened under a row has (ADR-0037).
 */
function memoryForm(client: Client, today: string, editing: Memory | undefined, onSaved: () => void, onCancel?: () => void): { form: HTMLFormElement; field: HTMLTextAreaElement } {
  const thisYear = Number(today.slice(0, 4));
  const { element, field } = memoryField(t("memories.field-label"), editing?.text ?? "");
  const year = h("input", { type: "text", inputMode: "numeric", class: "number", maxLength: 4, "aria-label": t("memories.year-label"), value: String(editing?.year ?? thisYear) });
  const problem = note();
  const form = h(
    "form",
    { class: "small-form memory-form" },
    h("p", { class: "script" }, t("memories.describe")),
    element,
    h(
      "div",
      { class: "small-form-foot" },
      year,
      onCancel ? button(meetings("plan.cancel"), onCancel, { icon: X, iconOnly: true, className: "icon-button form-cancel" }) : null,
      button(t("memories.save"), () => undefined, { type: "submit", className: "button onward" }),
    ),
    problem.element,
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = memoryText(field.value);
    if (!text) return problem.say(t("memories.needs-words"));
    try {
      if (editing) await client.editMemory(editing.id, text, memoryYear(year.value, thisYear));
      else await client.addMemory({ text, year: memoryYear(year.value, thisYear) });
      onSaved();
    } catch (error) {
      problem.say(String(error));
    }
  });
  return { form, field };
}

/**
 * Settings ▸ Memories (ADR-0038): every memory not retired, by year, the
 * newest year first, each on one line that fades out before its buttons:
 * change it (its words and year, as the dialog asks), keep it out of the
 * memory of the day or let it back in (at once), and retire it, with why if
 * you like. The plus by the heading adds one.
 */
export function memoriesSettings(client: Client, today: string, heading: string): HTMLElement {
  const section = h("section", { class: "settings-section plan-editor memories-settings" });
  const draw = async () => {
    const memories = shownMemories(await client.listAllMemories());
    const slot = h("div", { class: "form-slot" });
    const { openFrom, close } = inlineForms(slot);
    const redraw = () => void draw();
    const problem = note();
    const changeForm = (memory?: Memory) => {
      const { form, field } = memoryForm(client, today, memory, redraw, close);
      queueMicrotask(() => field.focus());
      return form;
    };
    const retireForm = (memory: Memory) => {
      const why = h("input", { type: "text", class: "setting-field", "aria-label": shared("goal-form.why"), placeholder: t("memories.why-optional") });
      const said = note();
      const form = h(
        "form",
        { class: "goal-form" },
        h("p", {}, t("memories.retire-what")),
        settingRow(shared("goal-form.why"), why, { field: true }),
        h("div", { class: "actions form-actions" }, button(meetings("plan.cancel"), close, { icon: X, iconOnly: true, className: "icon-button form-cancel" }), button(t("memories.retire-submit"), () => undefined, { type: "submit" })),
        said.element,
      );
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await client.retireMemory(memory.id, why.value.trim() || null);
          redraw();
        } catch (error) {
          said.say(String(error));
        }
      });
      queueMicrotask(() => why.focus());
      return form;
    };
    const row = (memory: Memory) =>
      h(
        "li",
        { class: "plan-item memory-row" },
        h("span", { class: "memory-line", title: memory.text }, memory.text),
        button(t("memories.change", { memory: memory.text }), (e) => openFrom(e, "change", () => changeForm(memory)), { icon: Pencil, iconOnly: true, className: "icon-button" }),
        button(
          memory.onDashboard ? t("memories.hide", { memory: memory.text }) : t("memories.show", { memory: memory.text }),
          async () => {
            try {
              await client.setMemoryOnDashboard(memory.id, !memory.onDashboard);
              redraw();
            } catch (error) {
              problem.say(String(error));
            }
          },
          { icon: memory.onDashboard ? Eye : EyeOff, iconOnly: true, className: "icon-button" },
        ),
        button(t("memories.retire", { memory: memory.text }), (e) => openFrom(e, "retire", () => retireForm(memory)), { icon: BookmarkX, iconOnly: true, className: "icon-button" }),
      );
    fill(
      section,
      h("header", { class: "panel-header" }, h("h3", {}, heading), button(t("memories.add"), (e) => openFrom(e, "add", () => changeForm()), { icon: Plus, iconOnly: true, className: "panel-plus" })),
      memories.length === 0
        ? h("p", { class: "quiet" }, t("memories.none"))
        : byYear(memories).map(({ year, memories: inYear }) => h("div", { class: "plan-area" }, h("h4", {}, String(year)), h("ul", { class: "plan-list" }, inYear.map(row)))),
      slot,
      problem.element,
    );
  };
  void draw();
  return section;
}

/** Where a memory came from, in words. */
function sourceOf(memory: Memory, meetings: readonly Meeting[]): string {
  if (!memory.meetingId) return t("memories.from-dashboard");
  const meeting = meetings.find((m) => m.id === memory.meetingId);
  if (!meeting) return t("memories.from-a-meeting");
  return t("memories.from-meeting", { meeting: stoneName(meeting, meeting.id === meetings.find((m) => m.kind === "yearly")?.id).replace(/^The /, "the ") });
}

/** Every memory, newest first, with its year and where it came from (the pool, in Past). One added from the dashboard can be changed. */
export async function memoriesPool(client: Client, today: string): Promise<HTMLElement> {
  const list = h("ul", { class: "plan-list memories-pool" });
  const draw = async () => {
    const [all, held] = await Promise.all([client.listAllMemories(), client.listMeetings()]);
    const memories = shownMemories(all);
    fill(
      list,
      memories.length === 0
        ? h("li", { class: "quiet" }, t("memories.none"))
        : memories.map((m) =>
            h(
              "li",
              { class: "plan-item" },
              h("span", {}, m.text, h("span", { class: "entry-detail" }, ` ${m.year} · ${sourceOf(m, held)}`)),
              m.meetingId === null ? button(t("memories.change", { memory: m.text }), () => addMemoryDialog(client, today, () => void draw(), m), { icon: Pencil, iconOnly: true, className: "icon-button" }) : null,
            ),
          ),
    );
  };
  await draw();
  return list;
}
