/**
 * Memories outside a meeting (ADR-0024): the dashboard's memory of the day,
 * with a quiet arrow for another; adding one from the dashboard at any time,
 * with its year; and the pool of every memory, in Past. Any memory can be
 * kept off the dashboard, so a hard one is still kept without appearing
 * uninvited.
 */
import { ArrowRight, Eye, EyeOff, Pencil, Plus } from "lucide";
import type { Client } from "../data/client.ts";
import type { Meeting, Memory } from "../data/types.ts";
import { MEMORY, memoryCount, memoryOfTheDay, memoryText, memoryYear } from "../logic/memories.ts";
import { openDialog } from "../ui/dialog.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { stoneName } from "./past.ts";

/** The dashboard's memory of the day. */
export function memoryOfTheDayCard(client: Client, today: string): HTMLElement {
  const card = h("section", { class: "memory-of-the-day", "aria-label": "A memory" });
  let another = 0;
  const draw = async () => {
    const memory = memoryOfTheDay(await client.listAllMemories(), today, another);
    const add = button("Add a memory", () => addMemoryDialog(client, today, () => void draw()), { icon: Plus, className: "button quiet" });
    if (!memory) {
      fill(card, h("p", { class: "quiet" }, "Your memories gather here, one a day."), add);
      return;
    }
    fill(
      card,
      h("blockquote", { class: "memory" }, h("p", {}, memory.text), h("span", { class: "memory-year" }, String(memory.year))),
      h(
        "div",
        { class: "actions" },
        button("Another memory", () => ((another += 1), void draw()), { icon: ArrowRight, iconOnly: true, className: "icon-button" }),
        button("Not on the dashboard", async () => (await client.setMemoryOnDashboard(memory.id, false), draw()), { icon: EyeOff, iconOnly: true, className: "icon-button" }),
        add,
      ),
    );
  };
  void draw();
  return card;
}

/** A sentence-sized field with its quiet count near the end of its room. */
function sentenceField(value = ""): { field: HTMLTextAreaElement; count: HTMLElement } {
  const field = h("textarea", { class: "writing memory-field", rows: 3, maxLength: MEMORY.maxLength, "aria-label": "One memory, in a sentence", value });
  const count = h("p", { class: "quiet memory-count", "aria-live": "polite" });
  const show = () => (count.textContent = memoryCount(field.value.length) ?? "");
  field.addEventListener("input", () => {
    if (/\n/.test(field.value)) field.value = field.value.replace(/\s*\n\s*/g, " ");
    show();
  });
  show();
  return { field, count };
}

/**
 * Adding a memory from the dashboard: one sentence, and the year it belongs
 * to, this year to start. With `editing`, changing one added that way: its
 * words and its year.
 */
export function addMemoryDialog(client: Client, today: string, onAdded: () => void, editing?: Memory): void {
  const dialog = openDialog("A memory");
  const thisYear = Number(today.slice(0, 4));
  const { field, count } = sentenceField(editing?.text);
  const year = h("input", { type: "text", inputMode: "numeric", class: "number", maxLength: 4, "aria-label": "The year it belongs to", value: String(editing?.year ?? thisYear) });
  const hidden = h("input", { type: "checkbox", checked: editing ? !editing.onDashboard : false });
  const problem = note();
  const form = h(
    "form",
    { class: "goal-form memory-form" },
    h("p", { class: "script" }, "Describe one memory in a single sentence."),
    field,
    count,
    h("label", { class: "field" }, "From ", year),
    h("label", { class: "field check quiet" }, hidden, " Not on the dashboard"),
    h("div", { class: "actions" }, button(editing ? "Keep the change" : "Keep it", () => undefined, { icon: editing ? Pencil : Plus, type: "submit" })),
    problem.element,
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = memoryText(field.value);
    if (!text) return problem.say("A memory needs a few words.");
    try {
      if (editing) {
        await client.editMemory(editing.id, text, memoryYear(year.value, thisYear));
        if (editing.onDashboard === hidden.checked) await client.setMemoryOnDashboard(editing.id, !hidden.checked);
      } else await client.addMemory({ text, year: memoryYear(year.value, thisYear), onDashboard: !hidden.checked });
      dialog.close();
      onAdded();
    } catch (error) {
      problem.say(String(error));
    }
  });
  dialog.body.append(form);
  queueMicrotask(() => field.focus());
}

/** Where a memory came from, in words. */
function sourceOf(memory: Memory, meetings: readonly Meeting[]): string {
  if (!memory.meetingId) return "Added on the dashboard";
  const meeting = meetings.find((m) => m.id === memory.meetingId);
  if (!meeting) return "From a meeting";
  return `From ${stoneName(meeting, meeting.id === meetings.find((m) => m.kind === "yearly")?.id).replace(/^The /, "the ")}`;
}

/** Every memory, newest first, with its year and where it came from (the pool, in Past). One added from the dashboard can be changed. */
export async function memoriesPool(client: Client, today: string): Promise<HTMLElement> {
  const list = h("ul", { class: "plan-list memories-pool" });
  const draw = async () => {
    const [memories, meetings] = await Promise.all([client.listAllMemories(), client.listMeetings()]);
    fill(
      list,
      memories.length === 0
        ? h("li", { class: "quiet" }, "No memories yet. Each meeting asks for a few, and you can add one from the dashboard any time.")
        : memories.map((m) =>
            h(
              "li",
              { class: "plan-item" },
              h("span", {}, m.text, h("span", { class: "entry-detail" }, ` ${m.year} · ${sourceOf(m, meetings)}${m.onDashboard ? "" : " · not on the dashboard"}`)),
              m.meetingId === null ? button(`Change "${m.text}"`, () => addMemoryDialog(client, today, () => void draw(), m), { icon: Pencil, iconOnly: true, className: "icon-button" }) : null,
              m.onDashboard
                ? button("Not on the dashboard", async () => (await client.setMemoryOnDashboard(m.id, false), draw()), { icon: EyeOff, iconOnly: true, className: "icon-button" })
                : button("Back on the dashboard", async () => (await client.setMemoryOnDashboard(m.id, true), draw()), { icon: Eye, iconOnly: true, className: "icon-button" }),
            ),
          ),
    );
  };
  await draw();
  return list;
}
