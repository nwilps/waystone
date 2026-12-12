// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

/*
 * The whole interface, end to end, in a simulated page: a fresh install's
 * dashboard, both days of the onboarding started from it, then the dashboard
 * on a day in January. The Tauri commands are
 * answered by a small in-memory stand-in for the shell (`handlers`), which
 * keeps the newest entry per day the way the database's views do. The real
 * rules (triggers, checks) are tested in `test/db/` and by `cargo test`.
 * Invented example data only.
 */

const db: Record<string, any> = { profile: { name: null, birthday: null, faith: null, tradition: null }, meeting: null, meetings: [], skips: [], backupProblem: null, failNextFinish: null, folderProblem: null, steps: [], answers: [], memories: [], spots: [], felt: [], categories: [], goals: [], signals: [], tasks: [], trajectory: [], drafts: {}, focus: [], checkIns: [], ratings: [], draws: [], reports: [], settings: { reportFolder: null, earlyMeetings: false, signalsOffered: false } };
let n = 0;
const now = () => new Date(Date.now() + n++).toISOString();
const id = () => `id${n++}`;
function versioned(list: any[], key: string, input: any, extra: (i: any) => any) {
  let item = input[key] ? list.find((x) => x.id === input[key]) : null;
  if (!item) { item = { id: id(), createdAt: now(), versions: [], ...extra(input) }; list.push(item); }
  const { [key]: _, ...rest } = input;
  item.versions.push({ ...rest, id: id(), recordedAt: now(), retired: !!input.retired });
  return item;
}
const handlers: Record<string, (a: any) => any> = {
  get_profile: () => db.profile,
  set_profile: (a) => (db.profile = { ...db.profile, name: a.name.trim(), birthday: a.birthday }),
  set_faith: (a) => (db.profile = { ...db.profile, faith: a.faith, tradition: a.faith === "faith" ? a.tradition : null }),
  get_onboarding: () => ({ meeting: db.meeting, steps: db.meeting ? stepsOf(db.meeting.id) : [] }),
  begin_onboarding: (a) => { if (!db.meeting) db.meetings.push(db.meeting = { id: "m", kind: "yearly", periodStart: a.periodStart, periodEnd: a.periodEnd, startedAt: "2026-12-30T09:00:00.000Z", finishedAt: null }); return handlers.get_onboarding!(a); },
  reach_step: (a) => { const r = { step: a.step, reachedAt: now() }; db.steps.push({ ...r, meetingId: a.meetingId }); return r; },
  finish_meeting: (a) => { const m = db.meetings.find((x: any) => x.id === a.meetingId); m.finishedAt = now(); return m; },
  // Finishing and keeping the report happen together, or not at all.
  finish_meeting_with_report: (a) => {
    if (db.failNextFinish) { const why = db.failNextFinish; db.failNextFinish = null; throw new Error(why); }
    const m = db.meetings.find((x: any) => x.id === a.meetingId);
    if (m.finishedAt) throw new Error("That meeting is over.");
    m.finishedAt = now();
    db.reports.push({ meetingId: a.meetingId, fileName: a.fileName, markdown: a.markdown, writtenAt: now() });
    return { meeting: m, report: { fileName: a.fileName, path: null, problem: db.folderProblem } };
  },
  list_meeting_skips: () => db.skips,
  skip_meeting: (a) => { const s = { ...a, skippedAt: now() }; db.skips.push(s); return s; },
  get_backup_problem: () => db.backupProblem,
  list_meetings: () => db.meetings,
  get_meeting: (a) => ({ meeting: db.meetings.find((x: any) => x.id === a.meetingId), steps: stepsOf(a.meetingId) }),
  begin_meeting: (a) => {
    let m = db.meetings.find((x: any) => x.kind === a.kind && x.periodStart === a.periodStart);
    if (!m) db.meetings.push(m = { id: id(), kind: a.kind, periodStart: a.periodStart, periodEnd: a.periodEnd, startedAt: now(), finishedAt: null });
    return handlers.get_meeting!({ meetingId: m.id });
  },
  list_question_draws: (a) => db.draws.filter((d: any) => db.meetings.find((m: any) => m.id === d.meetingId).kind === a.kind),
  save_question_draw: (a) => {
    if (!db.draws.some((d: any) => d.meetingId === a.meetingId)) a.questions.forEach((q: any, position: number) => db.draws.push({ ...q, meetingId: a.meetingId, position, drawnAt: now() }));
    return db.draws.filter((d: any) => d.meetingId === a.meetingId);
  },
  get_settings: () => db.settings,
  set_early_meetings: (a) => (db.settings.earlyMeetings = a.on, db.settings),
  set_signals_offered: (a) => (db.settings.signalsOffered = a.on, db.settings),
  list_reports: () => db.reports,
  save_report: (a) => { if (!db.reports.some((r: any) => r.meetingId === a.meetingId)) db.reports.push({ ...a, writtenAt: now() }); return { fileName: a.fileName, path: null, problem: null }; },
  write_report_again: (a) => ({ fileName: db.reports.find((r: any) => r.meetingId === a.meetingId).fileName, path: null, problem: "No folder is chosen for reports yet." }),
  list_answers: (a) => db.answers.filter((x: any) => x.meetingId === a.meetingId),
  save_answer: (a) => { const e = db.answers.find((x: any) => x.prompt === a.prompt && x.meetingId === a.meetingId); if (e) e.answer = a.answer; else db.answers.push({ ...a, updatedAt: now() }); },
  list_memories: (a) => db.memories.filter((x: any) => x.meetingId === a.meetingId),
  list_all_memories: () => [...db.memories].reverse(),
  // One memory per prompt; a meeting's takes the year it reviews (ADR-0024).
  add_memory: ({ input }) => {
    const found = input.spotId ? db.memories.find((m: any) => m.spotId === input.spotId) : null;
    if (found) return Object.assign(found, { text: input.text });
    const year = input.year ?? Number(db.meetings.find((m: any) => m.id === input.meetingId).periodEnd.slice(0, 4));
    const m = { id: id(), meetingId: input.meetingId ?? null, spotId: input.spotId ?? null, text: input.text, year, onDashboard: input.onDashboard ?? true, createdAt: now() };
    db.memories.push(m);
    return m;
  },
  edit_memory: (a) => (Object.assign(db.memories.find((m: any) => m.id === a.id), { text: a.text }, a.year ? { year: a.year } : {}), undefined),
  set_memory_on_dashboard: (a) => (db.memories.find((m: any) => m.id === a.id).onDashboard = a.on, undefined),
  remove_memory: (a) => void (db.memories = db.memories.filter((m: any) => m.id !== a.id)),
  list_memory_spots: (a) => db.spots.filter((x: any) => x.meetingId === a.meetingId),
  save_memory_spots: (a) => {
    if (!db.spots.some((x: any) => x.meetingId === a.meetingId)) a.spots.forEach((x: any) => db.spots.push({ ...x, id: id(), meetingId: a.meetingId, drawnAt: now() }));
    return db.spots.filter((x: any) => x.meetingId === a.meetingId);
  },
  list_felt_scores: (a) => db.felt.filter((x: any) => x.meetingId === a.meetingId),
  enter_felt_score: ({ input }) => { const f = { categoryId: null, goalId: null, note: null, ...input, enteredAt: now() }; db.felt.push(f); return f; },
  // Felt drafts are set for good together, and the meeting's drafts cleared (ADR-0023).
  commit_felt_scores: (a) => {
    for (const s of a.scores) db.felt.push({ categoryId: null, goalId: null, note: null, ...s, meetingId: a.meetingId, enteredAt: now() });
    for (const key of Object.keys(db.drafts)) if (key.startsWith(`felt:${a.meetingId}:`)) delete db.drafts[key];
    return db.felt.filter((x: any) => x.meetingId === a.meetingId);
  },
  get_draft: (a) => db.drafts[a.key] ?? null,
  save_draft: (a) => void (a.text === null ? delete db.drafts[a.key] : (db.drafts[a.key] = a.text)),
  list_drafts: (a) => Object.entries(db.drafts).filter(([key]) => key.startsWith(a.prefix)).map(([key, text]) => ({ key, text })),
  list_categories: () => db.categories,
  save_category_version: ({ input }) => versioned(db.categories, "categoryId", { tasksPriority: "Medium", ...input }, () => ({})),
  list_goals: () => db.goals,
  save_goal_version: ({ input }) => versioned(db.goals, "goalId", input, () => ({})),
  list_signals: () => db.signals,
  save_signal_version: ({ input }) => versioned(db.signals, "signalId", input, () => ({})),
  list_trajectory: () => db.trajectory,
  save_trajectory_version: ({ input }) => {
    if (!input.itemId && input.kind !== "stepping-stone") input = { ...input, itemId: db.trajectory.find((t: any) => t.kind === input.kind && t.categoryId === (input.categoryId ?? null))?.id ?? null };
    return versioned(db.trajectory, "itemId", { position: 0, ...input }, (i) => ({ kind: i.kind, categoryId: i.categoryId ?? null, stage: i.stage ?? null }));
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
  // DEV-TOOLS (ADR-0022): temporary. Off, as in npm run app: nothing from them shows.
  dev_status: () => ({ enabled: false, scratch: false, resetTarget: null }),
};
const taxes = () => db.tasks.find((x: any) => x.versions[0].title === "File the taxes");
const stepsOf = (meetingId: string) => db.steps.filter((s: any) => s.meetingId === meetingId).map(({ meetingId: _, ...s }: any) => s);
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
/** Sets a felt-score slider from the keyboard, the way a keyboard user would: Home, then by tens, then by ones. */
const setSlider = async (value: number, slider: HTMLElement = $("[role='slider']")) => {
  const key = (k: string) => slider.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  key("Home");
  for (let i = 0; i < Math.floor(value / 10); i++) key("PageUp");
  for (let i = 0; i < value % 10; i++) key("ArrowRight");
  await tick();
};
const pickChoice = async (text: string, within: ParentNode = document) => {
  const choice = [...within.querySelectorAll<HTMLElement>(".choice, .kind-card")].find((c) => c.querySelector(".choice-text")?.textContent === text);
  if (!choice) throw new Error(`no choice "${text}"`);
  choice.click();
  await tick();
};
/** Fills every field on a reflection or question screen. */
const fillAll = (text: (i: number) => string) => $$(".step textarea").forEach((t, i) => type(t as HTMLTextAreaElement, text(i)));

describe("the interface, end to end", () => {
  it("opens a fresh install on the dashboard, empty until the first meeting", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 10) });
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
    Element.prototype.scrollIntoView ??= () => {};
    document.body.innerHTML = '<div id="app"></div>';
    await import("../../app/src/main.ts");
    await tick();
    expect($(".dashboard")).not.toBeNull();
    expect($(".welcome").textContent).toBe("Welcome!");
    // The countdown's place holds the first meeting, and nothing has begun.
    expect($(".countdown")).toBeNull();
    expect($(".meeting-call button").textContent).toBe("Start your first meeting");
    expect(calls).not.toContain("begin_onboarding");
    // Nothing to log: no entries, no counts, Signals empty, no Add task.
    expect($(".today-panel").textContent).toContain("Nothing to log yet.");
    expect($(".today-panel").textContent).toContain("SignalsNo Signals yet.");
    expect($$(".today-panel .entry, .today-panel .entry-count")).toHaveLength(0);
    expect($$("button").some((b) => b.textContent === "Add task")).toBe(false);
    expect($$("button").some((b) => b.textContent === "Dev")).toBe(false); // DEV-TOOLS (ADR-0022): temporary.
    // The calendar shows every day empty, and none opens a check-in.
    const days = $$(".calendar .day:not(.blank)") as HTMLButtonElement[];
    expect(days.length).toBeGreaterThan(27);
    expect(days.every((d) => (d as HTMLButtonElement).disabled)).toBe(true);
    expect(days.some((d) => /day-(full|partial|empty)\b/.test(d.className))).toBe(false);
    expect(calls).not.toContain("list_check_ins");
    // Settings and Past still open, with plain empty states.
    await clickText("Settings");
    expect($("dialog[open]").textContent).toContain("None yet. You set them up at your first meeting.");
    expect($("dialog[open] input[aria-label='Name']")).not.toBeNull();
    expect($$("dialog[open] button").some((b) => b.textContent?.startsWith("Add"))).toBe(false);
    await clickText("Close");
    await clickText("Past");
    expect($("dialog[open]").textContent).toContain("Nothing here yet.");
    expect($("dialog[open]").textContent).toContain("starting with your first meeting.");
    await clickText("Close");
    expect(db.meeting).toBeNull();
  });

  it("walks the onboarding from the dashboard and lands back on it", async () => {
    const step = () => db.steps.at(-1)?.step;
    await clickText("Start your first meeting");

    // Before we begin: the name, and the birth date typed in three boxes, with no picker.
    expect(step()).toBe("profile");
    expect($(".step-day").textContent).toBe("Before we begin");
    expect($("h1").textContent).toBe("Before we begin: who are you?");
    expect($("input[type='date']")).toBeNull();
    await clickText("Continue");
    expect($(".step > .note").textContent).toMatch(/name/);
    type($("input[aria-label='Your name']") as HTMLInputElement, "Sam");
    type($("input[aria-label='Day']") as HTMLInputElement, "31");
    type($("input[aria-label='Month']") as HTMLInputElement, "04");
    type($("input[aria-label='Year']") as HTMLInputElement, "1990");
    expect($(".step-profile .field .note").textContent).toBe("That date doesn't exist. Check the day and month?");
    await clickText("Continue");
    expect(step()).toBe("profile");
    type($("input[aria-label='Day']") as HTMLInputElement, "12");
    expect($(".step-profile .field .note").textContent).toBe("");
    await clickText("Continue");
    expect(db.profile).toMatchObject({ name: "Sam", birthday: "1990-04-12" });

    // The faith question, on its own screen (ADR-0021, ADR-0026).
    expect(step()).toBe("faith");
    expect($(".faith").textContent).toContain("Waystone shapes its questions to the way you live. Some of them can turn to spirituality, faith or God.");
    expect($$(".faith > .choices .choice-text").map((c) => c.textContent)).toEqual(["Leave it out", "Spiritual, not religious", "Include faith and God"]);
    await clickText("Continue");
    expect(step()).toBe("faith");
    expect($(".step > .note").textContent).toMatch(/Pick one of the three/);
    await pickChoice("Include faith and God");
    expect($$(".faith-tradition .choice-text").map((c) => c.textContent)).toEqual(["Keep it general", "Christian"]);
    await pickChoice("Spiritual, not religious");
    expect($(".faith-tradition").textContent).toBe("");
    await pickChoice("Include faith and God");
    await pickChoice("Christian");
    expect($(".step-faith").textContent).not.toMatch(/@|faith:/);
    await clickText("Continue");
    expect(db.profile).toMatchObject({ faith: "faith", tradition: "christian" });
    // With the reflections known, the memory prompts' places are drawn and kept (ADR-0024).
    expect(db.spots.length).toBeGreaterThanOrEqual(3);

    // The cairn is taught before it is used, and its words are linked only after.
    expect(step()).toBe("cairn");
    expect($("h1").textContent).toBe("The cairn");
    expect($(".step-cairn .term")).toBeNull();
    await clickText("Continue");
    expect(step()).toBe("opening");
    expect($(".step-day").textContent).toBe("First half: looking back");
    expect(document.body.textContent).toContain("Welcome, Sam.");
    expect(document.body.textContent).not.toMatch(/takes two days|Tomorrow/);
    const linked = $$(".step-opening .term").map((t) => t.textContent!.toLowerCase());
    expect(linked).toContain("meeting");
    expect(linked).toContain("cairn");
    expect(linked).not.toContain("reflection");
    expect($(".step-opening .term").getAttribute("aria-description")).toMatch(/./);
    await clickText("Begin");

    // The reflections, one a screen with a field per follow-up, and memory prompts between some.
    const PROMPTS = 13;
    const asked: string[] = [];
    let memoryPrompts = 0;
    while (step() !== "felt") {
      const now = step()!;
      if (now.startsWith("memory:")) {
        memoryPrompts += 1;
        expect($("h1").textContent).toBe("A memory");
        expect($(".step-memory").textContent).toContain("Describe one memory from 2026 in a single sentence.");
        expect($(".step-memory").textContent).toMatch(/Perhaps .+\./);
        if (memoryPrompts === 2) {
          await clickText("Skip this one");
          continue;
        }
        type($("textarea") as HTMLTextAreaElement, memoryPrompts === 1 ? "A long lunch by the lake" : `A quiet moment ${memoryPrompts}`);
        if (memoryPrompts === 3) {
          const hide = $$("label").find((l) => l.textContent?.includes("Not on the dashboard"))!.querySelector("input") as HTMLInputElement;
          hide.checked = true;
        }
        await clickText("Continue");
        continue;
      }
      const i = Number(now.slice("reflect:".length));
      expect(now).toBe(`reflect:${i}`);
      asked.push($("h1").textContent ?? "");
      if (i === 2) {
        // Left unfinished: the dashboard carries on at the very step.
        await clickText("Leave for now");
        expect($(".welcome").textContent).toBe("Welcome!");
        await clickText("Carry on with your first meeting");
        expect(step()).toBe("reflect:2");
        expect($(".step-reflect").textContent).toContain(`3 of ${PROMPTS}`);
      }
      fillAll((f) => (i === 0 && f === 0 ? "Work was busy, a new job. Writing kept me sane. The gym fell away." : `Some words ${i}.${f}`));
      await clickText("Continue");
    }
    expect(asked).toHaveLength(PROMPTS);
    expect(memoryPrompts).toBeGreaterThanOrEqual(3);
    expect(asked.some((q) => /grateful/.test(q))).toBe(true);
    expect(asked.some((q) => /still/.test(q))).toBe(true);
    expect(asked.some((q) => /God/.test(q))).toBe(true);
    expect(asked.some((q) => /Scripture/.test(q))).toBe(true);
    expect(asked.join(" ")).not.toMatch(/@/);
    // Each follow-up is its own answer, under its question's bucket.
    expect(db.answers.find((a: any) => a.prompt === "Of all the moments in the year, why do you think this is the one that stayed?")).toMatchObject({ bucket: "looking-back", answer: "Some words 0.1" });
    // The inner life: four fields drawn from its set, saved with the meeting, its heading not a field.
    const inner = db.draws.filter((d: any) => d.meetingId === "m" && d.bucket === "inner-life");
    expect(inner).toHaveLength(4);
    expect(db.answers.filter((a: any) => a.bucket === "inner-life").map((a: any) => a.prompt)).toEqual(inner.map((d: any) => d.prompt));
    // Memories: one a prompt, of this year; the skipped one kept nothing; one kept off the dashboard.
    const mine = db.memories.filter((m: any) => m.meetingId === "m");
    expect(mine).toHaveLength(memoryPrompts - 1);
    expect(mine[0]).toMatchObject({ text: "A long lunch by the lake", year: 2026, onDashboard: true });
    expect(mine[1]).toMatchObject({ onDashboard: false });

    // How the year felt: the slider, no lock. A draft until the first stone.
    expect($("h1").textContent).toBe("How 2026 felt");
    expect(document.body.textContent).not.toMatch(/lock/i);
    await clickText("Continue");
    expect(step()).toBe("felt");
    expect($(".step > .note").textContent).toMatch(/Move the slider/);
    await setSlider(64);
    expect($(".felt-number").textContent).toBe("64");
    expect($(".felt-word").textContent).toBe("good");
    await clickText("Continue");
    expect(db.felt).toHaveLength(0);
    expect(JSON.parse(db.drafts["felt:m:overall"])).toMatchObject({ score: 64 });

    // The halfway point (ADR-0028): a word to step away, what the second half holds, the time so far, and one way on.
    expect(step()).toBe("halfway");
    expect($(".duration").textContent).toMatch(/^So far: (a few minutes|about .+)\.$/);
    expect($(".step-halfway").textContent).toContain("step away");
    expect($(".step-halfway").textContent).not.toContain("Welcome back");
    expect($$("button").some((b) => b.textContent === "Stop here for now")).toBe(false);
    // Left here, it reopens here, and says welcome back.
    await clickText("Leave for now");
    await clickText("Carry on with your first meeting");
    expect(step()).toBe("halfway");
    expect($(".step-halfway").textContent).toContain("Welcome back, Sam.");
    await clickText("Begin the second half");
    expect(step()).toBe("areas-intro");
    expect($(".step-day").textContent).toBe("Second half: looking forward");
    await clickText("Continue");

    // Areas: suggestions up front, from the writing first.
    expect(step()).toBe("categories");
    expect($$(".chips-writing .chip").map((c) => c.textContent)).toEqual(["Career", "Health", "Creativity"]);
    expect($$(".chips-common .chip").map((c) => c.textContent)).toEqual(["Finances", "Relationships", "Housekeeping", "Hobbies", "Learning", "Faith", "Spirituality", "Side Projects"]);
    expect($(".area-count").textContent).toBe("Four to six is a good place to start.");
    expect($(".step-categories").textContent).toContain("Areas can be split or combined");
    // "Area" was taught on the screen before: it is linked here.
    expect($$(".step-categories .script .term").map((t) => t.textContent)).toContain("areas");
    await clickText("Career");
    await clickText("Health");
    await clickText("Remove Health");
    type($("input[aria-label='A new area']") as HTMLInputElement, "Body");
    await submit($(".inline-form") as HTMLFormElement);
    type($("input[aria-label='A new area']") as HTMLInputElement, "Gym");
    await submit($(".inline-form") as HTMLFormElement);
    expect($(".area-count").textContent).toBe("Three areas so far. Four to six is a good place to start.");
    // Gym and Body overlap: combined into one, named Body. Setup, so no reason asked.
    await clickText("Combine two areas");
    const [one, other] = $$(".merge-form select") as HTMLSelectElement[];
    one!.value = one!.querySelectorAll("option")[2]!.value; one!.dispatchEvent(new Event("change"));
    other!.value = other!.querySelectorAll("option")[1]!.value; other!.dispatchEvent(new Event("change"));
    expect(($("input[aria-label='Name of the combined area']") as HTMLInputElement).value).toBe("Gym and Body");
    type($("input[aria-label='Name of the combined area']") as HTMLInputElement, "Body");
    await submit($(".merge-form") as HTMLFormElement);
    expect($$(".chosen li").map((l) => l.textContent)).toEqual(["Career", "Body"]);
    expect(db.categories.filter((c: any) => c.versions.at(-1).retired).map((c: any) => c.versions.at(-1).reason)).toContain("Combined into Body while setting up the first meeting.");
    await clickText("Housekeeping");
    await clickText("Continue");

    // How each area felt: one area a page, on the slider.
    expect(step()).toBe("category-felt:0");
    for (const [i, name] of ["Career", "Body", "Housekeeping"].entries()) {
      expect($(".paged .progress").textContent).toBe(`Area ${i + 1} of 3`);
      expect($(".paged h2").textContent).toBe(name);
      if (i === 0) {
        await clickText("Continue");
        expect($(".step > .note").textContent).toMatch(/Move the slider/);
      }
      await setSlider(55);
      type($("textarea[aria-label='What made it feel that way?']") as HTMLTextAreaElement, "Fine");
      await clickText("Continue");
    }
    // Levels, explained on the same screen (ADR-0028), the longer words in the reminder, and never "weight".
    expect(step()).toBe("levels");
    expect($(".step-levels").textContent).toContain("Some parts of life matter more to you than others right now");
    expect($(".step-levels").textContent).not.toMatch(/weigh/i);
    expect($$(".step-levels .script .term").map((t) => t.textContent)).toContain("level");
    expect($$(".level-card .felt-mark-number").map((n) => n.textContent)).toEqual(["55", "55", "55"]);
    await pickChoice("Core", $$(".level-card")[0]!);
    expect(db.categories[0].versions.at(-1).level).toBe("Core");
    await clickText("Continue");

    // Direction, then the vision and the marks, whole-life and by area.
    expect(step()).toBe("direction");
    expect($(".path-diagram")).not.toBeNull();
    await clickText("Continue");
    expect(step()).toBe("vision");
    expect(document.body.textContent).toContain("By the end of 2056 you'll be 66.");
    type($("textarea[aria-label='Your 30-year vision']") as HTMLTextAreaElement, "A quiet house by the sea");
    type($("textarea[aria-label='Your 30-year vision, for Career']") as HTMLTextAreaElement, "Work I'm proud of, on my own terms");
    await clickText("Continue");
    expect(step()).toBe("toward-ten");
    // The line written one step before, quoted (ADR-0028).
    expect($(".step-toward-ten .above").textContent).toContain("A quiet house by the sea");
    await clickText("Continue");
    expect(step()).toBe("ten-year");
    expect($(".above").textContent).toContain("A quiet house by the sea");
    type($("textarea[aria-label='Your 10-year mark']") as HTMLTextAreaElement, "Ten");
    await clickText("Back");
    await clickText("Back");
    expect(step()).toBe("vision");
    expect(($("textarea[aria-label='Your 30-year vision']") as HTMLTextAreaElement).value).toBe("A quiet house by the sea");
    await clickText("Continue");
    await clickText("Continue");
    expect(($("textarea[aria-label='Your 10-year mark']") as HTMLTextAreaElement).value).toBe("Ten");
    await clickText("Continue");
    expect(step()).toBe("toward-five");
    expect($(".step-toward-five .above").textContent).toContain("Ten");
    await clickText("Continue");
    type($("textarea[aria-label='Your 5-year mark']") as HTMLTextAreaElement, "Five");
    type($("textarea[aria-label='Your 5-year mark, for Career']") as HTMLTextAreaElement, "Run my own studio");
    await clickText("Continue");
    expect(db.trajectory.find((t: any) => t.kind === "five-year" && t.categoryId === db.categories[0].id).versions.at(-1).text).toBe("Run my own studio");

    // Stepping stones: explained, then two stages in time, now to five years first (ADR-0028), three at most each.
    expect(step()).toBe("stones-intro");
    expect($(".step-stones-intro").textContent).toContain("bakery");
    await clickText("Continue");
    expect(step()).toBe("stones-near");
    expect($$(".stone-field")).toHaveLength(3);
    expect($$(".stone-example")).toHaveLength(3);
    // The mark the stones lead to, quoted at the top.
    expect($(".step-stones-near .stone-path .above").textContent).toContain("Five");
    expect($(".step-stones-near").textContent).toContain("Your Core areas: Career.");
    type($("input[aria-label='Stepping stone 1']") as HTMLInputElement, "Learn to sail");
    type($("input[aria-label='Stepping stone 2']") as HTMLInputElement, "Save a deposit");
    await clickText("Continue");
    expect(step()).toBe("stones-far");
    expect($(".step-stones-far .stone-path .above").textContent).toContain("Ten");
    type($("input[aria-label='Stepping stone 1']") as HTMLInputElement, "Move to the coast");
    await clickText("Continue");
    const stones = db.trajectory.filter((t: any) => t.kind === "stepping-stone");
    expect(stones.map((t: any) => [t.stage, t.versions.at(-1).text])).toEqual([["near", "Learn to sail"], ["near", "Save a deposit"], ["far", "Move to the coast"]]);

    // Goals: explained first, then one area a screen (ADR-0028).
    expect(step()).toBe("goals-intro");
    await clickText("Continue");
    expect(step()).toBe("area-goals:0");
    expect($(".paged .progress").textContent).toBe("Area 1 of 3");
    const picture = "Picture the end of 2027. What is one thing that would tell you Career went well?";
    type($(`textarea[aria-label='${picture}']`) as HTMLTextAreaElement, "Fewer meetings, more deep work.");
    // The area's 5-year line and the nearest stepping stone, quoted.
    expect($(".quotes").textContent).toContain("Run my own studio");
    expect($(".quotes").textContent).toContain("Learn to sail");
    // Six cards, plain names, one example each; no area, priority or Elevated here.
    expect($$(".kind-card .choice-text").map((c) => c.textContent)).toEqual(["Do it often", "Do it less", "Hit a number", "Show up, then rate it", "Rate how I did", "Just get it done"]);
    expect($$(".kind-card")[0]!.textContent).toContain("Gym 3 times a week");
    expect($(".goal-composer select[aria-label='Area']")).toBeNull();
    expect($(".goal-composer").textContent).not.toMatch(/priority|Elevate/i);
    // A sentence first, then a card, then only that card's blanks.
    expect($(".fill-in")).toBeNull();
    await submit($(".goal-composer") as HTMLFormElement);
    expect($(".goal-composer .note").textContent).toBe("Write the goal in a sentence first.");
    type($("input[aria-label='Your goal, in one sentence']") as HTMLInputElement, "Deep work");
    await submit($(".goal-composer") as HTMLFormElement);
    expect($(".goal-composer .note").textContent).toBe("Pick the card that fits how you would track it.");
    await pickChoice("Do it often");
    expect(($(".fill-in input[aria-label='How many']") as HTMLInputElement).value).toBe("3");
    expect(($(".fill-in select") as HTMLSelectElement).value).toBe("week");
    expect($(".goal-composer .meaning").textContent).toBe("100 = Deep work 3 times a week, every week of the quarter.");
    await submit($(".goal-composer") as HTMLFormElement);
    expect(db.goals[0].versions[0]).toMatchObject({ effectiveOn: "2027-01-01", categoryId: db.categories[0].id, priority: "Medium", config: { style: "frequency", times: 3, per: "week" } });
    expect(db.goals[0].versions[0].elevated).toBeUndefined();
    // A finished goal is a small row; another can be added.
    expect($$(".paged .plan-item").map((r) => r.firstChild!.firstChild!.textContent)).toEqual(["Deep work"]);
    expect($(".goal-composer")).toBeNull();
    await clickText("Continue");
    expect($(".paged h2").textContent).toBe("Body");
    type($("input[aria-label='Your goal, in one sentence']") as HTMLInputElement, "Words");
    await pickChoice("Hit a number");
    type($(".fill-in input[aria-label='Days a week']") as HTMLInputElement, "3");
    expect($(".goal-composer .meaning").textContent).toMatch(/^100 = 500 words a session over 3 sessions a week/);
    await submit($(".goal-composer") as HTMLFormElement);
    // Rate how I did: where you are now makes the target, two above (ADR-0028).
    await clickText("Add another goal");
    type($("input[aria-label='Your goal, in one sentence']") as HTMLInputElement, "Handling conflict");
    await pickChoice("Rate how I did");
    expect($(".fill-in").textContent).toContain("Your target: 8 out of 10.");
    type($(".fill-in input[aria-label='Where you are now, 1 to 10']") as HTMLInputElement, "4");
    expect($(".fill-in").textContent).toContain("Your target: 6 out of 10, two above where you are now.");
    await submit($(".goal-composer") as HTMLFormElement);
    const conflict = () => db.goals.find((g: any) => g.versions[0].name === "Handling conflict");
    expect(conflict().versions.at(-1).config).toEqual({ style: "rating", cadence: "weekly", target: 6, start: 4 });
    // Changed in place to a one-off: it becomes a task, and the goal is let go.
    await clickText("Change Handling conflict");
    await pickChoice("Just get it done");
    await submit($(".goal-composer") as HTMLFormElement);
    expect(conflict().versions.at(-1).retired).toBe(true);
    expect(db.tasks.map((x: any) => [x.versions.at(-1).title, x.plannedAt, x.versions.at(-1).status])).toEqual([["Handling conflict", "m", "open"]]);
    await clickText("Remove Handling conflict");
    expect(db.tasks[0].versions.at(-1).status).toBe("dropped");
    // More than an area holds well, for the load check to notice.
    for (const extra of ["Extra 1", "Extra 2", "Extra 3", "Extra 4"]) {
      await clickText("Add another goal");
      type($("input[aria-label='Your goal, in one sentence']") as HTMLInputElement, extra);
      await pickChoice("Do it often");
      await submit($(".goal-composer") as HTMLFormElement);
    }
    expect($(".goal-count").textContent).toMatch(/^That's 5\. You can keep them all; starting with fewer tends to last/);
    // A sentence started and not kept is said, not lost.
    await clickText("Add another goal");
    type($("input[aria-label='Your goal, in one sentence']") as HTMLInputElement, "Half a thought");
    await clickText("Continue");
    expect($(".step > .note").textContent).toBe("Keep the goal you have started, or clear its sentence, before moving on.");
    await clickText("Never mind");
    await clickText("Continue");
    expect($(".paged h2").textContent).toBe("Housekeeping");
    // Housekeeping, with no goal: Continue moves on, and nothing nags.
    await clickText("Continue");
    expect($(".step > .note").textContent).toBe("");
    // No Signals here: they come later (ADR-0026).
    expect(step()).toBe("focus");
    expect(db.signals).toHaveLength(0);

    // The focus: optional, none chosen until another is.
    expect($(".step-focus .choice[aria-pressed='true'] .choice-text").textContent).toBe("No focus this quarter");
    await clickText("Back");
    expect($(".paged h2").textContent).toBe("Housekeeping");
    await clickText("Continue");
    expect(step()).toBe("focus");
    await pickChoice("Career");
    await clickText("Continue");

    // Order what matters (ADR-0028): optional, every goal in Medium to start, moved with its buttons.
    expect(step()).toBe("order");
    const group = (name: string) => $$(".priority-group").find((g) => g.querySelector("h3")!.textContent === name)!;
    expect(group("Medium").querySelectorAll(".priority-goal")).toHaveLength(6);
    expect(group("High").querySelectorAll(".priority-goal")).toHaveLength(0);
    await clickText("Move Deep work up");
    expect(group("High").textContent).toContain("Deep work");
    expect(db.goals[0].versions.at(-1).priority).toBe("High");
    await clickText("Move Extra 3 down");
    expect(group("Low").textContent).toContain("Extra 3");
    await clickText("Continue");

    // Elevate a goal: optional, and said to be; at most one.
    expect(step()).toBe("elevate");
    expect($(".step-elevate").textContent).toContain("You don't need to do this.");
    expect($(".step-elevate .choice[aria-pressed='true'] .choice-text").textContent).toBe("No, leave them as they are");
    await pickChoice("Words");
    await pickChoice("Deep work");
    await tick();
    const elevated = () => db.goals.filter((g: any) => g.versions.at(-1).elevated).map((g: any) => g.versions.at(-1).name);
    expect(elevated()).toEqual(["Deep work"]);
    // And let go again: none is the choice.
    await pickChoice("No, leave them as they are");
    await tick();
    expect(elevated()).toEqual([]);
    await clickText("Continue");

    // The load check, as a card; trimming waits behind "Let me lighten it".
    expect(step()).toBe("load");
    expect($$(".load-card tbody tr")).toHaveLength(3);
    expect($$(".load-card tbody tr")[1]!.querySelectorAll(".dot")).toHaveLength(5);
    expect($$(".load-card tbody tr")[2]!.textContent).toContain("watching this quarter");
    expect($(".load-card tfoot").textContent).toBe("6 goals across 3 areas.");
    expect($(".step-load").textContent).toContain("Does this feel like a fair amount to carry through the next three months?");
    expect(($(".lighten") as HTMLElement).hidden).toBe(true);
    await clickText("Let me lighten it");
    expect($(".lighten").textContent).toContain("Body has 5 goals. One or two is plenty to start there; the rest can wait for a quarterly.");
    await clickText("Trim Extra 4");
    expect($(".load-card tfoot").textContent).toBe("5 goals across 3 areas.");
    await clickText("Yes, this feels right");

    // The review: plain Edit buttons whose names say what they edit; Areas and Levels apart.
    expect(step()).toBe("review");
    const edits = $$(".step-review .edit-link");
    expect(edits.every((b) => b.textContent!.trim() === "Edit")).toBe(true);
    expect(edits.map((b) => b.getAttribute("aria-label"))).toEqual(expect.arrayContaining(["Edit the areas", "Edit the levels", "Edit how each area felt", "Edit how the year felt", "Edit the vision", "Edit the goals for Body"]));
    const review = $(".step-review").textContent!;
    for (const part of ["Sam", "Career Core, the focus", "A quiet house by the sea", "Career: Work I'm proud of, on my own terms", "Ten", "Five", "Move to the coast", "Learn to sail", "Save a deposit", "Goals for 2027", "Deep work", "100 = Deep work 3 times a week", "High: Deep work", "Low: Extra 3", "No goal elevated."]) {
      expect(review).toContain(part);
    }
    expect(review).toContain("Housekeeping, watching this quarter");
    expect(review).toContain("No goals yet: watching this quarter.");
    expect(review).toContain("Your felt scores settle when the stone is laid.");
    expect(review).not.toMatch(/NaN|undefined|Signals/);
    // Felt scores can still change, right up to the stone.
    await clickText("Edit how the year felt");
    expect(step()).toBe("felt");
    expect($(".felt-number").textContent).toBe("64");
    $("[role='slider']").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await clickText("Back to the review");
    expect(step()).toBe("review");
    await clickText("Edit the goals for Body");
    expect($(".paged h2").textContent).toBe("Body");
    await clickText("Remove Extra 1");
    await clickText("Remove Extra 2");
    await clickText("Remove Extra 3");
    await clickText("Back to the review");
    expect($(".step-review").textContent).not.toContain("Extra");
    await clickText("Edit the vision");
    type($("textarea[aria-label='Your 30-year vision']") as HTMLTextAreaElement, "A quiet house by the sea, near friends");
    await clickText("Back to the review");
    expect($(".step-review").textContent).toContain("A quiet house by the sea, near friends");
    expect($$("button").some((b) => b.textContent === "Back to the review")).toBe(false);
    await clickText("Lay the first stone");

    // The stone sets the felt scores for good (ADR-0023), then the report is kept.
    expect(db.meeting.finishedAt).not.toBeNull();
    expect(db.felt.map((f: any) => [f.scope, f.score])).toEqual([["overall", 65], ["category", 55], ["category", 55], ["category", 55]]);
    expect(Object.keys(db.drafts).filter((k) => k.startsWith("felt:"))).toEqual([]);
    expect($("h1").textContent).toBe("Your first stone is laid.");
    expect($(".path").textContent).toContain("2 goals across 3 areas, leading with Career.");
    expect($(".step-laid .duration").textContent).toMatch(/^Your first meeting took (a few minutes|about .+)\.$/);
    expect(db.reports).toHaveLength(1);
    const md = db.reports[0].markdown;
    expect(md).toContain("# This year's stone: 2026");
    expect(md).toContain("Felt scores only");
    expect(md).toContain("| **Overall** | 65 |");
    expect(md).toContain("| Housekeeping | 55 | Fine |");
    expect(md).toContain(picture);
    // Each follow-up sits under its own question.
    const [q, f, next] = ["Think of one moment from this year", "Of all the moments in the year", "Think back to a day this year"].map((t) => md.indexOf(t));
    expect(q).toBeGreaterThan(0);
    expect(q < f! && f! < next!).toBe(true);
    expect(md).toContain("Did a prayer or a passage of Scripture stay with you this year?");
    expect(md).toContain("**From 2026**\n\n- A long lunch by the lake");
    expect(md).toContain("  - Career: Work I'm proud of, on my own terms");
    expect(md).toContain("- **Stepping stones, five to ten years:**\n  - Move to the coast");
    expect(md).toContain("**Housekeeping** (Important)\n\n- No goals yet: watching it this quarter.");
    expect(md).not.toContain("Gym");
    expect(md).not.toContain("1990");
    expect(md).not.toMatch(/NaN|@spiritual|@faith/);
    await clickText("Back to the dashboard");
    expect($(".welcome").textContent).toBe("Welcome, Sam!");
    expect(document.body.textContent).toContain("Your goals start on Friday 1 January 2027.");
    expect($(".countdown").textContent).toBe("Quarterly meeting in 84 days, on 24 March.");
    // One memory a day; never one kept off the dashboard.
    expect($(".memory-of-the-day .memory")).not.toBeNull();
    for (let i = 0; i < 4; i++) {
      expect($(".memory-of-the-day .memory").textContent).not.toContain("A quiet moment 3");
      await clickText("Another memory");
    }

    // A day in January, by rendering the dashboard again.
    vi.setSystemTime(new Date(2027, 0, 5, 10));
    const { renderDashboard } = await import("../../app/src/screens/dashboard.ts");
    const { createClient } = await import("../../app/src/data/client.ts");
    // The automatic backup failed as the app opened: it still opens, and says so quietly.
    db.backupProblem = "The backups folder couldn't be made (disk full).";
    await renderDashboard($("#app"), createClient());
    await tick();
    expect($(".backup-problem").textContent).toContain("Today's automatic backup couldn't be made. The backups folder couldn't be made (disk full).");
    db.backupProblem = null;
    await renderDashboard($("#app"), createClient());
    await tick();
    expect($(".backup-problem")).toBeNull();
    expect($(".countdown").textContent).toBe("Quarterly meeting in 78 days, on 24 March.");
    // The first check-in offers Signals (ADR-0026): Energy, Mood, Sleep, or one's own.
    expect($(".signal-offer").textContent).toContain("A Signal is something you notice each day");
    expect($$(".signal-offer .choice-text").map((c) => c.textContent)).toEqual(["Energy", "Mood", "Sleep"]);
    await pickChoice("Energy", $(".signal-offer"));
    type($("input[aria-label='A Signal of your own']") as HTMLInputElement, "Calm");
    await clickText("Start rating these");
    expect(db.signals.map((x: any) => x.versions[0].name)).toEqual(["Energy", "Calm"]);
    expect(db.settings.signalsOffered).toBe(true);
    expect($(".signal-offer")).toBeNull();
    const entries = $$(".today-panel .entry");
    expect(entries.map((e) => e.querySelector(".entry-name span")?.textContent ?? e.textContent)).toEqual(["Deep work", "Words", "Energy", "Calm"]);
    await clickText("One more Deep work");
    await clickText("One more Deep work");
    expect($(".today-panel .entry .entry-count").textContent).toBe("2 of 3");
    const amount = $("input[aria-label='Words']") as HTMLInputElement;
    type(amount, "1,200");
    await tick();
    expect($$(".today-panel .entry-count")[1]!.textContent).toBe("1,200 of 1,500 words");
    expect($(".day.is-today").className).toContain("day-partial");
    for (const signal of ["Energy", "Calm"]) {
      $$(".today-panel .entry").find((e) => e.querySelector(".entry-name span")?.textContent === signal)!.querySelectorAll<HTMLElement>(".segment")[6]!.click();
      await tick();
    }
    expect($(".day.is-today").className).toContain("day-full");
    // Backfill yesterday from the calendar.
    ($$(".day").find((d) => d.getAttribute("aria-label")?.startsWith("Monday 4 January 2027")) as HTMLElement).click();
    await tick();
    expect($("dialog[open] h2").textContent).toBe("Monday 4 January 2027");
    (document.querySelector("dialog[open] button[aria-label='One less Deep work']") as HTMLElement).click();
    await tick();
    expect(db.checkIns.find((c: any) => c.day === "2027-01-04")).toMatchObject({ value: { count: 0 } });
    const row = document.querySelector("dialog[open] .entry.logged") as HTMLElement;
    row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 5, clientY: 5 }));
    await clickText("Clear this entry");
    expect(db.checkIns.find((c: any) => c.day === "2027-01-04").value).toBeNull();
    await clickText("Close");
    // Settings: the faith preference, and Elevated there for any goal.
    await clickText("Settings");
    expect($("dialog[open]").textContent).toContain("Deep work");
    const pressed = () => $$("dialog[open] .choice[aria-pressed='true'] .choice-text").map((c) => c.textContent);
    expect(pressed()).toEqual(["Include faith and God", "Christian"]);
    await pickChoice("Leave it out", $("dialog[open]"));
    expect(db.profile).toMatchObject({ faith: "none", tradition: null });
    await clickText("Change Deep work");
    expect($("dialog[open] input[aria-label='Elevated']")).not.toBeNull();
    type($("dialog[open] input[aria-label='Why']") as HTMLInputElement, "More realistic");
    await submit($("dialog[open] .goal-form") as HTMLFormElement);
    expect(db.goals[0].versions.at(-1)).toMatchObject({ reason: "More realistic", effectiveOn: "2027-01-05" });
    await clickText("Close");
    // One-off tasks come from the dashboard.
    await clickText("Add task");
    type($("dialog[open] input[aria-label='Name']") as HTMLInputElement, "File the taxes");
    await submit($("dialog[open] .goal-form") as HTMLFormElement);
    // The one dropped while setting up the first meeting stays, dropped, on the record.
    expect(db.tasks.filter((x: any) => x.versions.at(-1).status === "open")).toHaveLength(1);
    expect(taxes().plannedAt).toBeNull();
    // A memory added from the dashboard: no meeting, this year to start.
    await clickText("Add a memory");
    type($("dialog[open] textarea") as HTMLTextAreaElement, "First snow on the hills");
    await submit($("dialog[open] .memory-form") as HTMLFormElement);
    expect(db.memories.at(-1)).toMatchObject({ meetingId: null, year: 2027, text: "First snow on the hills", onDashboard: true });
    // The memory of the day is shown with its year (ADR-0024).
    const ofTheDay = db.memories.find((m: any) => m.text === $("blockquote.memory p").textContent);
    expect(ofTheDay).toBeDefined();
    expect($("blockquote.memory .memory-year").textContent).toBe(String(ofTheDay.year));
    // Past: the stones, and the pool of every memory with its year and where it came from.
    await clickText("Past");
    expect($("dialog[open]").textContent).toContain("first quarterly meeting");
    expect($("dialog[open] .past-stone").textContent).toContain("The first meeting");
    const pool = $("dialog[open] .memories-pool").textContent!;
    expect(pool).toContain("First snow on the hills 2027 · Added on the dashboard");
    expect(pool).toContain("A long lunch by the lake 2026 · From the first meeting");
    expect(pool).toContain("not on the dashboard");
    // One added from the dashboard can be changed: its words and its year.
    await clickText('Change "First snow on the hills"');
    type($$("dialog[open]").at(-1)!.querySelector("input[aria-label='The year it belongs to']") as HTMLInputElement, "2026");
    await submit($$("dialog[open]").at(-1)!.querySelector(".memory-form") as HTMLFormElement);
    expect(db.memories.at(-1)).toMatchObject({ text: "First snow on the hills", year: 2026 });
    expect($("dialog[open] .memories-pool").textContent).toContain("First snow on the hills 2026 · Added on the dashboard");
    await clickText("Write it again");
    expect($("dialog[open] .past-stone .note").textContent).toMatch(/No folder is chosen/);
    await clickText("Close");
    expect($(".title-art").getAttribute("aria-label")).toBe("Waystone");
  }, 20_000); // The whole onboarding, every screen: longer than the default five seconds.

  it("holds the first quarterly meeting, resumes it where it was left, and lays a small stone", async () => {
    const { renderDashboard } = await import("../../app/src/screens/dashboard.ts");
    const { createClient } = await import("../../app/src/data/client.ts");
    const { DRAW } = await import("../../app/src/logic/draw.ts");
    const step = () => db.steps.at(-1)?.step;
    // Not open yet in mid-March, unless Settings lets it start early.
    vi.setSystemTime(new Date(2027, 2, 15, 10));
    await renderDashboard($("#app"), createClient());
    await tick();
    expect($(".countdown").textContent).toBe("Quarterly meeting in 9 days, on 24 March.");
    expect($$("button").some((b) => b.textContent?.includes("early"))).toBe(false);
    db.settings.earlyMeetings = true;
    await renderDashboard($("#app"), createClient());
    await tick();
    expect($$("button").some((b) => b.textContent === "Start the Q1 2027 meeting early")).toBe(true);
    db.settings.earlyMeetings = false;

    vi.setSystemTime(new Date(2027, 2, 24, 10));
    // A goal rated 1 to 10, set in Settings to start with next quarter, from a starting rating of 4 (ADR-0028).
    const body = db.categories.find((c: any) => c.versions.at(-1).name === "Body");
    const rated = handlers.save_goal_version!({ input: { goalId: null, categoryId: body.id, name: "Handling conflict", priority: "Medium", style: "rating", config: { style: "rating", cadence: "weekly", target: 6, start: 4 }, effectiveOn: "2027-03-29", reason: "Worth working on" } });
    db.checkIns.push({ id: id(), goalId: rated.id, day: "2027-03-14", value: { rating: 5 }, loggedAt: now() }, { id: id(), goalId: rated.id, day: "2027-03-21", value: { rating: 6 }, loggedAt: now() });
    await renderDashboard($("#app"), createClient());
    await tick();
    expect($(".countdown").textContent).toBe("Your Q1 2027 meeting is ready.");
    await clickText("Start the meeting");
    const meeting = db.meetings.at(-1);
    expect(meeting).toMatchObject({ kind: "quarterly", periodStart: "2027-01-04" });
    // The draw and the memory prompts are saved when the meeting starts (ADR-0016, ADR-0024).
    expect(db.draws.filter((d: any) => d.meetingId === meeting.id)).toHaveLength(DRAW.count.quarterly);
    expect(db.spots.filter((x: any) => x.meetingId === meeting.id).length).toBeGreaterThanOrEqual(3);
    // Drawn as the preference now says: leave it out, so nothing spiritual or of faith.
    const { parsePrompts } = await import("../../app/src/logic/content.ts");
    const { readFileSync } = await import("node:fs");
    const tagged = new Set(parsePrompts(readFileSync("content/meetings/quarterly-pool.txt", "utf8")).filter((p) => p.tags.length > 0).map((p) => p.text));
    expect(tagged.size).toBeGreaterThan(0);
    expect(db.draws.filter((d: any) => d.meetingId === meeting.id && tagged.has(d.prompt))).toEqual([]);
    expect(step()).toBe("opening");
    expect(document.body.textContent).toContain("Welcome back, Sam.");
    await clickText("Begin");
    // The questionnaire first, then the drawn questions, with memory prompts between.
    const asked: string[] = [];
    let memories = 0;
    while (step()?.startsWith("question:") || step()?.startsWith("memory:")) {
      if (step()!.startsWith("memory:")) {
        memories += 1;
        if (memories === 1) type($("textarea") as HTMLTextAreaElement, "A long walk on the first warm day");
        await clickText(memories === 1 ? "Continue" : "Skip this one");
        continue;
      }
      asked.push($("h1").textContent!);
      fillAll(() => `Answer ${asked.length}`);
      await clickText("Continue");
    }
    expect(memories).toBeGreaterThanOrEqual(3);
    expect(asked.slice(-DRAW.count.quarterly)).toEqual(db.draws.filter((d: any) => d.meetingId === meeting.id).map((d: any) => d.prompt));
    expect(step()).toBe("felt-overall");
    expect(document.body.textContent).not.toMatch(/lock/i);
    await setSlider(70);
    await clickText("Continue");
    expect(step()).toBe("felt-categories:0");
    expect($(".paged h2").textContent).toBe("Career");

    // Leave, and come back to the very same page.
    await clickText("Leave for now");
    expect($(".countdown").textContent).toBe("Your meeting is waiting where you left it.");
    await clickText("Carry on with the meeting");
    expect($(".paged h2").textContent).toBe("Career");
    for (let i = 0; i < 3; i++) {
      await setSlider(60);
      await clickText("Continue");
    }
    expect(step()).toBe("felt-goals:0");
    expect($$(".felt-name").map((n) => n.textContent)).toEqual(["Deep work"]);
    await setSlider(50);
    await clickText("Continue");
    expect($$(".felt-name").map((n) => n.textContent)).toEqual(["Words"]);
    await setSlider(50);
    await clickText("Continue");
    // Nothing is set yet: they are drafts until the calm screen before the reveal.
    expect(db.felt.filter((f: any) => f.meetingId === meeting.id)).toHaveLength(0);
    expect(step()).toBe("commit");
    expect($("h1").textContent).toBe("Before the reveal");
    await clickText("Show what I tracked");
    expect(db.felt.filter((f: any) => f.meetingId === meeting.id).map((f: any) => f.scope)).toEqual(["overall", "category", "category", "category", "goal", "goal"]);

    // The reveal: overall first, then the areas, then the goals.
    expect(step()).toBe("reveal");
    expect($$(".reveal li")).toHaveLength(0);
    await clickText("Show the rest");
    const kinds = $$(".reveal li").map((l) => l.className.replace("reveal-row ", ""));
    expect(kinds.slice(0, 6)).toEqual(["reveal-overall", "reveal-area", "reveal-area", "reveal-area", "reveal-goal", "reveal-goal"]);
    expect($(".reveal-overall").textContent).toContain("felt70");
    // Housekeeping had no goals: watched, shown plainly, not a missing or bad score.
    const home = $$(".reveal-area").find((r) => r.querySelector(".reveal-name")?.textContent === "Housekeeping")!;
    expect(home.querySelector(".reveal-words")!.textContent).toBe("Watched, with no goals: nothing to track, and that's fine.");
    expect($(".reveal").textContent).not.toMatch(/NaN/);
    // Going back, the felt scores show where they were set, and can't be moved.
    await clickText("Back");
    expect(step()).toBe("commit");
    expect($(".step-commit").textContent).toContain("Your felt scores are set.");
    await clickText("Continue");
    expect(step()).toBe("reveal");
    await clickText("Continue");

    // The task still open is carried forward or dropped, with why.
    expect(step()).toBe("tasks");
    expect($(".task-review").textContent).toContain("File the taxes");
    await clickText("Continue");
    expect(step()).toBe("tasks");
    await clickText("Carry forward");
    expect($(".task-decision .note").textContent).toMatch(/why/);
    type($("input[aria-label='Why, for File the taxes']") as HTMLInputElement, "Waiting on a form");
    await clickText("Carry forward");
    expect(taxes().versions.at(-1)).toMatchObject({ quarter: "2027-Q2", status: "open", reason: "Waiting on a form", meetingId: meeting.id });
    await clickText("Continue");

    // Does each target still fit? (ADR-0028) The growth since it was set, then keep it, or one up or down, with why.
    expect(step()).toBe("targets");
    expect($(".step-targets").textContent).toContain("You started at 4; lately you've been around 6.");
    expect($$(".step-targets .segment").map((b) => b.textContent)).toEqual(["Keep 6", "Raise to 7", "Lower to 5"]);
    $$(".step-targets .segment").find((b) => b.textContent === "Raise to 7")!.click();
    await tick();
    expect($(".step-targets").textContent).toContain("Target raised from 6 to 7.");
    await clickText("Continue");
    expect($(".step > .note").textContent).toMatch(/why/);
    type($("input[aria-label='Why the change, for Handling conflict']") as HTMLInputElement, "Six came easily");
    await clickText("Continue");
    expect(rated.versions.at(-1)).toMatchObject({ config: { style: "rating", cadence: "weekly", target: 7, start: 4 }, effectiveOn: "2027-03-29", meetingId: meeting.id, reason: "Six came easily" });
    // Back again: the choice is one step from where it began, and keeping it adds nothing more.
    await clickText("Back");
    expect(step()).toBe("targets");
    expect($(".step-targets .segment[aria-pressed='true']").textContent).toBe("Raise to 7");
    const versions = rated.versions.length;
    await clickText("Continue");
    expect(rated.versions).toHaveLength(versions);

    // A change at the meeting needs a reason, and takes effect next quarter.
    expect(step()).toBe("changes");
    await clickText("Change Career");
    type($("input[aria-label='Area name']") as HTMLInputElement, "Craft");
    await submit($(".goal-form") as HTMLFormElement);
    expect($(".goal-form .note").textContent).toMatch(/why/);
    type($(".goal-form input[aria-label='Why']") as HTMLInputElement, "It is more than the job");
    await submit($(".goal-form") as HTMLFormElement);
    expect(db.categories[0].versions.at(-1)).toMatchObject({ name: "Craft", effectiveOn: "2027-03-29", meetingId: meeting.id, reason: "It is more than the job" });
    await clickText("Continue");

    expect(step()).toBe("focus");
    await clickText("Continue");
    expect($(".step > .note").textContent).toMatch(/Pick/);
    $$(".segment").find((b) => b.textContent === "Body")!.click();
    await clickText("Continue");
    expect($(".step > .note").textContent).toMatch(/why/);
    type($("input[aria-label='Why this focus']") as HTMLInputElement, "The gym fell away");
    await clickText("Continue");
    expect(db.focus.at(-1)).toMatchObject({ quarter: "2027-Q2", reason: "The gym fell away", meetingId: meeting.id });

    expect(step()).toBe("close");
    // If keeping the report fails, the meeting stays open and the button works again.
    db.failNextFinish = "The disk is full.";
    await clickText("Lay the stone");
    expect(meeting.finishedAt).toBeNull();
    expect(db.reports.some((r: any) => r.meetingId === meeting.id)).toBe(false);
    expect($(".step > .note").textContent).toContain("The disk is full.");
    // The folder can't take the file: Waystone's copy is kept, and it says so quietly.
    db.folderProblem = "The file couldn't be written (no space left).";
    await clickText("Lay the stone");
    db.folderProblem = null;
    expect(meeting.finishedAt).not.toBeNull();
    expect($("h1").textContent).toBe("A small stone is laid.");
    expect($(".step-laid .duration").textContent).toMatch(/^This meeting took (a few minutes|about .+)\.$/);
    expect($(".report-status").textContent).toBe("The file couldn't be written (no space left). Waystone keeps its own copy, so nothing is lost.");
    const report = db.reports.find((r: any) => r.meetingId === meeting.id);
    expect(report.fileName).toBe("2027-03-24 Waystone, a small stone (Q1 2027).md");
    expect(report.markdown).toContain("# A small stone: Q1 2027");
    expect(report.markdown).toContain("| **Overall** | 70 |");
    expect(report.markdown).toContain("| Housekeeping | 60 | – | Watched, with no goals: nothing to track, and that's fine. |");
    expect(report.markdown).not.toMatch(/NaN/);
    expect(report.markdown).toContain("Answer 1");
    // The meeting's memory, under the year the meeting looked back on (ADR-0024).
    expect(report.markdown).toContain("**From 2027**\n\n- A long walk on the first warm day");
    expect(report.markdown).toContain("Career changed 29 Mar: renamed to Craft: It is more than the job");
    expect(report.markdown).toContain("Carried the task File the taxes forward to Q2 2027: Waiting on a form");
    expect(report.markdown).toContain("The focus: **Body**.");
    expect(report.markdown).not.toContain("Elevated");
    expect(report.markdown).not.toMatch(/1990|04-12|12 April/);
    await clickText("Back to the dashboard");
    expect($(".countdown").textContent).toBe("Quarterly meeting in 91 days, on 23 June.");
  });

  it("holds the yearly meeting in two halves, sharpening the trajectory with reasons", async () => {
    const { renderDashboard } = await import("../../app/src/screens/dashboard.ts");
    const { createClient } = await import("../../app/src/data/client.ts");
    const step = () => db.steps.at(-1)?.step;
    vi.setSystemTime(new Date(2027, 11, 30, 10));
    await renderDashboard($("#app"), createClient());
    await tick();
    // The quarterlies since March were never held: none has vanished
    // (ADR-0019). Each waits, oldest first, until held or skipped with why.
    for (const quarter of ["Q2 2027", "Q3 2027", "Q4 2027"]) {
      expect($(".countdown").textContent).toMatch(new RegExp(`^Your ${quarter} meeting is waiting\\.`));
      expect($$("button").some((b) => b.textContent === "Hold it now")).toBe(true);
      await clickText("Skip it");
      await submit($(".skip-form") as HTMLFormElement);
      expect($(".skip .note").textContent).toMatch(/why/);
      type($("input[aria-label='Why skip it']") as HTMLInputElement, "Travelling for work");
      await submit($(".skip-form") as HTMLFormElement);
    }
    expect(db.skips.map((x: any) => [x.periodStart, x.reason])).toEqual([
      ["2027-03-29", "Travelling for work"], ["2027-06-28", "Travelling for work"], ["2027-10-04", "Travelling for work"],
    ]);
    expect($(".countdown").textContent).toBe("Your 2027 meeting is ready.");
    await clickText("Start the meeting");
    const meeting = db.meetings.at(-1);
    expect(meeting).toMatchObject({ kind: "yearly", periodStart: "2027-01-01" });
    expect($(".step-day").textContent).toBe("2027, first half: looking back");
    await clickText("Begin");
    while (step()?.startsWith("question:") || step()?.startsWith("memory:")) {
      if (step()!.startsWith("memory:")) await clickText("Skip this one");
      else {
        fillAll(() => "Words");
        await clickText("Continue");
      }
    }
    expect(step()).toBe("felt-overall");
    await setSlider(65);
    await clickText("Continue");
    while (step()?.startsWith("felt-")) {
      for (const slider of $$("[role='slider']")) await setSlider(65, slider);
      await clickText("Continue");
    }
    expect(step()).toBe("commit");
    await clickText("Show what I tracked");
    expect(step()).toBe("reveal");
    await clickText("Show the rest");
    await clickText("Continue");
    expect(step()).toBe("send-off");
    expect($("h1").textContent).toBe("Halfway");
    expect($(".duration").textContent).toMatch(/^So far:/);
    await clickText("Carry on now");
    expect($(".step-day").textContent).toBe("2027, second half: looking forward");
    await clickText("Begin");
    expect(step()).toBe("tasks");
    type($("input[aria-label='Why, for File the taxes']") as HTMLInputElement, "Done another way");
    await clickText("Drop");
    expect(taxes().versions.at(-1)).toMatchObject({ status: "dropped", reason: "Done another way" });
    await clickText("Continue");
    expect(step()).toBe("changes");
    await clickText("Continue");
    expect(step()).toBe("vision");
    expect(($("textarea[aria-label='Your 30-year vision']") as HTMLTextAreaElement).value).toBe("A quiet house by the sea, near friends");
    expect(($("textarea[aria-label='Your 30-year vision, for Craft']") as HTMLTextAreaElement).value).toBe("Work I'm proud of, on my own terms");
    type($("textarea[aria-label='Your 30-year vision']") as HTMLTextAreaElement, "A quiet house by the sea, with a boat");
    await clickText("Continue");
    expect($(".step > .note").textContent).toMatch(/why/);
    type($("input[aria-label='Why it changed']") as HTMLInputElement, "Sailing stuck");
    await clickText("Continue");
    expect(step()).toBe("ten-year");
    const vision = db.trajectory.find((t: any) => t.kind === "vision" && t.categoryId === null);
    expect(vision.versions.at(-1)).toMatchObject({ text: "A quiet house by the sea, with a boat", reason: "Sailing stuck", effectiveOn: "2028-01-01", meetingId: meeting.id });
    await clickText("Continue");
    await clickText("Continue");
    // The stones in time, now to five years first (ADR-0028).
    expect(step()).toBe("stones-near");
    expect(($("input[aria-label='Stepping stone 1']") as HTMLInputElement).value).toBe("Learn to sail");
    await clickText("Continue");
    expect(step()).toBe("stones-far");
    expect(($("input[aria-label='Stepping stone 1']") as HTMLInputElement).value).toBe("Move to the coast");
    await clickText("Continue");
    expect(step()).toBe("focus");
    $$(".segment").find((b) => b.textContent === "No single focus")!.click();
    await clickText("Continue");
    expect(db.focus.at(-1)).toMatchObject({ quarter: "2028-Q1", categoryId: null });
    expect(step()).toBe("close");
    await clickText("Lay this year's stone");
    expect($("h1").textContent).toBe("This year's stone is laid.");
    const report = db.reports.find((r: any) => r.meetingId === meeting.id);
    expect(report.fileName).toBe("2027-12-30 Waystone, this year's stone (2027).md");
    expect(report.markdown).toContain("# This year's stone: 2027");
    expect(report.markdown).toContain("*Yearly meeting · Thursday 30 December 2027 · age 37");
    expect(report.markdown).toContain("Dropped the task File the taxes: Done another way");
    expect(report.markdown).toContain('Your 30-year vision changed: "A quiet house by the sea, with a boat": Sailing stuck');
    expect(report.markdown).toContain("### 2028");
    expect(report.markdown).not.toMatch(/1990|04-12|12 April/);
  });
});
