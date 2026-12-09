// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

/*
 * The whole interface, end to end, in a simulated page: both days of the
 * onboarding, then the dashboard on a day in January. The Tauri commands are
 * answered by a small in-memory stand-in for the shell (`handlers`), which
 * keeps the newest entry per day the way the database's views do. The real
 * rules (triggers, checks) are tested in `test/db/` and by `cargo test`.
 * Invented example data only.
 */

const db: Record<string, any> = { profile: { name: null, birthday: null }, meeting: null, steps: [], answers: [], memories: [], felt: [], categories: [], goals: [], signals: [], tasks: [], trajectory: [], drafts: {}, focus: [], checkIns: [], ratings: [] };
let n = 0;
const now = () => new Date(Date.UTC(2026, 11, 30, 9, 0, n++)).toISOString();
const id = () => `id${n++}`;
function versioned(list: any[], key: string, input: any, extra: (i: any) => any) {
  let item = input[key] ? list.find((x) => x.id === input[key]) : null;
  if (!item) { item = { id: id(), createdAt: now(), versions: [], ...extra(input) }; list.push(item); }
  const { [key]: _, ...rest } = input;
  item.versions.push({ id: id(), recordedAt: now(), ...rest, retired: !!input.retired });
  return item;
}
const handlers: Record<string, (a: any) => any> = {
  get_profile: () => db.profile,
  set_profile: (a) => (db.profile = { name: a.name.trim(), birthday: a.birthday }),
  get_onboarding: () => ({ meeting: db.meeting, steps: db.steps }),
  begin_onboarding: (a) => { db.meeting ??= { id: "m", kind: "yearly", periodStart: a.periodStart, periodEnd: a.periodEnd, startedAt: "2026-12-30T09:00:00.000Z", finishedAt: null }; return handlers.get_onboarding!(a); },
  reach_step: (a) => { const r = { step: a.step, reachedAt: now() }; db.steps.push(r); return r; },
  finish_meeting: () => (db.meeting.finishedAt = now(), db.meeting),
  list_answers: () => db.answers,
  save_answer: (a) => { const e = db.answers.find((x: any) => x.prompt === a.prompt); if (e) e.answer = a.answer; else db.answers.push({ ...a, updatedAt: now() }); },
  list_memories: () => db.memories,
  add_memory: (a) => { const m = { id: id(), text: a.text, createdAt: now() }; db.memories.push(m); return m; },
  edit_memory: (a) => (db.memories.find((m: any) => m.id === a.id).text = a.text, undefined),
  remove_memory: (a) => void (db.memories = db.memories.filter((m: any) => m.id !== a.id)),
  list_felt_scores: () => db.felt,
  enter_felt_score: ({ input }) => { const f = { categoryId: null, goalId: null, note: null, ...input, enteredAt: now() }; db.felt.push(f); return f; },
  get_draft: (a) => db.drafts[a.key] ?? null,
  save_draft: (a) => void (a.text === null ? delete db.drafts[a.key] : (db.drafts[a.key] = a.text)),
  list_categories: () => db.categories,
  save_category_version: ({ input }) => versioned(db.categories, "categoryId", { tasksPriority: "Medium", ...input }, () => ({})),
  list_goals: () => db.goals,
  save_goal_version: ({ input }) => versioned(db.goals, "goalId", input, () => ({})),
  list_signals: () => db.signals,
  save_signal_version: ({ input }) => versioned(db.signals, "signalId", input, () => ({})),
  list_trajectory: () => db.trajectory,
  save_trajectory_version: ({ input }) => {
    if (!input.itemId && input.kind !== "stepping-stone") input = { ...input, itemId: db.trajectory.find((t: any) => t.kind === input.kind)?.id ?? null };
    return versioned(db.trajectory, "itemId", { position: 0, ...input }, (i) => ({ kind: i.kind }));
  },
  list_tasks: () => db.tasks,
  save_task_version: ({ input }) => versioned(db.tasks, "taskId", input, (i) => ({ addedOn: i.addedOn, plannedAt: i.plannedAt ?? null })),
  get_focus: (a) => db.focus.filter((f: any) => f.quarter === a.quarter).at(-1) ?? null,
  choose_focus: (a) => (db.focus.push({ ...a, recordedAt: now() }), db.focus.at(-1)),
  list_check_ins: (a) => db.checkIns.filter((c: any) => c.day >= a.start && c.day <= a.end),
  log_check_in: (a) => { db.checkIns = db.checkIns.filter((c: any) => !(c.goalId === a.goalId && c.day === a.day)); const c = { id: id(), loggedAt: now(), ...a }; db.checkIns.push(c); return c; },
  list_signal_ratings: (a) => db.ratings.filter((c: any) => c.day >= a.start && c.day <= a.end),
  rate_signal: (a) => { db.ratings = db.ratings.filter((c: any) => !(c.signalId === a.signalId && c.day === a.day)); const r = { id: id(), loggedAt: now(), ...a }; db.ratings.push(r); return r; },
  list_backups: () => [],
  restore_backup: () => undefined,
};
const calls: string[] = [];
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string, args: any) => {
    calls.push(cmd);
    const h = handlers[cmd];
    if (!h) throw new Error(`no handler ${cmd}`);
    return structuredClone(h(args ?? {}));
  },
}));

const tick = () => new Promise((r) => setTimeout(r, 30));
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const clickText = async (text: string) => {
  const b = $$("button").find((b) => b.textContent?.trim() === text || b.getAttribute("aria-label") === text);
  if (!b) throw new Error(`no button "${text}" in: ${document.body.textContent?.slice(0, 400)}`);
  b.click();
  await tick();
};
const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
};
const submit = async (form: HTMLFormElement) => { form.requestSubmit(); await tick(); };

describe("the interface, end to end", () => {
  it("walks the onboarding and lands on the dashboard", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 10) });
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
    Element.prototype.scrollIntoView ??= () => {};
    document.body.innerHTML = '<div id="app"></div>';
    await import("../../app/src/main.ts");
    await tick();
    const step = () => db.steps.at(-1)?.step;
    expect(step()).toBe("profile");
    await clickText("Continue");
    expect($(".note").textContent).toMatch(/name/);
    type($("input[aria-label='Your name']") as HTMLInputElement, "Sam");
    type($("input[aria-label='Your birthday']") as HTMLInputElement, "1990-04-12");
    await clickText("Continue");
    expect(step()).toBe("opening");
    expect(document.body.textContent).toContain("Welcome, Sam.");
    await clickText("Begin");
    for (let i = 0; i < 6; i++) {
      expect(step()).toBe(`reflect:${i}`);
      type($("textarea") as HTMLTextAreaElement, i === 0 ? "Work was busy, a new project. Writing kept me sane. The gym fell away." : "Some words");
      await clickText("Continue");
    }
    expect(db.answers).toHaveLength(6);
    expect(step()).toBe("memories");
    type($("input[aria-label='A new memory']") as HTMLInputElement, "Swimming in the lake");
    await submit($(".inline-form") as HTMLFormElement);
    type($("input[aria-label='A new memory']") as HTMLInputElement, "Typed but not added");
    await clickText("Continue");
    expect(db.memories.map((m: any) => m.text)).toEqual(["Swimming in the lake", "Typed but not added"]);
    expect(step()).toBe("felt");
    await clickText("Continue");
    expect(step()).toBe("felt");
    type($(".felt-score") as HTMLInputElement, "64");
    await clickText("Lock in 64");
    expect($(".felt-locked").textContent).toContain("64");
    await clickText("Continue");
    expect(step()).toBe("send-off");
    expect($(".duration").textContent).toMatch(/^Today took \d+ minutes?\.$/);
    await clickText("Start day two");
    await clickText("Begin");
    expect(step()).toBe("categories");
    const chips = $$(".chip").map((c) => c.textContent);
    expect(chips.slice(0, 3)).toEqual(["Work", "Health", "Creativity"]);
    await clickText("Work");
    await clickText("Health");
    await clickText("Remove Health");
    type($("input[aria-label='A new area']") as HTMLInputElement, "Body");
    await submit($(".inline-form") as HTMLFormElement);
    expect($$(".chosen li").map((l) => l.textContent)).toEqual(["Work", "Body"]);
    await clickText("Continue");
    expect(step()).toBe("category-felt");
    await clickText("Continue");
    expect($(".step > .note").textContent).toMatch(/each area/);
    for (const box of $$(".felt")) {
      type(box.querySelector(".felt-score") as HTMLInputElement, "55");
      type(box.querySelector(".felt-why-input") as HTMLInputElement, "Fine");
      (box.querySelector("button") as HTMLElement).click();
      await tick();
    }
    await clickText("Continue");
    expect(step()).toBe("levels");
    expect(document.body.textContent).toContain("felt 55");
    $$(".segment").find((s) => s.textContent === "Core")!.click();
    await tick();
    expect(db.categories[0].versions.at(-1).level).toBe("Core");
    await clickText("Continue");
    expect(step()).toBe("vision");
    expect(document.body.textContent).toContain("By the end of 2056 you'll be 66.");
    type($("textarea") as HTMLTextAreaElement, "A quiet house by the sea");
    await clickText("Continue");
    expect(step()).toBe("ten-year");
    expect($(".above").textContent).toContain("A quiet house by the sea");
    type($("textarea") as HTMLTextAreaElement, "Ten");
    await clickText("Back");
    expect(step()).toBe("vision");
    expect(($("textarea") as HTMLTextAreaElement).value).toBe("A quiet house by the sea");
    await clickText("Continue");
    expect(($("textarea") as HTMLTextAreaElement).value).toBe("Ten");
    await clickText("Continue");
    type($("textarea") as HTMLTextAreaElement, "Five");
    await clickText("Continue");
    expect(step()).toBe("stepping-stones");
    type($("input[aria-label='A new stepping stone']") as HTMLInputElement, "Learn to sail");
    await submit($(".inline-form") as HTMLFormElement);
    type($("input[aria-label='A new stepping stone']") as HTMLInputElement, "Save a deposit");
    await clickText("Continue");
    expect(db.trajectory.filter((t: any) => t.kind === "stepping-stone")).toHaveLength(2);
    expect(step()).toBe("goals");
    await clickText("Add a goal to Work");
    type($("input[aria-label='Name']") as HTMLInputElement, "Deep work");
    await submit($(".goal-form") as HTMLFormElement);
    expect(db.goals).toHaveLength(1);
    expect(db.goals[0].versions[0].effectiveOn).toBe("2027-01-01");
    await clickText("Add a goal to Body");
    type($("input[aria-label='Name']") as HTMLInputElement, "Words");
    const sel = $("select[aria-label=\"How it's tracked\"]") as HTMLSelectElement;
    sel.value = "concrete"; sel.dispatchEvent(new Event("change"));
    await submit($(".goal-form") as HTMLFormElement);
    expect(db.goals[1].versions[0].config.kind).toBe("concrete");
    await clickText("Add a goal to Body");
    type($("input[aria-label='Name']") as HTMLInputElement, "Book the dentist");
    const sel2 = $("select[aria-label=\"How it's tracked\"]") as HTMLSelectElement;
    sel2.value = "task"; sel2.dispatchEvent(new Event("change"));
    await submit($(".goal-form") as HTMLFormElement);
    expect(db.tasks[0].plannedAt).toBe("m");
    expect(db.tasks[0].versions[0].quarter).toBe("2027-Q1");
    await clickText("Add a Signal");
    type($("input[aria-label='Name']") as HTMLInputElement, "Energy");
    await submit($(".goal-form") as HTMLFormElement);
    expect(db.signals).toHaveLength(1);
    await clickText("Continue");
    expect(step()).toBe("focus");
    $$(".segment").find((s) => s.textContent === "Work")!.click();
    await tick();
    await clickText("Continue");
    expect(step()).toBe("reveal");
    expect($(".path").textContent).toContain("2 goals across 2 areas, leading with Work.");
    await clickText("Set the first stone");
    expect(db.meeting.finishedAt).not.toBeNull();
    expect($(".welcome").textContent).toBe("Welcome, Sam!");
    expect(document.body.textContent).toContain("Your goals start on Friday 1 January 2027.");
    expect($(".countdown").textContent).toBe("Yearly meeting today.");

    // A day in January, by rendering the dashboard again.
    vi.setSystemTime(new Date(2027, 0, 5, 10));
    const { renderDashboard } = await import("../../app/src/screens/dashboard.ts");
    const { createClient } = await import("../../app/src/data/client.ts");
    await renderDashboard($("#app"), createClient());
    await tick();
    expect($(".countdown").textContent).toBe("Quarterly meeting in 78 days, on 24 March.");
    const entries = $$(".today-panel .entry");
    expect(entries.map((e) => e.querySelector(".entry-name span")?.textContent ?? e.textContent)).toEqual(["Deep work", "Words", "Book the dentist", "Energy"]);
    await clickText("One more Deep work");
    await clickText("One more Deep work");
    expect($(".today-panel .entry .entry-count").textContent).toBe("2 of 3");
    const amount = $("input[aria-label='Words']") as HTMLInputElement;
    type(amount, "1,200");
    await tick();
    expect($$(".today-panel .entry-count")[1]!.textContent).toBe("1,200 of 1,500 words");
    expect($(".day.is-today").className).toContain("day-partial");
    $$(".today-panel .segment").find((s) => s.textContent === "7")!.click();
    await tick();
    expect($(".day.is-today").className).toContain("day-full");
    // Backfill yesterday from the calendar.
    ($$(".day").find((d) => d.getAttribute("aria-label")?.startsWith("Monday 4 January 2027")) as HTMLElement).click();
    await tick();
    expect($("dialog[open] h2").textContent).toBe("Monday 4 January 2027");
    (document.querySelector("dialog[open] button[aria-label='One less Deep work']") as HTMLElement).click();
    await tick();
    expect(db.checkIns.find((c: any) => c.day === "2027-01-04")).toMatchObject({ value: { count: 0 } });
    expect(document.querySelector("dialog[open] .entry-count")).toBeNull();
    // Right-click clears.
    const row = document.querySelector("dialog[open] .entry.logged") as HTMLElement;
    row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 5, clientY: 5 }));
    await clickText("Clear this entry");
    expect(db.checkIns.find((c: any) => c.day === "2027-01-04").value).toBeNull();
    await clickText("Close");
    // Task done.
    const box = $("input[aria-label='Book the dentist']") as HTMLInputElement;
    box.checked = true; box.dispatchEvent(new Event("change"));
    await tick();
    expect(db.tasks[0].versions.at(-1)).toMatchObject({ status: "done", doneOn: "2027-01-05" });
    // Dialogs open.
    await clickText("Settings");
    expect($("dialog[open]").textContent).toContain("Deep work");
    await clickText("Change");
    type($("dialog[open] input[aria-label='Why']") as HTMLInputElement, "More realistic");
    await submit($("dialog[open] .goal-form") as HTMLFormElement);
    expect(db.goals[0].versions.at(-1)).toMatchObject({ reason: "More realistic", effectiveOn: "2027-01-05" });
    await clickText("Close");
    await clickText("Add task");
    type($("dialog[open] input[aria-label='Name']") as HTMLInputElement, "File the taxes");
    await submit($("dialog[open] .goal-form") as HTMLFormElement);
    expect(db.tasks).toHaveLength(2);
    expect(db.tasks[1].plannedAt).toBeNull();
    await clickText("Past");
    expect($("dialog[open]").textContent).toContain("first quarterly meeting");
    expect($(".title-art").textContent).toBe("WAYSTONE");
  });
});
