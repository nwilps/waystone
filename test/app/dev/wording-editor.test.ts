// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * DEV-TOOLS (ADR-0027), temporary: the wording editor in a simulated page.
 * The content files are the repo's own, read through a pretend shell that
 * keeps writes in memory; the real shell's checks are tested by `cargo test`
 * (src-tauri/src/dev_wording.rs). Invented example words only.
 */

const calls: [string, any][] = [];
const state: Record<string, any> = {};
function reset(enabled: boolean) {
  calls.length = 0;
  Object.assign(state, {
    enabled,
    scratch: false,
    files: new Map<string, string>(),
    profile: { name: null, birthday: null, faith: "faith", tradition: "christian" },
    onboarding: { meeting: null, steps: [] },
    meetings: [],
    spots: undefined,
    draws: undefined,
  });
  sessionStorage.clear();
}
const disk = (path: string): string => state.files.get(path) ?? (path === "editor-changes.md" ? "" : readFileSync(`content/${path}`, "utf8"));
const handlers: Record<string, (a: any) => any> = {
  dev_status: () => ({ enabled: state.enabled, scratch: state.enabled && state.scratch, resetTarget: null }),
  dev_read_content: (a) => {
    if (!state.enabled) throw new Error("The dev tools are off. They only run with npm run app:dev.");
    return disk(a.path);
  },
  dev_write_content: (a) => {
    if (!state.enabled) throw new Error("The dev tools are off. They only run with npm run app:dev.");
    for (const f of a.files) if (disk(f.path) !== f.expected) throw new Error(`${f.path} changed on disk since the editor opened it.`);
    for (const f of a.files) state.files.set(f.path, f.text);
  },
  dev_begin_scratch: () => void (state.scratch = true),
  dev_end_scratch: () => void (state.scratch = false),
  get_profile: () => state.profile,
  set_profile: (a) => (state.profile = { ...state.profile, name: a.name, birthday: a.birthday }),
  set_faith: (a) => (state.profile = { ...state.profile, faith: a.faith, tradition: a.tradition }),
  get_onboarding: () => state.onboarding,
  begin_onboarding: (a) => {
    const meeting = { id: "m", kind: "yearly", periodStart: a.periodStart, periodEnd: a.periodEnd, startedAt: "2026-12-30T09:00:00.000Z", finishedAt: null };
    state.meetings = [meeting];
    return (state.onboarding = { meeting, steps: [] });
  },
  reach_step: (a) => {
    const reached = { step: a.step, reachedAt: new Date().toISOString() };
    state.onboarding.steps.push(reached);
    return reached;
  },
  list_meetings: () => state.meetings,
  list_meeting_skips: () => [],
  get_settings: () => ({ reportFolder: null, earlyMeetings: false }),
  get_backup_problem: () => null,
  list_backups: () => [],
  list_categories: () => [],
  list_felt_scores: () => [],
  list_goals: () => [],
  list_signals: () => [],
  list_tasks: () => [],
  list_check_ins: () => [],
  list_signal_ratings: () => [],
  list_memory_spots: () => state.spots ?? [],
  save_memory_spots: (a) => (state.spots ??= a.spots.map((x: any, i: number) => ({ ...x, id: `s${i}`, meetingId: a.meetingId, drawnAt: "t" }))),
  list_question_draws: () => state.draws ?? [],
  save_question_draw: (a) => (state.draws ??= a.questions.map((q: any, position: number) => ({ ...q, meetingId: a.meetingId, position, drawnAt: "t" }))),
  list_drafts: () => [],
  list_all_memories: () => [],
  list_answers: () => [],
  list_memories: () => [],
  list_trajectory: () => [],
  get_focus: () => null,
};
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string, args: any) => {
    calls.push([cmd, args]);
    const handler = handlers[cmd];
    if (!handler) throw new Error(`no handler ${cmd}`);
    return structuredClone(handler(args ?? {}));
  },
}));

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const buttons = (within: ParentNode = document) => [...within.querySelectorAll("button")];
const byText = (text: string, within: ParentNode = document) => {
  const b = buttons(within).find((b) => b.textContent?.trim() === text || b.getAttribute("aria-label") === text);
  if (!b) throw new Error(`no button "${text}" in: ${(within as Element).textContent?.slice(0, 300)}`);
  return b;
};
const clickText = async (text: string, within: ParentNode = document) => {
  byText(text, within).click();
  await tick();
};
const called = (cmd: string) => calls.filter(([c]) => c === cmd);
const type = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) => {
  el.value = value;
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input"));
};
const pick = async (title: string) => {
  const b = $$(".dev-wording-pick").find((p) => p.firstChild!.textContent === title);
  if (!b) throw new Error(`no item ${title}`);
  b.click();
  await tick();
};

async function openEditor(): Promise<void> {
  const { renderDashboard } = await import("../../../app/src/screens/dashboard.ts");
  const { createClient } = await import("../../../app/src/data/client.ts");
  document.body.innerHTML = '<div id="app"></div>';
  await renderDashboard($("#app"), createClient());
  await tick();
  await clickText("Dev", $(".dashboard"));
  const row = [...$("dialog[open]").querySelectorAll("li")].find((li) => li.textContent!.startsWith("Wording editor"))!;
  await clickText("Open", row);
  await tick(50);
}

describe("the wording editor", () => {
  // The wording tools load only when first wanted (ADR-0029): load them once up front, so the first click doesn't wait on it.
  beforeAll(async () => {
    await import("../../../app/src/dev/wording-screen.ts");
    await import("../../../app/src/dev/edit-words.ts");
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 10) });
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
    Element.prototype.scrollIntoView ??= () => {};
  });

  it("is not offered outside dev mode, and the shell refuses it anyway", async () => {
    reset(false);
    const { renderDashboard } = await import("../../../app/src/screens/dashboard.ts");
    const { createClient } = await import("../../../app/src/data/client.ts");
    document.body.innerHTML = '<div id="app"></div>';
    await renderDashboard($("#app"), createClient());
    await tick();
    expect(document.body.textContent).not.toContain("Wording editor");
    const { renderWordingEditor } = await import("../../../app/src/dev/wording-screen.ts");
    await renderWordingEditor($("#app"), createClient(), () => {});
    expect($("#app").textContent).toContain("The content files couldn't be read");
    expect(called("dev_write_content")).toHaveLength(0);
  });

  it("lists every onboarding screen in the flow's order, then the meetings and the rest", async () => {
    reset(true);
    await openEditor();
    const { flowMap } = await import("../../../app/src/dev/flow-map.ts");
    const [onboarding] = flowMap({ faith: "faith", tradition: "christian" });
    const lists = $$(".dev-wording-list section");
    expect(lists.map((s) => s.querySelector("h3")!.textContent)).toEqual(["The onboarding", "The quarterly meeting", "The yearly meeting", "The rest of the app", "Words you can't click", "Whole files", "Sketches for Claude", "Everything else"]);
    expect([...lists[0]!.querySelectorAll(".dev-wording-pick")].map((b) => b.firstChild!.textContent)).toEqual(onboarding!.steps.map((s) => s.name));
    expect(lists[3]!.textContent).toContain("Dashboard");
    await pick("Not editable here");
    expect($(".dev-wording-edit").textContent).toContain("Names, notes, answers");
  });

  it("saves an edited line to its file, changing only that line", async () => {
    reset(true);
    await openEditor();
    await pick("The cairn");
    const field = $$(".dev-wording-field")[1] as HTMLTextAreaElement;
    const before = readFileSync("content/onboarding/script.txt", "utf8");
    const original = field.value;
    type(field, "Walkers pile small stones on mountain paths.");
    expect($(".dev-wording-status").textContent).toBe("Not saved yet: 1 line changed.");
    expect($(".dev-wording-list").textContent).toContain("not saved");
    await clickText("Save", $(".dev-wording-edit"));
    const writes = called("dev_write_content");
    expect(writes).toHaveLength(1);
    expect(writes[0]![1].files.map((f: any) => f.path)).toEqual(["onboarding/script.txt"]);
    const after = state.files.get("onboarding/script.txt") as string;
    const changed = after.split("\n").filter((line, i) => line !== before.split("\n")[i]);
    expect(changed).toEqual(["Walkers pile small stones on mountain paths."]);
    expect(before.split("\n")).toContain(original);
    expect($(".dev-wording-status").textContent).toBe("Saved.");
    // It remembers where it was, for the dev server's reload.
    expect(JSON.parse(sessionStorage.getItem("waystone-wording-editor")!).item).toBe("onboarding/cairn");
  });

  it("refuses broken syntax with the line and what to do, and writes nothing", async () => {
    reset(true);
    await openEditor();
    await pick("The cairn");
    type($$(".dev-wording-field")[1] as HTMLTextAreaElement, "# a comment now");
    await clickText("Save", $(".dev-wording-edit"));
    expect($(".dev-wording-edit .note").textContent).toMatch(/^Line \d+ starts with #, which makes the whole line a comment/);
    expect(called("dev_write_content")).toHaveLength(0);
  });

  it("flags a screen for Claude, marks it in the list and the flow map, and clears it", async () => {
    reset(true);
    await openEditor();
    await pick("Levels");
    const panel = $(".dev-wording-flag") as HTMLDetailsElement;
    type(panel.querySelector("select[aria-label='What should happen to this screen']") as HTMLSelectElement, "merge");
    const other = panel.querySelector("select[aria-label='Merge it with']") as HTMLSelectElement;
    type(other, "onboarding/direction");
    type(panel.querySelector("textarea") as HTMLTextAreaElement, "Say it once.");
    await clickText("Flag it", panel);
    const list = state.files.get("editor-changes.md") as string;
    expect(list).toContain("### onboarding/levels\n- Action: merge\n- With: onboarding/direction\n- Screen: The onboarding: Levels\n- Note: Say it once.\n- Date: 2026-12-30\n");
    expect($$(".dev-wording-pick").find((b) => b.firstChild!.textContent === "Levels")!.textContent).toContain("Merge with onboarding/direction");
    // The flow map shows the flag too.
    await clickText("Back", $(".dev-wording"));
    await tick(50);
    await clickText("Dev", $(".dashboard"));
    await clickText("Open", $("dialog[open]"));
    await tick(50);
    const levels = $$(".dev-flow-step").find((s) => /^\d+\. Levels /.test(s.querySelector("h3")!.textContent!))!;
    expect(levels.querySelector(".dev-flag")!.textContent).toContain("Flagged: Merge with onboarding/direction");
    // And clears.
    await clickText("Back", $(".dev-flow"));
    await tick(50);
    await openEditor();
    await pick("Levels");
    await clickText("Clear the flag", $(".dev-wording-flag"));
    expect(state.files.get("editor-changes.md")).not.toContain("onboarding/levels");
    expect($$(".dev-wording-pick").find((b) => b.firstChild!.textContent === "Levels")!.querySelector(".dev-flag")).toBeNull();
  });

  it("sketches a mockup card with a real Lucide icon, then reorders and removes it", async () => {
    reset(true);
    await openEditor();
    await pick("Mockup cards (0)");
    await clickText("New card", $(".dev-wording-edit"));
    const form = $(".dev-wording-edit .goal-form");
    type(form.querySelector("input[aria-label='Title']") as HTMLInputElement, "Read more");
    type(form.querySelector("input[aria-label='Icon']") as HTMLInputElement, "not-an-icon");
    await clickText("Add the card", form);
    expect(form.textContent).toContain("Pick an icon Lucide has");
    expect(called("dev_write_content")).toHaveLength(0);
    type(form.querySelector("input[aria-label='Icon']") as HTMLInputElement, "book-open");
    expect(form.querySelector(".dev-icon-preview svg")).not.toBeNull();
    type(form.querySelector("input[aria-label='One-line description']") as HTMLInputElement, "Pages or whole books.");
    type(form.querySelector("textarea[aria-label='Examples, one a line']") as HTMLTextAreaElement, "Read twelve books\nRead before bed");
    await clickText("Add the card", form);
    expect(state.files.get("editor-changes.md")).toContain("### Read more\n- Group: goal-kinds\n- Icon: book-open\n- Description: Pages or whole books.\n- Examples:\n  - Read twelve books\n  - Read before bed\n");
    // Drawn like the real goal-kind cards.
    expect($(".dev-mockups .kind-card .choice-text").textContent).toBe("Read more");
    await clickText("New card", $(".dev-wording-edit"));
    type($(".goal-form input[aria-label='Title']") as HTMLInputElement, "Walk");
    type($(".goal-form input[aria-label='Icon']") as HTMLInputElement, "footprints");
    await clickText("Add the card", $(".goal-form"));
    await clickText("Move Walk up", $(".dev-mockups"));
    expect($$(".dev-mockups .choice-text").map((e) => e.textContent)).toEqual(["Walk", "Read more"]);
    await clickText("Remove Walk", $(".dev-mockups"));
    expect($$(".dev-mockups .choice-text").map((e) => e.textContent)).toEqual(["Read more"]);
    expect(state.files.get("editor-changes.md")).not.toContain("### Walk");
  });

  it("keeps the syntax help one click away, and previews the real screen", async () => {
    reset(true);
    await openEditor();
    const help = $(".dev-wording-syntax");
    expect(help.hidden).toBe(true);
    await clickText("Syntax help");
    expect(help.hidden).toBe(false);
    expect(help.textContent).toContain("Follow-ups: + ");
    await pick("Levels");
    type($$(".dev-wording-field")[0] as HTMLTextAreaElement, "How much each area counts");
    await tick(800);
    expect(called("dev_begin_scratch").length).toBeGreaterThan(0);
    expect($(".dev-wording-paper .step-levels")).not.toBeNull();
    expect($(".dev-wording-paper").textContent).toContain("How much each area counts");
    // Leaving lets go of the unsaved words and the scratch run.
    await clickText("Back", $(".dev-wording"));
    await clickText("Leave without them");
    await tick(50);
    const { unsavedContent } = await import("../../../app/src/logic/content-files.ts");
    expect(unsavedContent.size).toBe(0);
    expect(state.scratch).toBe(false);
    expect($(".dashboard")).not.toBeNull();
  });

  it("says where each line shows up, finds any line by search, and outlines its words in the preview (ADR-0029)", async () => {
    reset(true);
    await openEditor();
    const { entriesOf } = await import("../../../app/src/dev/wording.ts");
    await pick("Levels");
    await tick(800);
    expect($$(".dev-wording-label").some((l) => l.textContent!.startsWith("Levels screen, "))).toBe(true);
    // Putting the cursor in a line outlines its words on the real screen, which shows no marks.
    const entryOf = (f: HTMLElement) => {
      const [path, line] = f.dataset.line!.split("|") as [string, string];
      return entriesOf(path, disk(path)).find((x) => x.line === Number(line))!;
    };
    const field = $$(".dev-wording-field").find((f) => !entryOf(f).words.includes("{") && $(".dev-wording-paper").textContent!.includes(entryOf(f).words))!;
    field.dispatchEvent(new Event("focus"));
    expect($$(".dev-wording-paper .dev-ew-highlight").map((e) => e.textContent).join(" ")).toContain(entryOf(field).words);
    const html = $(".dev-wording-paper").innerHTML;
    const at = html.search(/[\u2062\u2063\u2064]/);
    expect(at, html.slice(Math.max(0, at - 200), at + 80)).toBe(-1);
    // Search: any line in any file, by its words.
    const line = entriesOf("interface/everyday.txt", disk("interface/everyday.txt")).find((e) => e.section.startsWith("settings.") && !e.words.includes("{") && e.words.length > 12)!;
    type($("input.dev-wording-search") as HTMLInputElement, line.words);
    const hit = $$(".dev-wording-list .dev-wording-pick").find((b) => b.firstChild!.textContent === line.words)!;
    expect(hit.textContent).toContain("Settings");
    hit.click();
    await tick(800);
    expect((document.activeElement as HTMLElement).dataset.line).toBe(`interface/everyday.txt|${line.line}`);
    expect($(".dev-wording-paper .dev-ew-highlight")?.textContent).toContain(line.words);
  });

  it("keeps the words you can't click under Advanced, to edit and save there (ADR-0029)", async () => {
    reset(true);
    await openEditor();
    const advanced = $(".dev-wording-advanced") as HTMLDetailsElement;
    expect(advanced.open).toBe(false);
    expect(advanced.querySelector("summary")!.textContent).toBe("Advanced");
    const item = [...advanced.querySelectorAll<HTMLElement>(".dev-wording-pick")].find((b) => b.firstChild!.textContent!.startsWith("Read aloud"))!;
    item.click();
    await tick();
    const { UNMARKED } = await import("../../../app/src/dev/marks.ts");
    const { entriesOf } = await import("../../../app/src/dev/wording.ts");
    const shown = $$(".dev-wording-field").map((f) => f.dataset.line);
    for (const key of UNMARKED) {
      const [path, section] = key.split("|") as [string, string];
      const e = entriesOf(path, disk(path)).find((x) => x.section === section)!;
      expect(shown, key).toContain(`${path}|${e.line}`);
    }
    const reportFile = entriesOf("interface/meetings.txt", disk("interface/meetings.txt")).find((e) => e.section === "report.file-yearly")!;
    expect(shown).toContain(`interface/meetings.txt|${reportFile.line}`);
    // Edited and saved like any other line.
    const field = $$(".dev-wording-field").find((f) => f.dataset.line === `interface/meetings.txt|${reportFile.line}`) as HTMLTextAreaElement;
    type(field, `${field.value} example`);
    await clickText("Save", $(".dev-wording-edit"));
    expect((state.files.get("interface/meetings.txt") as string).split("\n")[reportFile.line - 1]).toBe(`${reportFile.words} example`);
  });
});
