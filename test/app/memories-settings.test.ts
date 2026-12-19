// @vitest-environment jsdom
import { BookmarkX, Eye, EyeOff, Pencil, type IconNode } from "lucide";
import { beforeEach, describe, expect, it } from "vitest";
import type { Client } from "../../app/src/data/client.ts";
import type { Memory } from "../../app/src/data/types.ts";
import { copyFrom } from "../../app/src/logic/copy.ts";
import { memoriesSettings } from "../../app/src/screens/memories.ts";
import { icon } from "../../app/src/ui/dom.ts";

// Settings ▸ Memories (ADR-0038), against a stand-in for the shell. Invented example data only.
const everyday = copyFrom("interface/everyday.txt");
const shared = copyFrom("interface/shared.txt");
const tick = () => new Promise((r) => setTimeout(r, 0));

const memory = (id: string, text: string, year: number, over: Partial<Memory> = {}): Memory => ({
  id, meetingId: null, spotId: null, text, year, onDashboard: true, retired: false, createdAt: "2027-01-05T10:00:00.000Z", ...over,
});

let memories: Memory[];
let calls: unknown[][];
const client = {
  listAllMemories: async () => memories,
  setMemoryOnDashboard: async (id: string, on: boolean) => {
    calls.push(["setMemoryOnDashboard", id, on]);
    memories = memories.map((m) => (m.id === id ? { ...m, onDashboard: on } : m));
  },
  retireMemory: async (id: string, reason: string | null) => {
    calls.push(["retireMemory", id, reason]);
    memories = memories.map((m) => (m.id === id ? { ...m, retired: true } : m));
  },
  editMemory: async (id: string, text: string, year: number) => {
    calls.push(["editMemory", id, text, year]);
    memories = memories.map((m) => (m.id === id ? { ...m, text, year } : m));
  },
  addMemory: async () => undefined,
} as unknown as Client;

const draw = async () => {
  const section = memoriesSettings(client, "2027-02-10", everyday("settings.memories"));
  document.body.replaceChildren(section);
  await tick();
  return section;
};
const rows = (section: HTMLElement) => [...section.querySelectorAll<HTMLElement>(".memory-row")];
const drawn = (node: IconNode) => icon(node).innerHTML;

beforeEach(() => {
  // jsdom lays nothing out, so it has nothing to scroll into view.
  Element.prototype.scrollIntoView ??= () => undefined;
  calls = [];
  memories = [
    memory("a", "We walked to the lighthouse", 2025),
    memory("b", "A long lunch with Ada", 2027, { onDashboard: false }),
    memory("c", "Snow on the first day", 2026, { retired: true }),
    memory("d", "The new bike", 2025),
  ];
});

describe("Settings ▸ Memories", () => {
  it("lists every memory not retired, by year, the newest year first, each on one line", async () => {
    const section = await draw();
    expect([...section.querySelectorAll(".plan-area h4")].map((h) => h.textContent)).toEqual(["2027", "2025"]);
    expect(rows(section).map((r) => r.querySelector(".memory-line")!.textContent)).toEqual(["A long lunch with Ada", "We walked to the lighthouse", "The new bike"]);
    expect(section.querySelector(".panel-header .panel-plus")!.getAttribute("aria-label")).toBe(everyday("memories.add"));
  });

  it("gives each row three icon buttons: change, the eye, and retire", async () => {
    const [hidden, shown] = rows(await draw());
    for (const [row, eye, label] of [[shown!, Eye, "memories.hide"], [hidden!, EyeOff, "memories.show"]] as const) {
      const buttons = [...row.querySelectorAll("button")];
      const text = row.querySelector(".memory-line")!.textContent!;
      expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([everyday("memories.change", { memory: text }), everyday(label, { memory: text }), everyday("memories.retire", { memory: text })]);
      expect(buttons.map((b) => b.querySelector("svg")!.innerHTML)).toEqual([drawn(Pencil), drawn(eye), drawn(BookmarkX)]);
      expect(buttons.every((b) => b.textContent === "")).toBe(true);
    }
  });

  it("keeps one out of the memory of the day, or lets it back in, at once", async () => {
    const section = await draw();
    rows(section)[1]!.querySelectorAll("button")[1]!.click();
    await tick();
    rows(section)[0]!.querySelectorAll("button")[1]!.click();
    await tick();
    expect(calls).toEqual([["setMemoryOnDashboard", "a", false], ["setMemoryOnDashboard", "b", true]]);
    expect(rows(section).map((r) => r.querySelectorAll("button")[1]!.querySelector("svg")!.innerHTML)).toEqual([drawn(Eye), drawn(EyeOff), drawn(Eye)]);
  });

  it("retires one with why left empty, under its row, and it is gone", async () => {
    const section = await draw();
    rows(section)[2]!.querySelectorAll("button")[2]!.click();
    const form = section.querySelector<HTMLFormElement>(".plan-inline form")!;
    expect(form.querySelector<HTMLInputElement>("input")!.getAttribute("aria-label")).toBe(shared("goal-form.why"));
    form.requestSubmit();
    await tick();
    await tick();
    expect(calls).toEqual([["retireMemory", "d", null]]);
    expect(rows(section).map((r) => r.querySelector(".memory-line")!.textContent)).toEqual(["A long lunch with Ada", "We walked to the lighthouse"]);
  });

  it("changes one's words and year in the memory's own form, no why asked", async () => {
    const section = await draw();
    rows(section)[1]!.querySelectorAll("button")[0]!.click();
    const form = section.querySelector<HTMLFormElement>(".plan-inline .memory-form")!;
    expect(form.querySelector("textarea")!.value).toBe("We walked to the lighthouse");
    expect([...form.querySelectorAll("input")].map((i) => i.getAttribute("aria-label"))).toEqual([everyday("memories.year-label")]);
    form.querySelector("textarea")!.value = "We walked to the old lighthouse";
    form.querySelector<HTMLInputElement>("input")!.value = "2026";
    form.requestSubmit();
    await tick();
    await tick();
    expect(calls).toEqual([["editMemory", "a", "We walked to the old lighthouse", 2026]]);
    expect([...section.querySelectorAll(".plan-area h4")].map((h) => h.textContent)).toEqual(["2027", "2026", "2025"]);
  });
});
