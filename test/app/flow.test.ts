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

const db: Record<string, any> = { profile: { name: null, birthday: null, faith: null, tradition: null }, meeting: null, meetings: [], skips: [], backupProblem: null, failNextFinish: null, folderProblem: null, steps: [], answers: [], memories: [], felt: [], categories: [], goals: [], signals: [], tasks: [], trajectory: [], drafts: {}, focus: [], checkIns: [], ratings: [], draws: [], reports: [], settings: { reportFolder: null, earlyMeetings: false } };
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
  list_reports: () => db.reports,
  save_report: (a) => { if (!db.reports.some((r: any) => r.meetingId === a.meetingId)) db.reports.push({ ...a, writtenAt: now() }); return { fileName: a.fileName, path: null, problem: null }; },
  write_report_again: (a) => ({ fileName: db.reports.find((r: any) => r.meetingId === a.meetingId).fileName, path: null, problem: "No folder is chosen for reports yet." }),
  list_answers: (a) => db.answers.filter((x: any) => x.meetingId === a.meetingId),
  save_answer: (a) => { const e = db.answers.find((x: any) => x.prompt === a.prompt && x.meetingId === a.meetingId); if (e) e.answer = a.answer; else db.answers.push({ ...a, updatedAt: now() }); },
  list_memories: (a) => db.memories.filter((x: any) => x.meetingId === a.meetingId),
  add_memory: (a) => { const m = { id: id(), text: a.text, createdAt: now(), meetingId: a.meetingId }; db.memories.push(m); return m; },
  edit_memory: (a) => (db.memories.find((m: any) => m.id === a.id).text = a.text, undefined),
  remove_memory: (a) => void (db.memories = db.memories.filter((m: any) => m.id !== a.id)),
  list_felt_scores: (a) => db.felt.filter((x: any) => x.meetingId === a.meetingId),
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
  // DEV-TOOLS (ADR-0022): temporary. Off, as in npm run app: nothing from them shows.
  dev_status: () => ({ enabled: false, scratch: false, resetTarget: null }),
};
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
    expect(step()).toBe("profile");
    await clickText("Continue");
    expect($(".note").textContent).toMatch(/name/);
    type($("input[aria-label='Your name']") as HTMLInputElement, "Sam");
    type($("input[aria-label='Your birthday']") as HTMLInputElement, "1990-04-12");
    // The faith and spirituality question (ADR-0021), asked after the name and birthday.
    expect($(".faith").textContent).toContain("Some reflections can touch on faith and spirituality. What would you like?");
    const faithChoices = () => $$(".faith > .choices .choice-text").map((c) => c.textContent);
    expect(faithChoices()).toEqual(["Leave it out", "Spiritual, not religious", "Include faith and God"]);
    expect($(".faith-tradition").textContent).toBe("");
    await clickText("Continue");
    expect(step()).toBe("profile");
    expect($(".step > .note").textContent).toMatch(/Pick one of the three/);
    const pick = async (text: string) => {
      $$(".choice").find((c) => c.querySelector(".choice-text")?.textContent === text)!.click();
      await tick();
    };
    // The tradition question only with faith and God, listing only traditions with questions.
    await pick("Include faith and God");
    expect($(".faith-tradition").textContent).toContain("Would you like questions from a particular tradition?");
    expect($$(".faith-tradition .choice-text").map((c) => c.textContent)).toEqual(["Keep it general", "Christian"]);
    expect($(".faith-tradition .choice[aria-pressed='true']").textContent).toBe("Keep it general");
    await pick("Spiritual, not religious");
    expect($(".faith-tradition").textContent).toBe("");
    await pick("Include faith and God");
    await pick("Christian");
    // No tag is ever shown.
    expect($(".step-profile").textContent).not.toMatch(/@|faith:/);
    await clickText("Continue");
    expect(db.profile).toMatchObject({ name: "Sam", faith: "faith", tradition: "christian" });
    expect(step()).toBe("opening");
    expect(document.body.textContent).toContain("Welcome, Sam.");
    await clickText("Begin");
    // Ten prompts for everyone, gratitude among them; with faith and God, a
    // spiritual one, a faith one and, with Christian, one more.
    const PROMPTS = 13;
    const asked: string[] = [];
    for (let i = 0; i < PROMPTS; i++) {
      expect(step()).toBe(`reflect:${i}`);
      asked.push($("textarea").getAttribute("aria-label") ?? "");
      if (i === 2) {
        // Left unfinished: the dashboard carries on at the very step.
        await clickText("Leave for now");
        expect($(".welcome").textContent).toBe("Welcome!");
        expect($(".today-panel").textContent).toContain("Nothing to log yet.");
        await clickText("Carry on with your first meeting");
        expect(step()).toBe("reflect:2");
        expect($(".dashboard")).toBeNull();
        expect($(".step-reflect").textContent).toContain(`3 of ${PROMPTS}`);
      }
      type($("textarea") as HTMLTextAreaElement, i === 0 ? "Work was busy, a new project. Writing kept me sane. The gym fell away." : "Some words");
      await clickText("Continue");
    }
    expect(db.answers).toHaveLength(PROMPTS);
    expect(asked.some((q) => /grateful/.test(q))).toBe(true);
    expect(asked.some((q) => /still/.test(q))).toBe(true);
    expect(asked.some((q) => /God/.test(q))).toBe(true);
    expect(asked.some((q) => /Scripture/.test(q))).toBe(true);
    expect(asked.join(" ")).not.toMatch(/@/);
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
    // From the writing first, the common areas apart from them; nothing chosen yet.
    expect($$(".chips-writing .chip").map((c) => c.textContent)).toEqual(["Work", "Health", "Creativity"]);
    expect($$(".chips-common .chip").map((c) => c.textContent)).toEqual(["Money", "Relationships", "Home", "Learning", "Inner life"]);
    expect($$(".chosen li")).toHaveLength(0);
    expect($(".area-count").textContent).toBe("Most people land on four to seven.");
    await clickText("Work");
    await clickText("Health");
    await clickText("Remove Health");
    type($("input[aria-label='A new area']") as HTMLInputElement, "Body");
    await submit($(".inline-form") as HTMLFormElement);
    type($("input[aria-label='A new area']") as HTMLInputElement, "Gym");
    await submit($(".inline-form") as HTMLFormElement);
    expect($(".area-count").textContent).toBe("Three areas so far. Most people land on four to seven.");
    // Gym and Body overlap: merged into one, named Body. Setup, so no reason asked.
    await clickText("Merge Gym with another area");
    const other = $(".merge-form select") as HTMLSelectElement;
    expect(($("input[aria-label='Name of the merged area']") as HTMLInputElement).value).toBe("Gym and Work");
    other.value = other.querySelectorAll("option")[1]!.value; other.dispatchEvent(new Event("change"));
    expect(($("input[aria-label='Name of the merged area']") as HTMLInputElement).value).toBe("Gym and Body");
    type($("input[aria-label='Name of the merged area']") as HTMLInputElement, "Body");
    await submit($(".merge-form") as HTMLFormElement);
    expect($$(".chosen li").map((l) => l.textContent)).toEqual(["Work", "Body"]);
    expect(db.categories.filter((c: any) => c.versions.at(-1).retired).map((c: any) => c.versions.at(-1).reason)).toContain("Merged into Body while setting up the first meeting.");
    // Not every area needs a goal: Home will be watched, with none (ADR-0020).
    expect($(".step-categories").textContent).toContain("Not every area needs a goal to start.");
    await clickText("Home");
    expect($$(".chosen li").map((l) => l.textContent)).toEqual(["Work", "Body", "Home"]);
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

    // The goals, guided: one area at a time, a free-write first.
    expect(step()).toBe("goals:0");
    expect($(".guided .progress").textContent).toBe("Area 1 of 3");
    expect($(".step-goals").textContent).toContain("One is plenty to start.");
    expect($(".goal-count").textContent).toMatch(/Or none yet: this area can simply be watched for a quarter\./);
    const freeWrite = $("textarea[aria-label='What would make 2027 a great year for Work?']") as HTMLTextAreaElement;
    type(freeWrite, "Fewer meetings, more deep work.");
    await clickText("Add a goal to Work");
    expect($$(".goal-questions .chip").map((c) => c.textContent)).toEqual([
      "Something you do regularly?", "Something to do less of?", "A finish line you can measure?", "Hard to measure, judged by feel?", "A one-off job?",
    ]);
    await clickText("Something you do regularly?");
    type($("input[aria-label='Name']") as HTMLInputElement, "Deep work");
    // What 100 means, before it is saved.
    expect($(".goal-form .meaning").textContent).toBe("100 = Deep work 3 times a week, every week of the quarter.");
    await submit($(".goal-form") as HTMLFormElement);
    expect(db.goals).toHaveLength(1);
    expect(db.goals[0].versions[0]).toMatchObject({ effectiveOn: "2027-01-01", categoryId: db.categories[0].id });
    expect($(".guided .plan-item .meaning").textContent).toBe("100 = Deep work 3 times a week, every week of the quarter.");
    await clickText("Continue");
    expect(db.answers.find((a: any) => a.prompt === "What would make 2027 a great year for Work?")).toMatchObject({ bucket: "area-goals", answer: "Fewer meetings, more deep work." });
    expect(step()).toBe("goals:1");
    expect($(".guided .progress").textContent).toBe("Area 2 of 3");
    // Back goes to the area before, with what was written.
    await clickText("Back");
    expect(step()).toBe("goals:0");
    expect(($("textarea") as HTMLTextAreaElement).value).toBe("Fewer meetings, more deep work.");
    await clickText("Continue");
    expect($("h2").textContent).toBe("Body");
    await clickText("Add a goal to Body");
    await clickText("A finish line you can measure?");
    type($("input[aria-label='Name']") as HTMLInputElement, "Words");
    expect($(".goal-form .meaning").textContent).toMatch(/^100 = 500 words a session over 3 sessions a week/);
    await submit($(".goal-form") as HTMLFormElement);
    expect(db.goals[1].versions[0].config.kind).toBe("concrete");
    await clickText("Add a goal to Body");
    await clickText("A one-off job?");
    type($("input[aria-label='Name']") as HTMLInputElement, "Book the dentist");
    await submit($(".goal-form") as HTMLFormElement);
    expect(db.tasks[0].plannedAt).toBe("m");
    expect(db.tasks[0].versions[0].quarter).toBe("2027-Q1");
    // More than an area holds well, for the load check to notice.
    for (const extra of ["Extra 1", "Extra 2", "Extra 3", "Extra 4"]) {
      await clickText("Add a goal to Body");
      await clickText("Something you do regularly?");
      type($("input[aria-label='Name']") as HTMLInputElement, extra);
      await submit($(".goal-form") as HTMLFormElement);
    }
    expect($(".goal-count").textContent).toMatch(/^That's 6\. You can keep them all; starting with fewer tends to last/);
    expect($$("button").some((b) => b.textContent === "No goal here yet")).toBe(false);
    await clickText("Continue");
    // Home, with no goal: "No goal here yet" moves on, and nothing nags.
    expect(step()).toBe("goals:2");
    expect($("h2").textContent).toBe("Home");
    await clickText("No goal here yet");
    expect($(".step > .note").textContent).toBe("");
    expect(step()).toBe("goals:3");
    expect($("h2").textContent).toBe("Signals");
    await clickText("Add a Signal");
    type($("input[aria-label='Name']") as HTMLInputElement, "Energy");
    await submit($(".goal-form") as HTMLFormElement);
    expect(db.signals).toHaveLength(1);
    await clickText("Continue");
    expect(step()).toBe("focus");
    // Back from the focus lands on the Signals, the goals' last page.
    await clickText("Back");
    expect($("h2").textContent).toBe("Signals");
    await clickText("Continue");
    $$(".segment").find((s) => s.textContent === "Work")!.click();
    await tick();
    await clickText("Continue");

    // The load check: encouragement to start small, never a block.
    expect(step()).toBe("load");
    expect($(".step-load").textContent).toContain("Start small and let it build over time");
    expect($(".load-headline").textContent).toBe("You've set 6 goals and 1 one-off task across 3 areas. A good start, with one area fuller than it needs to be. You can add more at each quarterly meeting.");
    expect(document.body.textContent).toContain("Body has 5 goals. One or two is plenty to start there; the rest can wait for a quarterly.");
    await clickText("Trim Extra 4");
    expect($(".load-headline").textContent).toMatch(/^You've set 5 goals/);
    await clickText("Keep them all");

    // The review: everything on one page, each part with an Edit link.
    expect(step()).toBe("review");
    const review = $(".step-review").textContent!;
    for (const part of ["Sam", "Core, felt 55, the focus", "A quiet house by the sea", "Ten", "Five", "Learn to sail", "Save a deposit", "Goals for 2027", "Deep work", "100 = Deep work 3 times a week", "Book the dentist", "Energy", "Work"]) {
      expect(review).toContain(part);
    }
    // Home shows plainly as watched: not an error, not a score.
    expect(review).toContain("Home Important, felt 55, watching this quarter");
    expect(review).toContain("No goals yet: watching this quarter.");
    expect(review).not.toMatch(/NaN|undefined/);
    await clickText("Edit the goals for Body");
    expect($("h2").textContent).toBe("Body");
    await clickText("Remove Extra 1");
    await clickText("Remove Extra 2");
    await clickText("Remove Extra 3");
    await clickText("Back to the review");
    expect(step()).toBe("review");
    expect($(".step-review").textContent).not.toContain("Extra");
    await clickText("Edit the vision");
    expect(step()).toBe("vision");
    type($("textarea") as HTMLTextAreaElement, "A quiet house by the sea, near friends");
    await clickText("Back to the review");
    expect(step()).toBe("review");
    expect($(".step-review").textContent).toContain("A quiet house by the sea, near friends");
    // Back on the review, Continue is the stone again.
    expect($$("button").some((b) => b.textContent === "Back to the review")).toBe(false);
    await clickText("Lay the first stone");
    expect(db.meeting.finishedAt).not.toBeNull();
    // The first stone is laid, the path revealed, and its report kept (ADR-0002), felt scores only.
    expect($("h1").textContent).toBe("Your first stone is laid.");
    expect($(".path").textContent).toContain("2 goals across 3 areas, leading with Work.");
    expect(db.reports).toHaveLength(1);
    expect(db.reports[0].markdown).toContain("# This year's stone: 2026");
    expect(db.reports[0].markdown).toContain("Felt scores only");
    expect(db.reports[0].markdown).toContain("What would make 2027 a great year for Work?");
    expect(db.reports[0].markdown).not.toContain("Gym");
    expect(db.reports[0].markdown).not.toContain("1990");
    expect(db.reports[0].markdown).toContain("**Home** (Important)\n\n- No goals yet: watching it this quarter.");
    expect(db.reports[0].markdown).toContain("| Home | 55 | Fine |");
    expect(db.reports[0].markdown).toContain("Which words of Scripture");
    expect(db.reports[0].markdown).not.toMatch(/NaN|@spiritual|@faith/);
    await clickText("Back to the dashboard");
    expect($(".welcome").textContent).toBe("Welcome, Sam!");
    expect(document.body.textContent).toContain("Your goals start on Friday 1 January 2027.");
    // The onboarding was this year's yearly meeting: next is the first quarterly.
    expect($(".countdown").textContent).toBe("Quarterly meeting in 84 days, on 24 March.");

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
    // The faith preference can be changed any time in Settings.
    const pressed = () => $$("dialog[open] .choice[aria-pressed='true'] .choice-text").map((c) => c.textContent);
    expect(pressed()).toEqual(["Include faith and God", "Christian"]);
    $$("dialog[open] .choice").find((c) => c.querySelector(".choice-text")?.textContent === "Leave it out")!.click();
    await tick();
    expect(db.profile).toMatchObject({ faith: "none", tradition: null });
    expect(pressed()).toEqual(["Leave it out"]);
    await clickText("Change Deep work");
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
    expect($("dialog[open] .past-stone").textContent).toContain("The first meeting");
    await clickText("Write it again");
    expect($("dialog[open] .past-stone .note").textContent).toMatch(/No folder is chosen/);
    await clickText("Close");
    expect($(".title-art").getAttribute("aria-label")).toBe("Waystone");
  });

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
    await renderDashboard($("#app"), createClient());
    await tick();
    expect($(".countdown").textContent).toBe("Your Q1 2027 meeting is ready.");
    await clickText("Start the meeting");
    const meeting = db.meetings.at(-1);
    expect(meeting).toMatchObject({ kind: "quarterly", periodStart: "2027-01-04" });
    // The draw is saved when the meeting starts (ADR-0016).
    expect(db.draws).toHaveLength(DRAW.count.quarterly);
    // Drawn as the preference now says: leave it out, so nothing spiritual or of faith.
    const { parsePrompts } = await import("../../app/src/logic/content.ts");
    const { readFileSync } = await import("node:fs");
    const tagged = new Set(parsePrompts(readFileSync("content/meetings/quarterly-pool.txt", "utf8")).filter((p) => p.tags.length > 0).map((p) => p.text));
    expect(tagged.size).toBeGreaterThan(0);
    expect(db.draws.filter((d: any) => tagged.has(d.prompt))).toEqual([]);
    expect(step()).toBe("opening");
    expect(document.body.textContent).toContain("Welcome back, Sam.");
    await clickText("Begin");
    // The questionnaire first, then the drawn questions.
    const asked: string[] = [];
    while (step()?.startsWith("question:")) {
      asked.push($("h1").textContent!);
      type($("textarea") as HTMLTextAreaElement, `Answer ${asked.length}`);
      await clickText("Continue");
    }
    expect(asked.slice(-DRAW.count.quarterly)).toEqual(db.draws.map((d: any) => d.prompt));
    expect(step()).toBe("felt-overall");
    type($(".felt-score") as HTMLInputElement, "70");
    await clickText("Lock in 70");
    await clickText("Continue");
    expect(step()).toBe("felt-categories");
    expect($$(".felt-name").map((n) => n.textContent)).toEqual(["Work", "Body", "Home"]);

    // Leave, and come back to the very same step.
    await clickText("Leave for now");
    expect($(".countdown").textContent).toBe("Your meeting is waiting where you left it.");
    await clickText("Carry on with the meeting");
    expect(step()).toBe("felt-categories");
    expect($(".felt-locked")).toBeNull();
    for (const box of $$(".felt")) {
      type(box.querySelector(".felt-score") as HTMLInputElement, "60");
      (box.querySelector("button") as HTMLElement).click();
      await tick();
    }
    await clickText("Continue");
    expect(step()).toBe("felt-goals");
    for (const box of $$(".felt")) {
      type(box.querySelector(".felt-score") as HTMLInputElement, "50");
      (box.querySelector("button") as HTMLElement).click();
      await tick();
    }
    expect(db.felt.filter((f: any) => f.meetingId === meeting.id).map((f: any) => f.scope)).toEqual(["overall", "category", "category", "category", "goal", "goal"]);
    await clickText("Continue");

    // The reveal: overall first, then the areas, then the goals.
    expect(step()).toBe("reveal");
    expect($$(".reveal li")).toHaveLength(0);
    await clickText("Show the rest");
    const kinds = $$(".reveal li").map((l) => l.className.replace("reveal-row ", ""));
    expect(kinds.slice(0, 6)).toEqual(["reveal-overall", "reveal-area", "reveal-area", "reveal-area", "reveal-goal", "reveal-goal"]);
    expect($(".reveal-overall").textContent).toContain("felt70");
    // Home had no goals: watched, shown plainly, not a missing or bad score.
    const home = $$(".reveal-area").find((r) => r.querySelector(".reveal-name")?.textContent === "Home")!;
    expect(home.querySelector(".reveal-words")!.textContent).toBe("Watched, with no goals: nothing to track, and that's fine.");
    expect($(".reveal").textContent).not.toMatch(/NaN/);
    await clickText("Continue");

    expect(step()).toBe("memories");
    type($("input[aria-label='A new memory']") as HTMLInputElement, "A long walk on the first warm day");
    await clickText("Continue");

    // The task still open is carried forward or dropped, with why.
    expect(step()).toBe("tasks");
    expect($(".task-review").textContent).toContain("File the taxes");
    expect($(".task-review").textContent).not.toContain("Book the dentist");
    await clickText("Continue");
    expect(step()).toBe("tasks");
    await clickText("Carry forward");
    expect($(".task-decision .note").textContent).toMatch(/why/);
    type($("input[aria-label='Why, for File the taxes']") as HTMLInputElement, "Waiting on a form");
    await clickText("Carry forward");
    expect(db.tasks[1].versions.at(-1)).toMatchObject({ quarter: "2027-Q2", status: "open", reason: "Waiting on a form", meetingId: meeting.id });
    await clickText("Continue");

    // A change at the meeting needs a reason, and takes effect next quarter.
    expect(step()).toBe("changes");
    await clickText("Change Work");
    type($("input[aria-label='Area name']") as HTMLInputElement, "Career");
    await submit($(".goal-form") as HTMLFormElement);
    expect($(".goal-form .note").textContent).toMatch(/why/);
    type($(".goal-form input[aria-label='Why']") as HTMLInputElement, "It is more than the job");
    await submit($(".goal-form") as HTMLFormElement);
    expect(db.categories[0].versions.at(-1)).toMatchObject({ name: "Career", effectiveOn: "2027-03-29", meetingId: meeting.id, reason: "It is more than the job" });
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
    expect($(".report-status").textContent).toBe("The file couldn't be written (no space left). Waystone keeps its own copy, so nothing is lost.");
    const report = db.reports.find((r: any) => r.meetingId === meeting.id);
    expect(report.fileName).toBe("2027-03-24 Waystone, a small stone (Q1 2027).md");
    expect(report.markdown).toContain("# A small stone: Q1 2027");
    expect(report.markdown).toContain("| **Overall** | 70 |");
    expect(report.markdown).toContain("| Home | 60 | – | Watched, with no goals: nothing to track, and that's fine. |");
    expect(report.markdown).not.toMatch(/NaN/);
    expect(report.markdown).toContain("Answer 1");
    expect(report.markdown).toContain("- A long walk on the first warm day");
    expect(report.markdown).toContain("Work changed 29 Mar: renamed to Career: It is more than the job");
    expect(report.markdown).toContain("Carried the task File the taxes forward to Q2 2027: Waiting on a form");
    expect(report.markdown).toContain("The focus: **Body**.");
    expect(report.markdown).not.toContain("Elevated");
    expect(report.markdown).not.toMatch(/1990|04-12|12 April/);
    await clickText("Back to the dashboard");
    expect($(".countdown").textContent).toBe("Quarterly meeting in 91 days, on 23 June.");
  });

  it("holds the yearly meeting over two days, sharpening the trajectory with reasons", async () => {
    const { renderDashboard } = await import("../../app/src/screens/dashboard.ts");
    const { createClient } = await import("../../app/src/data/client.ts");
    const step = () => db.steps.at(-1)?.step;
    const lockAll = async (score: string) => {
      for (const box of $$(".felt")) {
        type(box.querySelector(".felt-score") as HTMLInputElement, score);
        (box.querySelector("button") as HTMLElement).click();
        await tick();
      }
    };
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
    expect($(".step-day").textContent).toBe("2027, day one: looking back");
    await clickText("Begin");
    while (step()?.startsWith("question:")) {
      type($("textarea") as HTMLTextAreaElement, "Words");
      await clickText("Continue");
    }
    for (const felt of ["felt-overall", "felt-categories", "felt-goals"]) {
      expect(step()).toBe(felt);
      await lockAll("65");
      await clickText("Continue");
    }
    expect(step()).toBe("reveal");
    await clickText("Show the rest");
    await clickText("Continue");
    await clickText("Continue");
    expect(step()).toBe("send-off");
    expect($(".duration").textContent).toMatch(/^Today took/);
    await clickText("Start day two");
    expect($(".step-day").textContent).toBe("2027, day two: looking forward");
    await clickText("Begin");
    expect(step()).toBe("tasks");
    type($("input[aria-label='Why, for File the taxes']") as HTMLInputElement, "Done another way");
    await clickText("Drop");
    expect(db.tasks[1].versions.at(-1)).toMatchObject({ status: "dropped", reason: "Done another way" });
    await clickText("Continue");
    expect(step()).toBe("changes");
    await clickText("Continue");
    expect(step()).toBe("vision");
    expect(($("textarea") as HTMLTextAreaElement).value).toBe("A quiet house by the sea, near friends");
    type($("textarea") as HTMLTextAreaElement, "A quiet house by the sea, with a boat");
    await clickText("Continue");
    expect($(".step > .note").textContent).toMatch(/why/);
    type($("input[aria-label='Why it changed']") as HTMLInputElement, "Sailing stuck");
    await clickText("Continue");
    expect(step()).toBe("ten-year");
    const vision = db.trajectory.find((t: any) => t.kind === "vision");
    expect(vision.versions.at(-1)).toMatchObject({ text: "A quiet house by the sea, with a boat", reason: "Sailing stuck", effectiveOn: "2028-01-01", meetingId: meeting.id });
    await clickText("Continue");
    await clickText("Continue");
    expect(step()).toBe("stepping-stones");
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
