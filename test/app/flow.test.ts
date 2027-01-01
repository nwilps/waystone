// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { contentText } from "../../app/src/logic/content-files.ts";
import { fieldsOf, headed, parsePrompts, parseScript } from "../../app/src/logic/content.ts";
import { copyFrom } from "../../app/src/logic/copy.ts";
import { dayMonth, longDate, shortDayMonth } from "../../app/src/logic/dates-format.ts";
import { forPreference } from "../../app/src/logic/faith.ts";
import { feltDraftText, readFeltDraft } from "../../app/src/logic/felt.ts";
import { linkWords, parseGlossary, taughtBefore } from "../../app/src/logic/glossary.ts";
import { onboardingSteps } from "../../app/src/logic/onboarding.ts";
import { GOAL_CARDS } from "../../app/src/logic/guided-goals.ts";
import { LEVELS } from "../../app/src/screens/plan-editor.ts";
import { areaCount, goalsAcross } from "../../app/src/logic/load.ts";
import { MEMORY } from "../../app/src/logic/memories.ts";

/*
 * The whole interface, end to end, in a simulated page: a fresh install's
 * dashboard, both days of the onboarding started from it, then the dashboard
 * on a day in January. The Tauri commands are
 * answered by a small in-memory stand-in for the shell (`handlers`), which
 * keeps the newest entry per day the way the database's views do. The real
 * rules (triggers, checks) are tested in `test/db/` and by `cargo test`.
 * Invented example data only.
 *
 * The words on the paper are Noah's, in `content/` (ADR-0027), and change
 * often: this walk never pins one. It takes each from its file, the way the
 * screens do, and checks what the screens do with them.
 */
const everyday = copyFrom("interface/everyday.txt");
const shared = copyFrom("interface/shared.txt");
const onboarding = copyFrom("interface/onboarding.txt");
const meetings = copyFrom("interface/meetings.txt");
/** A script's moment: its heading and its lines, `{placeholders}` filled where given. */
const script = (path: string, moment: string, fill: Record<string, string> = {}) => headed(parseScript(contentText(path), fill).get(moment) ?? []);
const ONBOARDING = "onboarding/script.txt";
/** Words with `{placeholders}` left in, as a pattern that any filling matches. */
const shape = (words: string) => new RegExp(`^${words.split(/\{[a-z-]+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+")}$`);
/** The Waystone words a line should show linked, given the words that may be linked where it is. */
const linkable = (text: string, words: readonly string[]) => linkWords(text, words).flatMap((p) => (typeof p === "string" ? [] : [p.text]));
const glossaryWords = () => [...parseGlossary(contentText("glossary.txt")).keys()];
const CONTINUE = shared("stepper.continue");
const BACK = shared("stepper.back");
const BACK_TO_REVIEW = shared("stepper.back-to-review");
const CLOSE = everyday("dialog.close");
/** "Quarterly meeting in 84 days, on March 24th.", as the countdown says it. */
const countdown = (days: number, day: string) => everyday("countdown.days", { what: everyday("countdown.quarterly"), days, when: dayMonth(day) });

const db: Record<string, any> = { profile: { name: null, birthday: null, faith: null, tradition: null }, meeting: null, meetings: [], skips: [], backupProblem: null, failNextFinish: null, folderProblem: null, steps: [], answers: [], memories: [], spots: [], felt: [], categories: [], goals: [], signals: [], tasks: [], trajectory: [], drafts: {}, focus: [], checkIns: [], ratings: [], draws: [], reports: [], settings: { reportFolder: null, earlyMeetings: false, signalsOffered: false, appearance: "system" } };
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
  set_appearance: (a) => (db.settings.appearance = a.appearance, db.settings),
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
  // As the shell has it: every area, and the Tasks area made by migration 9 last (ADR-0038).
  list_categories: () => [...db.categories, TASKS_AREA],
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
const TASKS_AREA = { id: "tasks", createdAt: "1900-01-01T00:00:00.000Z", versions: [{ id: "tasks", effectiveOn: "1900-01-01", name: "Tasks", level: "Light", tasksPriority: "Medium", retired: false, recordedAt: "1900-01-01T00:00:00.000Z" }] };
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
/** The element under `scope` whose aria-label is exactly these words, whatever quotes they hold. */
const labelled = <T extends HTMLElement = HTMLInputElement>(label: string, scope: string = "") =>
  ($$(`${scope} [aria-label]`).find((e) => e.getAttribute("aria-label") === label) ?? null) as T;
const clickText = async (text: string) => {
  const b = $$("button").find((b) => b.textContent?.trim() === text || b.getAttribute("aria-label") === text);
  if (!b) throw new Error(`no button "${text}" in: ${document.body.textContent?.slice(0, 400)}`);
  b.click();
  await tick();
};
/** A closing slide: the way on is the plain round arrow, Continue, as on every other step, with no words beside it. */
const expectPlainArrow = () => {
  const onward = $$(".step-onward button");
  expect(onward).toHaveLength(1);
  expect(onward[0]!.className).toBe("icon-button step-arrow step-next");
  expect(onward[0]!.textContent).toBe("");
  expect(onward[0]!.getAttribute("aria-label")).toBe(CONTINUE);
  expect(onward[0]!.title).toBe(CONTINUE);
  expect(document.querySelector(".step-statement")).toBeNull();
};
/** A way on with its own words keeps them, on a text button. */
const expectTextOnward = (words: string) => {
  expect($$(".step-onward button.button").some((b) => b.textContent?.trim() === words)).toBe(true);
};
const type = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) => {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
};
const submit = async (form: HTMLFormElement) => { form.requestSubmit(); await tick(); };
/**
 * Sets a felt score from the keyboard, the way a keyboard user would: Home,
 * then by tens, then by ones. On the felt slider Home is 0; on the hundred-bar
 * gauge (the onboarding's), 1.
 */
const setSlider = async (value: number, slider: HTMLElement = $("[role='slider']")) => {
  const key = (k: string) => slider.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  const from = slider.classList.contains("led-gauge") ? 1 : 0;
  key("Home");
  for (let i = 0; i < Math.floor((value - from) / 10); i++) key("PageUp");
  for (let i = 0; i < (value - from) % 10; i++) key("ArrowRight");
  await tick();
};
const pickChoice = async (text: string, within: ParentNode = document) => {
  const choice = [...within.querySelectorAll<HTMLElement>(".choice, .kind-card")].find((c) => c.querySelector(".choice-text")?.textContent === text);
  if (!choice) throw new Error(`no choice "${text}"`);
  choice.click();
  await tick();
};
/** Fills every field on a reflection or question screen. */
/** Presses a key where it lands, as the keyboard would. */
const press = async (key: string, target: EventTarget = document.body, init: KeyboardEventInit = {}) => {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  await tick();
};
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
    // The countdown's place holds the first meeting, and nothing has begun.
    expect($(".countdown")).toBeNull();
    expect($(".meeting-call button").textContent).toBe(everyday("dashboard.first-meeting-start"));
    expect(calls).not.toContain("begin_onboarding");
    // Nothing to log: no entries, no counts, Signals and tasks empty, and no plus to add either.
    expect($(".today-panel").textContent).toContain(everyday("check-in.nothing-yet"));
    expect($(".signals-panel").textContent).toBe(everyday("check-in.signals") + everyday("check-in.no-signals"));
    expect($(".tasks-panel").textContent).toBe(everyday("dashboard.tasks-heading") + everyday("check-in.no-tasks"));
    expect($$(".dashboard .entry, .dashboard .entry-count")).toHaveLength(0);
    expect(labelled(everyday("dashboard.add-task"))).toBeNull();
    expect(labelled(everyday("dashboard.add-signal"))).toBeNull();
    expect($$("button").some((b) => b.textContent === "Dev")).toBe(false); // DEV-TOOLS (ADR-0022): temporary.
    // The calendar shows every day empty, and none opens a check-in.
    const days = $$(".calendar .day:not(.blank)") as HTMLButtonElement[];
    expect(days.length).toBeGreaterThan(27);
    expect(days.every((d) => (d as HTMLButtonElement).disabled)).toBe(true);
    expect(days.some((d) => /day-(full|partial|empty)\b/.test(d.className))).toBe(false);
    expect(calls).not.toContain("list_check_ins");
    // The layout (docs/design/visual-pass.md): the title alone in its lane with no card of its own,
    // no welcome line, the cards, the quarter's three months in one card, and the pills last, at the bottom right, icons only.
    expect($(".brand .title-art")).not.toBeNull();
    expect($(".brand").children).toHaveLength(1);
    expect($(".brand").classList.contains("panel")).toBe(false);
    expect($$(".dashboard h1")).toHaveLength(0);
    const cards = [".meeting-panel", ".memory-panel", ".signals-panel", ".tasks-panel", ".today-panel", ".calendar"];
    for (const card of cards) expect($(`.dashboard > ${card}`).classList.contains("panel")).toBe(true);
    expect($$(".dashboard > .panel")).toHaveLength(cards.length);
    expect($(".meeting-panel .meeting-call")).not.toBeNull();
    expect($(".memory-panel .memory-of-the-day")).not.toBeNull();
    expect($$(".calendar .panel")).toHaveLength(0);
    expect($$(".calendar .weekday")).toHaveLength(7);
    expect($$(".calendar .calendar-month h3").map((m) => m.textContent)).toEqual(["October 2026", "November 2026", "December 2026"]);
    expect($(".calendar-header h2").textContent).toBe("Q4 2026");
    expect($$(".pills button").map((b) => b.getAttribute("aria-label"))).toEqual([everyday("dashboard.past"), everyday("dashboard.settings")]);
    expect($$(".pills button").map((b) => [b.textContent, b.title, !!b.querySelector("svg")])).toEqual([["", everyday("dashboard.past"), true], ["", everyday("dashboard.settings"), true]]);
    expect($(".dashboard > .calendar").nextElementSibling!.classList.contains("pills")).toBe(true);
    // Each month takes a share of the calendar's spare height for each of its weeks.
    expect($$(".calendar .calendar-month").map((m) => (m as HTMLElement).style.getPropertyValue("--calendar-weeks"))).toEqual(["5", "6", "5"]);
    // Its days are sized for the whole quarter: three months, sixteen weeks.
    expect([$(".calendar-body").style.getPropertyValue("--calendar-months"), $(".calendar-body").style.getPropertyValue("--calendar-quarter-weeks")]).toEqual(["3", "16"]);
    expect($(".dashboard").classList.contains("opening")).toBe(true);
    await clickText(everyday("calendar.later"));
    expect($$(".calendar .calendar-month h3").map((m) => m.textContent)).toEqual(["January 2027", "February 2027", "March 2027"]);
    await clickText(everyday("calendar.earlier"));
    // Light and dark: the system's own by default, Light or Dark when picked, shown at once and kept.
    await clickText(everyday("dashboard.settings"));
    const appearance = (key: string) => $$("dialog[open] .appearance button").find((b) => b.textContent === everyday(key))!;
    expect(appearance("settings.appearance-system").getAttribute("aria-pressed")).toBe("true");
    appearance("settings.appearance-dark").click();
    await tick();
    expect(db.settings.appearance).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(appearance("settings.appearance-dark").getAttribute("aria-pressed")).toBe("true");
    expect(appearance("settings.appearance-system").getAttribute("aria-pressed")).toBe("false");
    appearance("settings.appearance-system").click();
    await tick();
    expect(db.settings.appearance).toBe("system");
    expect(document.documentElement.dataset.theme).toBe("light"); // The test's window has no dark system setting.
    await clickText(CLOSE);
    // Drawn again, not opened: the cards don't ease in a second time.
    expect($(".dashboard").classList.contains("opening")).toBe(false);
    // Settings and Past still open, with plain empty states.
    await clickText(everyday("dashboard.settings"));
    expect($("dialog[open]").textContent).toContain(everyday("settings.plan-none"));
    expect(labelled(everyday("settings.name"), "dialog[open]")).not.toBeNull();
    const adds = ["plan.add-meeting", "plan.add", "plan.add-submit", "plan.add-area"].map((key) => meetings(key));
    expect($$("dialog[open] button").some((b) => adds.includes(b.textContent ?? ""))).toBe(false);
    // Settings' sections down the left, Updates apart at the foot; the first shown, the rest hidden until picked.
    const navItems = $$("dialog[open] .settings-nav-list .settings-nav-item");
    expect(navItems.map((b) => b.textContent)).toEqual(["settings.general", "settings.areas", "settings.goals", "settings.signals", "settings.memories", "settings.reports"].map((k) => everyday(k)));
    expect($$("dialog[open] .settings-nav-foot .settings-nav-item").map((b) => b.textContent)).toEqual([everyday("settings.updates")]);
    const shownSections = () => $$("dialog[open] .settings-pane > section:not([hidden])").map((s) => s.querySelector("h3")?.textContent);
    expect(shownSections()).toEqual([everyday("settings.general")]);
    navItems[2]!.click();
    expect(shownSections()).toEqual([everyday("settings.goals")]);
    expect(navItems[2]!.getAttribute("aria-current")).toBe("true");
    ($(".settings-nav-foot .settings-nav-item") as HTMLButtonElement).click();
    expect(shownSections()).toEqual([everyday("settings.updates")]);
    // The backups fold away under Reports, folded to start.
    expect(($("dialog[open] .settings-fold") as HTMLDetailsElement).open).toBe(false);
    // A click on the empty space around a dialog closes it, as Escape does; one inside it doesn't.
    const settings = $("dialog[open]");
    settings.querySelector(".settings-pane")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 5, clientY: 5 }));
    settings.querySelector(".settings-pane")!.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 5, clientY: 5 }));
    expect(settings.hasAttribute("open")).toBe(true);
    // The test's window lays nothing out: the dialog is a box with no size, so any point is outside it.
    settings.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 5, clientY: 5 }));
    settings.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 5, clientY: 5 }));
    await tick();
    expect($("dialog[open]")).toBeNull();
    // Past is greyed out for now; drawn on its own, it has plain empty states.
    expect((labelled<HTMLButtonElement>(everyday("dashboard.past"), ".pills")).disabled).toBe(true);
    const { pastDialog } = await import("../../app/src/screens/past.ts");
    const { createClient } = await import("../../app/src/data/client.ts");
    await pastDialog(createClient());
    expect($("dialog[open]").textContent).toContain(everyday("past.nothing-yet"));
    expect($("dialog[open]").textContent).toContain(everyday("past.stones-to-come"));
    await clickText(CLOSE);
    expect(db.meeting).toBeNull();
  });

  it("walks the onboarding from the dashboard and lands back on it", async () => {
    const step = () => db.steps.at(-1)?.step;
    await clickText(everyday("dashboard.first-meeting-start"));

    // Before we begin: the name, and the birth date typed in three boxes, with no picker.
    expect(step()).toBe("profile");
    // No small line above the heading (Noah, 2026-12-14, third round).
    expect($(".step-day")).toBeNull();
    expect($("h1").textContent).toBe(script(ONBOARDING, "profile").heading);
    expect($("input[type='date']")).toBeNull();
    await clickText(CONTINUE);
    expect($(".step > .note").textContent).toBe(onboarding("profile.name-missing"));
    type(labelled(onboarding("profile.name-label")), "Sam");
    type(labelled(onboarding("profile.day-label")), "31");
    type(labelled(onboarding("profile.month-label")), "04");
    type(labelled(onboarding("profile.year-label")), "1990");
    expect($(".step-profile .field .note").textContent).toBe(onboarding("profile.date-not-real"));
    await clickText(CONTINUE);
    expect(step()).toBe("profile");
    type(labelled(onboarding("profile.day-label")), "12");
    expect($(".step-profile .field .note").textContent).toBe("");
    // The arrow keys never move on while a field is being typed in.
    await press("ArrowRight", labelled(onboarding("profile.day-label")));
    expect(step()).toBe("profile");
    // Enter in a field goes on to the next empty one, past the filled ones; with none left empty, it Continues.
    type(labelled(onboarding("profile.month-label")), "");
    labelled(onboarding("profile.name-label")).focus();
    await press("Enter", labelled(onboarding("profile.name-label")));
    expect(document.activeElement).toBe(labelled(onboarding("profile.month-label")));
    expect(step()).toBe("profile");
    // An input method's own Enter, ending a word, is left to it.
    type(labelled(onboarding("profile.month-label")), "04");
    await press("Enter", labelled(onboarding("profile.month-label")), { isComposing: true });
    expect(step()).toBe("profile");
    await press("Enter", labelled(onboarding("profile.month-label")));
    expect(db.profile).toMatchObject({ name: "Sam", birthday: "1990-04-12" });

    // The faith question, on its own screen (ADR-0021, ADR-0026).
    expect(step()).toBe("faith");
    expect($(".faith").textContent).toContain(shared("faith.question"));
    expect($$(".faith-row > .choices .choice-text").map((c) => c.textContent)).toEqual([shared("faith.none"), shared("faith.spiritual"), shared("faith.faith")]);
    await clickText(CONTINUE);
    expect(step()).toBe("faith");
    expect($(".step > .note").textContent).toBe(onboarding("faith.pick-one"));
    await pickChoice(shared("faith.faith"));
    expect($$(".faith-tradition .choice-text").map((c) => c.textContent)).toEqual([shared("faith.general"), "Christian"]);
    // Underneath the row of three, not beside it (fourth round); folded away again when another is picked.
    expect($(".faith-row .faith-tradition")).toBeNull();
    expect(($(".faith-unfold") as HTMLElement).hidden).toBe(false);
    await pickChoice(shared("faith.spiritual"));
    expect(($(".faith-unfold") as HTMLElement).hidden).toBe(true);
    await pickChoice(shared("faith.faith"));
    await pickChoice("Christian");
    expect($(".step-faith").textContent).not.toMatch(/@|faith:/);
    await clickText(CONTINUE);
    expect(db.profile).toMatchObject({ faith: "faith", tradition: "christian" });
    // With the reflections known, the memory prompts' places are drawn and kept (ADR-0024).
    expect(db.spots.length).toBeGreaterThanOrEqual(3);

    // The cairn is taught before it is used, and its words are linked only after.
    expect(step()).toBe("cairn");
    expect($("h1").textContent).toBe(script(ONBOARDING, "cairn").heading);
    expect($(".step-cairn .term")).toBeNull();
    // The left and right arrows do what Back and Continue do, sliding in from the side travelled to;
    // with a modifier held they are left alone (Ctrl+Shift+E stays Edit words').
    expect($(".step").classList.contains("slide-forward")).toBe(true);
    await press("ArrowLeft");
    expect(step()).toBe("faith");
    expect($(".step").classList.contains("slide-back")).toBe(true);
    await press("ArrowRight", document.body, { ctrlKey: true });
    await press("ArrowRight", document.body, { altKey: true });
    expect(step()).toBe("faith");
    await press("ArrowRight");
    expect(step()).toBe("cairn");
    // Back and Continue sit beside the card, not in it, so they never scroll away: arrows only, named for a screen reader.
    expect($(".step-cairn").querySelector("button")?.getAttribute("aria-label")).not.toBe(CONTINUE);
    expect($(".slide-frame > .step-onward button").getAttribute("aria-label")).toBe(CONTINUE);
    expect($(".slide-frame > .slide-side-back button").getAttribute("aria-label")).toBe(BACK);
    expect($(".slide-frame > .step-onward button").textContent).toBe("");
    // Leave for now: an icon alone in the screen's corner, outside the card.
    const leave = labelled<HTMLButtonElement>(onboarding("common.leave-for-now"));
    expect(leave.closest(".leave-corner")?.parentElement?.classList.contains("slide-frame")).toBe(true);
    expect(leave.closest(".step")).toBeNull();
    expect(leave.textContent).toBe("");
    await clickText(CONTINUE);
    expect(step()).toBe("opening");
    const opening = script(ONBOARDING, "opening", { name: "Sam", year: "2026" }).lines;
    for (const line of opening) expect(document.body.textContent).toContain(line);
    // Words taught on the cairn's screen are linked here; "reflection", taught here, is not.
    const linked = $$(".step-opening .term").map((t) => t.textContent!.toLowerCase().replace(/s$/, ""));
    for (const word of ["meeting", "cairn"]) if (new RegExp(`\\b${word}s?\\b`, "i").test(opening.join(" "))) expect(linked).toContain(word);
    for (const word of linked) expect(["meeting", "cairn"]).toContain(word);
    for (const term of $$(".step-opening .term")) expect(term.getAttribute("aria-description")).toMatch(/./);
    // On, by the plain arrow alone.
    expect($(".step-onward .button")).toBeNull();
    await clickText(CONTINUE);

    // The reflections, one a screen with a field per follow-up, and memory prompts between some.
    const PROMPTS = 13;
    const asked: string[] = [];
    let memoryPrompts = 0;
    while (step() !== "felt") {
      const now = step()!;
      if (now.startsWith("memory:")) {
        memoryPrompts += 1;
        // Only the script's words, and a small field with its count: no nudge, no skip, nothing about the dashboard.
        const memory = script(ONBOARDING, "memory", { year: "2026" });
        if (memory.heading) expect($("h1").textContent).toBe(memory.heading);
        expect($$(".step-memory .script").map((p) => p.textContent)).toEqual(memory.lines);
        expect($$(".step-memory input[type='checkbox']")).toHaveLength(0);
        expect($$(".step-memory button")).toHaveLength(0);
        const field = $(".step-memory textarea") as HTMLTextAreaElement;
        expect(field.maxLength).toBe(MEMORY.maxLength);
        expect($(".memory-count").textContent).toBe(shared("memory.count", { count: 0, limit: MEMORY.maxLength }));
        // Going on with nothing written passes it by, and keeps nothing; nor does a field of spaces.
        if (memoryPrompts === 2) {
          type(field, "   ");
          await clickText(CONTINUE);
          continue;
        }
        type(field, memoryPrompts === 1 ? "A long lunch by the lake" : `A quiet moment ${memoryPrompts}`);
        expect($(".memory-count").textContent).toBe(shared("memory.count", { count: field.value.length, limit: MEMORY.maxLength }));
        await clickText(CONTINUE);
        continue;
      }
      const i = Number(now.slice("reflect:".length));
      expect(now).toBe(`reflect:${i}`);
      asked.push($("h1").textContent ?? "");
      if (i === 2) {
        // Left unfinished: the dashboard carries on at the very step.
        await clickText(onboarding("common.leave-for-now"));
        await clickText(everyday("dashboard.first-meeting-carry-on"));
        expect(step()).toBe("reflect:2");
        expect($(".step-reflect").textContent).toContain(onboarding("reflect.count", { number: 3, total: PROMPTS }));
      }
      fillAll((f) => (i === 0 && f === 0 ? "Work was busy, a new job. Writing kept me sane. The gym fell away." : `Some words ${i}.${f}`));
      await clickText(CONTINUE);
    }
    // Every reflection the preference allows, in order: faith and a tradition's too, as chosen.
    const reflections = forPreference(parsePrompts(contentText("onboarding/day-one-prompts.txt")), { faith: "faith", tradition: "christian" });
    expect(asked).toHaveLength(PROMPTS);
    expect(asked).toEqual(reflections.map((p) => p.text));
    for (const tag of ["spiritual", "faith", "faith:christian"]) expect(reflections.some((p) => p.tags.includes(tag)), tag).toBe(true);
    expect(memoryPrompts).toBeGreaterThanOrEqual(3);
    expect(asked.join(" ")).not.toMatch(/@/);
    // Each follow-up is its own answer, under its question's bucket.
    expect(db.answers.find((a: any) => a.prompt === fieldsOf(reflections[0]!)[1])).toMatchObject({ bucket: reflections[0]!.bucket, answer: "Some words 0.1" });
    // The inner life: four fields drawn from its set, saved with the meeting, its heading not a field.
    const inner = db.draws.filter((d: any) => d.meetingId === "m" && d.bucket === "inner-life");
    expect(inner).toHaveLength(4);
    expect(db.answers.filter((a: any) => a.bucket === "inner-life").map((a: any) => a.prompt)).toEqual(inner.map((d: any) => d.prompt));
    // Memories: one a prompt, of this year; the one passed by kept nothing.
    const mine = db.memories.filter((m: any) => m.meetingId === "m");
    expect(mine).toHaveLength(memoryPrompts - 1);
    expect(mine[0]).toMatchObject({ text: "A long lunch by the lake", year: 2026 });
    expect(mine.map((m: any) => m.text.trim()).every(Boolean)).toBe(true);

    // How the year felt: the hundred-bar gauge, no lock. A draft until the first stone.
    expect($("h1").textContent).toBe(script(ONBOARDING, "felt", { year: "2026" }).heading);
    expect(document.body.textContent).not.toMatch(/lock/i);
    expect($$(".step-felt .led-gauge .led")).toHaveLength(100);
    expect($(".step-felt .led-gauge").getAttribute("aria-valuemin")).toBe("1");
    await clickText(CONTINUE);
    expect(step()).toBe("felt");
    expect($(".step > .note").textContent).toBe(onboarding("felt.move-slider"));
    await setSlider(64);
    expect($(".led-number").textContent).toBe("64");
    expect($$(".step-felt .led.lit")).toHaveLength(64);
    // Each bar its own colour: the first and the last differ.
    const bars = $$(".step-felt .led");
    expect(bars[0]!.style.getPropertyValue("--led-on")).not.toBe(bars[99]!.style.getPropertyValue("--led-on"));
    // Continue keeps a value set from the keys before their pause.
    await clickText(CONTINUE);
    expect(db.felt).toHaveLength(0);
    expect(JSON.parse(db.drafts["felt:m:overall"])).toMatchObject({ score: 64 });

    // The halfway point (ADR-0028): a word to step away, what the second half holds, the Cairn's picture, and the plain arrow on.
    expect(step()).toBe("halfway");
    expect($(".step-halfway .duration")).toBeNull();
    expect($(".step-halfway .cairn-scene")).not.toBeNull();
    for (const line of script(ONBOARDING, "halfway", { "next-year": "2027" }).lines) expect($(".step-halfway").textContent).toContain(line);
    expect($(".step-halfway").textContent).not.toContain(onboarding("halfway.welcome-back", { name: "Sam" }));
    expect($$("button").some((b) => b.textContent === meetings("send-off.stop"))).toBe(false);
    // Left here, it reopens here, and says welcome back.
    await clickText(onboarding("common.leave-for-now"));
    await clickText(everyday("dashboard.first-meeting-carry-on"));
    expect(step()).toBe("halfway");
    expect($(".step-halfway").textContent).toContain(onboarding("halfway.welcome-back", { name: "Sam" }));
    await clickText(CONTINUE);
    expect(step()).toBe("areas-intro");
    await clickText(CONTINUE);

    // Areas: suggestions up front, from the writing first.
    expect(step()).toBe("categories");
    expect($$(".chips-writing .chip").map((c) => c.textContent)).toEqual(["Career", "Health", "Creativity"]);
    expect($$(".chips-common .chip").map((c) => c.textContent)).toEqual(["Finances", "Relationships", "Housekeeping", "Hobbies", "Learning", "Faith", "Spirituality", "Side Projects"]);
    // No count of the areas, and the suggestions with no label of their own.
    expect($(".area-count")).toBeNull();
    expect($(".chips-common .chips-label")).toBeNull();
    // No splitting or combining: areas are only typed, added and removed.
    expect($$(".step-categories select, .merge-form")).toHaveLength(0);
    // "Area" was taught on the screen before: it is linked here.
    if (/\barea/i.test(script(ONBOARDING, "categories").lines.join(" "))) expect($$(".step-categories .script .term").map((t) => t.textContent!.toLowerCase())).toContainEqual(expect.stringMatching(/^areas?$/));
    await clickText("Career");
    await clickText("Health");
    await clickText(onboarding("common.remove", { what: "Health" }));
    type(labelled(onboarding("categories.new-area-label")), "Body");
    await submit($(".inline-form") as HTMLFormElement);
    expect($$(".chosen li").map((l) => l.textContent)).toEqual(["Career", "Body"]);
    // Add is a plus alone, named for a screen reader.
    const add = $(".inline-form button[type='submit']");
    expect(add.getAttribute("aria-label")).toBe(onboarding("common.add"));
    expect(add.textContent).toBe("");
    await clickText("Housekeeping");
    // Enter in the empty field, the only one on the screen, Continues.
    await press("Enter", labelled(onboarding("categories.new-area-label")));

    // How each area felt: one area a page, on the slider.
    expect(step()).toBe("category-felt:0");
    for (const [i, name] of ["Career", "Body", "Housekeeping"].entries()) {
      expect($(".paged .progress").textContent).toBe(onboarding("common.area-progress", { number: i + 1, total: 3 }));
      expect($(".paged h2").textContent).toBe(name);
      if (i === 0) {
        await clickText(CONTINUE);
        expect($(".step > .note").textContent).toBe(onboarding("category-felt.move-slider"));
      }
      expect($$(".paged .led-gauge .led")).toHaveLength(100);
      await setSlider(55);
      type(labelled<HTMLTextAreaElement>(onboarding("category-felt.why-label")), "Fine");
      await clickText(CONTINUE);
    }
    // Levels, explained on the same screen (ADR-0028), the longer words in the reminder, and never "weight".
    expect(step()).toBe("levels");
    for (const line of script(ONBOARDING, "levels").lines) expect($(".step-levels").textContent).toContain(line);
    expect($(".step-levels").textContent).not.toMatch(/weigh/i);
    if (/\blevel/i.test(script(ONBOARDING, "levels").lines.join(" "))) expect($$(".step-levels .script .term").map((t) => t.textContent!.toLowerCase())).toContainEqual(expect.stringMatching(/^levels?$/));
    expect($$(".level-card .felt-mark-number").map((n) => n.textContent)).toEqual(["55", "55", "55"]);
    await pickChoice(onboarding("levels.core"), $$(".level-card")[0]!);
    expect(db.categories[0].versions.at(-1).level).toBe("Core");
    await clickText(CONTINUE);

    // Direction, with no picture, then the vision and the marks: one field each, and a picture at the foot.
    expect(step()).toBe("direction");
    expect($(".step-direction svg")).toBeNull();
    await clickText(CONTINUE);
    expect(step()).toBe("vision");
    expect(document.body.textContent).toContain(onboarding("common.age-line", { year: 2056, age: 66 }));
    expect($$(".step-vision textarea")).toHaveLength(1);
    expect($(".step-vision .scene-vision")).not.toBeNull();
    type(labelled<HTMLTextAreaElement>(shared("trajectory.vision")), "A quiet house by the sea");
    await clickText(CONTINUE);
    expect(db.trajectory.find((t: any) => t.kind === "vision" && t.categoryId === null).versions.at(-1).text).toBe("A quiet house by the sea");
    expect(step()).toBe("toward-ten");
    // The line written one step before, quoted (ADR-0028).
    expect($(".step-toward-ten .above").textContent).toContain("A quiet house by the sea");
    await clickText(CONTINUE);
    expect(step()).toBe("ten-year");
    expect($(".above").textContent).toContain("A quiet house by the sea");
    expect($(".step-ten-year .scene-ten-year")).not.toBeNull();
    // The heading's Waystone words are linked too, every one taught before this screen (ADR-0026).
    const tenHeading = $(".step-ten-year h1").textContent!;
    expect($$(".step-ten-year h1 .term").map((t) => t.textContent)).toEqual(linkable(tenHeading, taughtBefore(onboardingSteps(3, [1]), "ten-year", glossaryWords())));
    type(labelled<HTMLTextAreaElement>(shared("trajectory.ten-year")), "Ten");
    await clickText(BACK);
    await clickText(BACK);
    expect(step()).toBe("vision");
    expect(labelled<HTMLTextAreaElement>(shared("trajectory.vision")).value).toBe("A quiet house by the sea");
    await clickText(CONTINUE);
    await clickText(CONTINUE);
    expect(labelled<HTMLTextAreaElement>(shared("trajectory.ten-year")).value).toBe("Ten");
    await clickText(CONTINUE);
    expect(step()).toBe("toward-five");
    expect($(".step-toward-five .above").textContent).toContain("Ten");
    // A 5-year line kept for an area before marks were one field (2026-12-14): shown in the field, under the whole-life words.
    handlers.save_trajectory_version!({ input: { itemId: null, kind: "five-year", categoryId: db.categories[0].id, text: "Run my own studio", effectiveOn: "2027-01-01" } });
    await clickText(CONTINUE);
    expect(step()).toBe("five-year");
    expect($(".step-five-year .scene-five-year")).not.toBeNull();
    const five = labelled<HTMLTextAreaElement>(shared("trajectory.five-year"));
    expect(five.value).toBe(shared("trajectory.area-line", { area: "Career", text: "Run my own studio" }));
    // Changed, the field holds it all: the area's own line is set aside, as setup.
    type(five, `Five\n${five.value}`);
    await clickText(CONTINUE);
    const fiveLines = db.trajectory.filter((t: any) => t.kind === "five-year");
    expect(fiveLines.find((t: any) => t.categoryId === null).versions.at(-1).text).toBe(`Five\n${shared("trajectory.area-line", { area: "Career", text: "Run my own studio" })}`);
    expect(fiveLines.find((t: any) => t.categoryId === db.categories[0].id).versions.at(-1)).toMatchObject({ retired: true, reason: onboarding("common.setup-removal") });

    // Stepping stones: explained, then two stages in time, now to five years first (ADR-0028), three at most each.
    expect(step()).toBe("stones-intro");
    for (const line of script(ONBOARDING, "stones-intro").lines) expect($(".step-stones-intro").textContent).toContain(line);
    // Three stones at the card's foot, and no other picture.
    expect($$(".step-stones-intro svg")).toHaveLength(3);
    expect($$(".step-stones-intro .stones-foot svg")).toHaveLength(3);
    await clickText(CONTINUE);
    expect(step()).toBe("stones-near");
    expect($(".step-stones-near .stones svg")).toBeNull();
    expect($$(".stone-field")).toHaveLength(3);
    expect($$(".stone-example")).toHaveLength(3);
    // The mark the stones lead to, quoted at the top.
    expect($(".step-stones-near .stone-path .above").textContent).toContain("Five");
    expect($(".step-stones-near").textContent).toContain(onboarding("common.core-areas", { areas: "Career" }));
    type(labelled(shared("stones.label", { number: 1 })), "Learn to sail");
    type(labelled(shared("stones.label", { number: 2 })), "Save a deposit");
    await clickText(CONTINUE);
    expect(step()).toBe("stones-far");
    expect($(".step-stones-far .stone-path .above").textContent).toContain("Ten");
    type(labelled(shared("stones.label", { number: 1 })), "Move to the coast");
    await clickText(CONTINUE);
    const stones = db.trajectory.filter((t: any) => t.kind === "stepping-stone");
    expect(stones.map((t: any) => [t.stage, t.versions.at(-1).text])).toEqual([["near", "Learn to sail"], ["near", "Save a deposit"], ["far", "Move to the coast"]]);

    // Goals: explained first, then one area a screen (ADR-0028).
    expect(step()).toBe("goals-intro");
    await clickText(CONTINUE);
    expect(step()).toBe("area-goals:0");
    expect($(".paged .progress").textContent).toBe(onboarding("common.area-progress", { number: 1, total: 3 }));
    // No open question at the top, no hints, no count of goals: the cards are the screen.
    expect($(".step textarea")).toBeNull();
    // The nearest stepping stone, quoted; not the 5-year mark (Noah, 2026-12-14, third round).
    expect($(".step-area-goals").textContent).toContain("Learn to sail");
    expect($(".step-area-goals").textContent).not.toContain("Run my own studio");
    // Six cards in one column, plain names only; no area, priority or Elevated here.
    const card = (key: string) => onboarding(`area-goals.card-${key}`);
    const NAME = onboarding("area-goals.name-label");
    const KEEP = onboarding("area-goals.save");
    const cardRow = (key: string) => $$(".kind-card").find((c) => c.querySelector(".choice-text")?.textContent === card(key))!;
    const openSection = () => $$(".kind-card-section");
    expect($$(".kind-card .choice-text").map((c) => c.textContent)).toEqual(["often", "less", "number", "show-up", "rate", "done"].map(card));
    // Each card with its example, dimmed beside the name (fourth round).
    expect($$(".kind-card .kind-card-example").map((c) => c.textContent)).toEqual(["often", "less", "number", "show-up", "rate", "done"].map((k) => onboarding(`area-goals.card-${k}-example`)));
    expect(labelled(shared("goal-form.area"), ".goal-composer")).toBeNull();
    expect(labelled(shared("goal-form.elevated"), ".goal-composer")).toBeNull();
    expect($(".goal-composer").textContent).not.toContain(shared("goal-form.priority"));
    // Nothing open yet: no name field and no blanks until a card is opened.
    expect(labelled(NAME)).toBeNull();
    expect($(".fill-in")).toBeNull();
    expect(openSection()).toHaveLength(0);
    // Opening a card shows, beneath it, the goal's name and only that card's blanks.
    await pickChoice(card("often"));
    expect(openSection()).toHaveLength(1);
    expect(cardRow("often").getAttribute("aria-expanded")).toBe("true");
    expect(cardRow("often").nextElementSibling).toBe(openSection()[0]);
    expect(openSection()[0]!.contains(labelled(NAME))).toBe(true);
    expect(labelled(onboarding("area-goals.count-label"), ".fill-in").value).toBe("3");
    const oftenPeriods = labelled<HTMLSelectElement>(onboarding("area-goals.per-label"), ".fill-in");
    expect(oftenPeriods.value).toBe("week");
    expect([...oftenPeriods.options].map((o) => o.value)).toEqual(["day", "week", "month", "quarter"]);
    // No "100 = …" line on this screen.
    expect($(".goal-composer .meaning")).toBeNull();
    // Kept with a plus, named for what it does, right beside the name; no Never mind.
    const keep = labelled<HTMLButtonElement>(KEEP, ".kind-card-section");
    expect(keep.type).toBe("submit");
    expect(keep.textContent).toBe("");
    expect(keep.previousElementSibling).toBe(labelled(NAME));
    expect($$(".kind-card-section button").filter((b) => b.textContent !== "" && !b.closest(".dropdown"))).toHaveLength(0);
    // A name typed in one card goes with it to the next; one card is open at a time.
    type(labelled(NAME), "Deep work");
    await pickChoice(card("less"));
    expect(openSection()).toHaveLength(1);
    expect(cardRow("often").getAttribute("aria-expanded")).toBe("false");
    expect(cardRow("less").nextElementSibling).toBe(openSection()[0]);
    expect(labelled(NAME).value).toBe("Deep work");
    // Opening it again closes it.
    await pickChoice(card("less"));
    expect(openSection()).toHaveLength(0);
    await pickChoice(card("often"));
    type(labelled(NAME), "");
    await submit($(".goal-composer") as HTMLFormElement);
    expect($(".kind-card-section .note").textContent).toBe(onboarding("area-goals.write-it"));
    type(labelled(NAME), "Deep work");
    await submit($(".goal-composer") as HTMLFormElement);
    expect(db.goals[0].versions[0]).toMatchObject({ effectiveOn: "2027-01-01", categoryId: db.categories[0].id, priority: "Medium", config: { style: "frequency", times: 3, per: "week" } });
    expect(db.goals[0].versions[0].elevated).toBeUndefined();
    // A finished goal is a small row, with no "100 = …" line; another can be added.
    expect($$(".paged .plan-item").map((r) => r.firstChild!.firstChild!.textContent)).toEqual(["Deep work"]);
    expect($(".paged .plan-item .meaning")).toBeNull();
    expect($(".goal-composer")).toBeNull();
    expect($(".goal-count")).toBeNull();
    await clickText(CONTINUE);
    expect($(".paged h2").textContent).toBe("Body");
    // Hit a number, per session: a second line for the sessions, named as the user likes.
    await pickChoice(card("number"));
    type(labelled(NAME), "Words");
    const numberPer = labelled<HTMLSelectElement>(onboarding("area-goals.number-per-label"), ".fill-in");
    expect([...numberPer.options].map((o) => o.value)).toEqual(["session", "day", "week", "month", "quarter"]);
    expect(numberPer.value).toBe("session");
    const sessionsLine = () => labelled(onboarding("area-goals.number-sessions-label"), ".fill-in").closest(".config") as HTMLElement;
    expect(sessionsLine().hidden).toBe(false);
    type(labelled(onboarding("area-goals.number-sessions-label"), ".fill-in"), "3");
    type(labelled(onboarding("area-goals.number-sessions-name-label"), ".fill-in"), "sittings");
    expect(labelled<HTMLSelectElement>(onboarding("area-goals.number-sessions-per-label"), ".fill-in").value).toBe("week");
    await submit($(".goal-composer") as HTMLFormElement);
    const words = () => db.goals.find((g: any) => g.versions[0].name === "Words");
    expect(words().versions.at(-1).config).toEqual({ style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessions: { count: 3, per: "week", label: "sittings" }, unit: "words" });
    // Hit a number as a total: picking a period hides the sessions line.
    await clickText(onboarding("area-goals.add-another"));
    await pickChoice(card("number"));
    type(labelled(NAME), "Pushups");
    type(labelled(onboarding("area-goals.number-unit-label"), ".fill-in"), "pushups");
    type(labelled(onboarding("area-goals.count-label"), ".fill-in"), "100");
    type(labelled(onboarding("area-goals.number-per-label"), ".fill-in"), "day");
    expect(sessionsLine().hidden).toBe(true);
    await submit($(".goal-composer") as HTMLFormElement);
    const pushups = () => db.goals.find((g: any) => g.versions[0].name === "Pushups");
    expect(pushups().versions.at(-1).config).toEqual({ style: "qualitative", kind: "concrete", target: { amount: 100, per: "day" }, unit: "pushups" });
    await clickText(onboarding("common.remove", { what: "Pushups" }));
    // Rate how I did: daily, weekly or monthly, and where you are now on the Signals' gauge, from 6; the target two above, unsaid.
    await clickText(onboarding("area-goals.add-another"));
    await pickChoice(card("rate"));
    type(labelled(NAME), "Handling conflict");
    const cadence = labelled<HTMLSelectElement>(onboarding("area-goals.rate-cadence-label"), ".fill-in");
    expect([...cadence.options].map((o) => o.textContent)).toEqual([onboarding("area-goals.rate-daily"), onboarding("area-goals.rate-weekly"), onboarding("area-goals.rate-monthly")]);
    const gauge = labelled<HTMLElement>(onboarding("area-goals.rate-start-label"), ".fill-in");
    expect(gauge.classList.contains("led-gauge")).toBe(true);
    expect(gauge.getAttribute("aria-valuenow")).toBe("6");
    expect($$(".fill-in .quiet")).toHaveLength(0);
    gauge.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    gauge.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    gauge.dispatchEvent(new Event("blur"));
    type(cadence, "monthly");
    await submit($(".goal-composer") as HTMLFormElement);
    const conflict = () => db.goals.find((g: any) => g.versions[0].name === "Handling conflict");
    expect(conflict().versions.at(-1).config).toEqual({ style: "rating", cadence: "monthly", target: 6, start: 4 });
    // Changed in place to a one-off: typed like the birth date, with one quiet line for the default.
    await clickText(onboarding("area-goals.change", { what: "Handling conflict" }));
    expect(cardRow("rate").getAttribute("aria-expanded")).toBe("true");
    expect(labelled(NAME).value).toBe("Handling conflict");
    await pickChoice(card("done"));
    expect($(".fill-in input[type='date']")).toBeNull();
    const defaultLine = () => $$(".fill-in p.quiet").find((p) => p.textContent === onboarding("area-goals.done-default"))!;
    expect(defaultLine().hidden).toBe(false);
    const dueBox = (key: string) => labelled(onboarding(key), ".fill-in");
    type(dueBox("profile.day-label"), "15");
    expect(defaultLine().hidden).toBe(true);
    // Half a date is said, not guessed.
    await submit($(".goal-composer") as HTMLFormElement);
    expect($(".kind-card-section .note").textContent).toBe(onboarding("area-goals.done-incomplete"));
    type(dueBox("profile.day-label"), "");
    expect(defaultLine().hidden).toBe(false);
    type(dueBox("profile.day-label"), "15");
    type(dueBox("profile.month-label"), "02");
    type(dueBox("profile.year-label"), "2027");
    await submit($(".goal-composer") as HTMLFormElement);
    expect(conflict().versions.at(-1).retired).toBe(true);
    expect(db.tasks.map((x: any) => [x.versions.at(-1).title, x.plannedAt, x.versions.at(-1).status, x.versions.at(-1).dueOn])).toEqual([["Handling conflict", "m", "open", "2027-02-15"]]);
    // With no date it is the plan's first quarter's, though January 1st, 2027 is in Q4 2026's last week (ADR-0039).
    await clickText(onboarding("area-goals.change", { what: "Handling conflict" }));
    for (const key of ["profile.day-label", "profile.month-label", "profile.year-label"]) type(dueBox(key), "");
    await submit($(".goal-composer") as HTMLFormElement);
    expect(db.tasks[0].versions.at(-1)).toMatchObject({ dueOn: null, quarter: "2027-Q1", status: "open" });
    await clickText(onboarding("common.remove", { what: "Handling conflict" }));
    expect(db.tasks[0].versions.at(-1).status).toBe("dropped");
    // More than an area holds well, for the load check to notice.
    for (const extra of ["Extra 1", "Extra 2", "Extra 3", "Extra 4"]) {
      await clickText(onboarding("area-goals.add-another"));
      await pickChoice(card("often"));
      type(labelled(NAME), extra);
      await submit($(".goal-composer") as HTMLFormElement);
    }
    // A name started and not kept is said, not lost.
    await clickText(onboarding("area-goals.add-another"));
    await pickChoice(card("often"));
    type(labelled(NAME), "Half a thought");
    await clickText(CONTINUE);
    expect($(".step > .note").textContent).toBe(onboarding("area-goals.unsaved"));
    type(labelled(NAME), "");
    await clickText(CONTINUE);
    expect($(".paged h2").textContent).toBe("Housekeeping");
    // Housekeeping, with no goal: Continue moves on, and nothing nags.
    await clickText(CONTINUE);
    expect($(".step > .note").textContent).toBe("");
    // No Signals here: they come later (ADR-0026).
    expect(step()).toBe("focus");
    expect(db.signals).toHaveLength(0);

    // The focus: optional, none chosen until another is.
    expect($(".step-focus .choice[aria-pressed='true'] .choice-text").textContent).toBe(onboarding("focus.none"));
    await clickText(BACK);
    expect($(".paged h2").textContent).toBe("Housekeeping");
    await clickText(CONTINUE);
    expect(step()).toBe("focus");
    await pickChoice("Career");
    await clickText(CONTINUE);

    // Order what matters (ADR-0028): optional, every goal in Medium to start, moved with its buttons.
    expect(step()).toBe("order");
    const group = (name: string) => $$(".priority-group").find((g) => g.querySelector("h3")!.textContent === name)!;
    const [HIGH, MEDIUM, LOW] = [onboarding("order.high"), onboarding("order.medium"), onboarding("order.low")];
    expect(group(MEDIUM).querySelectorAll(".priority-goal")).toHaveLength(6);
    expect(group(HIGH).querySelectorAll(".priority-goal")).toHaveLength(0);
    await clickText(onboarding("order.up", { what: "Deep work" }));
    expect(group(HIGH).textContent).toContain("Deep work");
    expect(db.goals[0].versions.at(-1).priority).toBe("High");
    await clickText(onboarding("order.down", { what: "Extra 3" }));
    expect(group(LOW).textContent).toContain("Extra 3");
    await clickText(CONTINUE);

    // Elevate a goal: optional, and said to be; at most one.
    expect(step()).toBe("elevate");
    for (const line of script(ONBOARDING, "elevate").lines) expect($(".step-elevate").textContent).toContain(line);
    expect($(".step-elevate .choice[aria-pressed='true'] .choice-text").textContent).toBe(onboarding("elevate.none"));
    await pickChoice("Words");
    await pickChoice("Deep work");
    await tick();
    const elevated = () => db.goals.filter((g: any) => g.versions.at(-1).elevated).map((g: any) => g.versions.at(-1).name);
    expect(elevated()).toEqual(["Deep work"]);
    // And let go again: none is the choice.
    await pickChoice(onboarding("elevate.none"));
    await tick();
    expect(elevated()).toEqual([]);
    await clickText(CONTINUE);

    // Quick overview (fourth round): the table is the slide, a faint header, the level in words, task pips then goal pips.
    expect(step()).toBe("load");
    expect($("h1").textContent).toBe(script(ONBOARDING, "load").heading);
    expect($$(".load-card thead th").map((th) => th.textContent)).toEqual(["area", "weight", "tasks", "goals"].map((c) => onboarding(`load.column-${c}`)));
    expect($$(".load-card tbody tr")).toHaveLength(3);
    const cells = (row: number) => [...$$(".load-card tbody tr")[row]!.children];
    expect(cells(1)[0]!.textContent).toBe("Body");
    expect(cells(0)[1]!.textContent).toBe(onboarding("levels.core"));
    expect($(".load-card svg")).toBeNull();
    expect(cells(1)[2]!.querySelectorAll(".dot")).toHaveLength(0);
    expect(cells(1)[3]!.querySelectorAll(".dot")).toHaveLength(5);
    // A watched area: no pips at all.
    expect(cells(2)[3]!.querySelectorAll(".dot")).toHaveLength(0);
    const watching = onboarding("goals.watching").toLowerCase();
    // Under it only the totals as chips, Areas, Tasks, Goals, and one sentence; no question, no lighten, no trimming.
    expect($$(".load-totals .chip").map((c) => c.textContent)).toEqual([onboarding("load.chip-areas-many", { count: 3 }), onboarding("load.chip-tasks-many", { count: 0 }), onboarding("load.chip-goals-many", { count: 6 })]);
    expect($(".load-onward").textContent).toBe(onboarding("load.onward"));
    expect($(".lighten")).toBeNull();
    expect($$(".step-load .actions button, .step-load .step-onward button").filter((b) => b.textContent !== "")).toHaveLength(0);
    await clickText(CONTINUE);

    // The Meeting report (ADR-0032): the report as it will be written, with nothing to change on it.
    expect(step()).toBe("review");
    expect($("h1").textContent).toBe(script(ONBOARDING, "review").heading);
    expect($$(".step-review .edit-link")).toHaveLength(0);
    const paper = $(".step-review .report-paper");
    expect(paper.querySelector("h2")!.textContent).toBe(meetings("report.title-yearly", { label: "2026" }));
    const review = $(".step-review").closest(".slide-frame")!.textContent!;
    // The felt scores still drafts, as they stand; the trajectory and the plan.
    for (const part of [meetings("report.felt-only"), "A quiet house by the sea", "Ten", "Five", "Move to the coast", "Learn to sail", "Save a deposit", "Deep work", meetings("report.watching")]) {
      expect(review).toContain(part);
    }
    expect(paper.querySelector("table")!.textContent).toContain("64");
    // The way on is the plain arrow, and no note beside it.
    expectPlainArrow();
    expect($(".step-review").closest(".slide-frame")!.querySelector(".step-onward .quiet")).toBeNull();
    // Never the full record: that is the file's alone.
    expect(review).not.toContain(meetings("report.full-record"));
    expect(paper.querySelector("pre")).toBeNull();
    expect(review).not.toMatch(/NaN|undefined|\*\*/);
    expect(review).not.toContain(everyday("check-in.signals"));
    // To change something, the user goes back through the meeting; here, the changes made there.
    const overallDraft = readFeltDraft(db.drafts["felt:m:overall"])!;
    handlers.save_draft!({ key: "felt:m:overall", text: feltDraftText({ ...overallDraft, score: 65 }) });
    for (const g of db.goals.filter((x: any) => x.versions.at(-1).name.startsWith("Extra"))) {
      handlers.save_goal_version!({ input: { ...g.versions.at(-1), goalId: g.id, effectiveOn: "2027-01-01", retired: true, reason: null, meetingId: null } });
    }
    const visionItem = db.trajectory.find((i: any) => i.kind === "vision" && !i.categoryId);
    handlers.save_trajectory_version!({ input: { itemId: visionItem.id, kind: "vision", text: "A quiet house by the sea, near friends", effectiveOn: "2027-01-01" } });
    // A vision line kept for an area before marks were one field (2026-12-14): it still reaches the report.
    handlers.save_trajectory_version!({ input: { itemId: null, kind: "vision", categoryId: db.categories[0].id, text: "Work I'm proud of, on my own terms", effectiveOn: "2027-01-01" } });
    await clickText(CONTINUE);

    // The stone sets the felt scores for good (ADR-0023), then the report is kept.
    expect(db.meeting.finishedAt).not.toBeNull();
    expect(db.felt.map((f: any) => [f.scope, f.score])).toEqual([["overall", 65], ["category", 55], ["category", 55], ["category", 55]]);
    expect(Object.keys(db.drafts).filter((k) => k.startsWith("felt:"))).toEqual([]);
    expect($("h1").textContent).toBe(onboarding("review.stone-laid"));
    expect($(".path").textContent).toContain(onboarding("review.plan-leading", { goals: onboarding("common.goals-many", { count: 2 }), areas: areaCount(3), area: "Career" }));
    expect($(".step-laid .duration").textContent).toMatch(shape(onboarding("review.took")));
    expect(db.reports).toHaveLength(1);
    const md = db.reports[0].markdown;
    expect(md).toContain(`# ${meetings("report.title-yearly", { label: "2026" })}`);
    expect(md).toContain(meetings("report.felt-only"));
    expect(md).toContain(`| **${meetings("report.overall")}** | **65** |`);
    expect(md).toContain(`**${meetings("report.vision")}**  \n*"A quiet house by the sea, near friends"*`);
    expect(md).toContain(`### Housekeeping\n\n| | ${meetings("report.col-felt")} |\n|---|---:|\n| **Housekeeping** | **55** |\n\n*${meetings("report.felt-note", { note: "Fine" })}*`);
    // The slide showed everything above the full record; the file holds the record too.
    expect(md).toContain(`## ${meetings("report.full-record")}\n\n\`\`\`text\nSam · born 1990-04-12`);
    // Each follow-up sits under its own question.
    const [q, f, next] = [fieldsOf(reflections[0]!)[0]!, fieldsOf(reflections[0]!)[1]!, fieldsOf(reflections[1]!)[0]!].map((t) => md.indexOf(`**${t}**`));
    expect(q).toBeGreaterThan(0);
    expect(q < f! && f! < next!).toBe(true);
    for (const field of fieldsOf(reflections.find((p) => p.tags.includes("faith:christian"))!)) expect(md).toContain(field);
    expect(md).toContain(`**${meetings("report.memories-year", { year: 2026 })}**\n\n> A long lunch by the lake`);
    // Area marks are no longer part of the design (ADR-0032).
    expect(md).not.toContain("Work I'm proud of, on my own terms");
    expect(md).toContain(`**${meetings("report.ten-year")}**  \n*"Ten"*\n\n> **${meetings("report.stones-far")}**\n>\n> - *Move to the coast*`);
    expect(md).toContain(`**Housekeeping** (Important)\n\n- ${meetings("report.watching")}`);
    expect(md).not.toContain("Gym");
    expect(md.slice(0, md.indexOf(meetings("report.full-record")))).not.toContain("1990");
    expect(md).not.toMatch(/NaN|@spiritual|@faith/);
    await clickText(shared("stone.back-to-dashboard"));
    // Before the quarter begins: its goals shown greyed, nothing in them to press, and when it begins in Today's corner.
    expect($(".today-panel .panel-header .panel-note").textContent).toBe(everyday("dashboard.quarter-begins", { date: shortDayMonth("2027-01-01") }));
    expect($(".today-panel .plan-ahead").hasAttribute("inert")).toBe(true);
    expect($$(".today-panel .plan-ahead .entry-name > span:first-child").map((e) => e.textContent)).toEqual(["Deep work", "Words"]);
    expect($$(".today-panel .plan-ahead .entry-count")).toHaveLength(0);
    expect($(".countdown").textContent).toBe(countdown(84, "2027-03-24"));
    // One memory a day, with no skipping and nothing to press under it.
    expect($(".memory-of-the-day .memory")).not.toBeNull();
    expect($$(".memory-of-the-day button")).toHaveLength(0);

    // A day in January, by rendering the dashboard again.
    vi.setSystemTime(new Date(2027, 0, 5, 10));
    const { renderDashboard } = await import("../../app/src/screens/dashboard.ts");
    const { createClient } = await import("../../app/src/data/client.ts");
    // The automatic backup failed as the app opened: it still opens, and says so quietly.
    db.backupProblem = "The backups folder couldn't be made (disk full).";
    await renderDashboard($("#app"), createClient());
    await tick();
    expect($(".backup-problem").textContent).toContain(everyday("notices.backup-failed", { problem: "The backups folder couldn't be made (disk full)." }));
    db.backupProblem = null;
    await renderDashboard($("#app"), createClient());
    await tick();
    expect($(".backup-problem")).toBeNull();
    expect($(".countdown").textContent).toBe(countdown(78, "2027-03-24"));
    // No Signals yet: the panel holds only its short note, and its plus.
    expect($(".signals-panel .check-in").textContent).toBe(everyday("check-in.signals-empty"));
    // The plus gives way to a small field under the heading: Escape lets it go, and the plus comes back.
    const signalPlus = () => labelled<HTMLButtonElement>(everyday("dashboard.add-signal"), ".signals-panel");
    const signalField = () => labelled<HTMLInputElement>(everyday("add-signal.label"), ".signals-panel");
    signalPlus().click();
    expect(signalPlus().hidden).toBe(true);
    expect(document.activeElement).toBe(signalField());
    signalField().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(signalField()).toBeNull();
    expect(signalPlus().hidden).toBe(false);
    expect(db.signals).toHaveLength(0);
    // Enter keeps one; the field's own plus keeps the next.
    signalPlus().click();
    type(signalField(), "Energy");
    await submit(signalField().form!);
    expect(signalField()).toBeNull();
    signalPlus().click();
    type(signalField(), "Calm");
    await clickText(everyday("add-signal.save"));
    expect(db.signals.map((x: any) => [x.versions[0].name, x.versions[0].effectiveOn])).toEqual([["Energy", "2027-01-05"], ["Calm", "2027-01-05"]]);
    // Adding one answers the first check-in's offer (ADR-0026).
    expect(db.settings.signalsOffered).toBe(true);
    const names = (panel: string) => $$(`${panel} .entry`).map((e) => e.querySelector(".entry-name span")?.textContent ?? e.textContent);
    expect(names(".today-panel")).toEqual(["Deep work", "Words"]);
    expect(names(".signals-panel")).toEqual(["Energy", "Calm"]);
    await clickText(shared("inputs.one-more", { label: "Deep work" }));
    await clickText(shared("inputs.one-more", { label: "Deep work" }));
    expect($(".today-panel .entry .entry-count").textContent).toBe(everyday("week-counts.of", { done: "2", target: "3", unit: "" }));
    const amount = labelled("Words", ".today-panel");
    type(amount, "1,200");
    await tick();
    expect($$(".today-panel .entry-count")[1]!.textContent).toBe(everyday("week-counts.of", { done: "1,200", target: "1,500", unit: " words" }));
    expect($(".day.is-today").className).toContain("day-partial");
    // Each Signal rated on its gauge from the keyboard: unset, then 1, then up to 7.
    for (const signal of ["Energy", "Calm"]) {
      const gauge = labelled<HTMLElement>(signal, ".signals-panel");
      expect(gauge.getAttribute("role")).toBe("slider");
      expect(gauge.hasAttribute("aria-valuenow")).toBe(false);
      const before = calls.filter((c) => c === "rate_signal").length;
      gauge.focus();
      for (const key of ["Home", ...Array(6).fill("ArrowRight")]) gauge.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      gauge.dispatchEvent(new FocusEvent("blur"));
      await tick();
      // Seven keys in a run are one rating kept, not seven.
      expect(calls.filter((c) => c === "rate_signal").length - before).toBe(1);
      expect(db.ratings.find((r: any) => r.day === "2027-01-05" && r.rating === 7)).toBeDefined();
      expect(labelled<HTMLElement>(signal, ".signals-panel").getAttribute("aria-valuenow")).toBe("7");
    }
    expect($(".day.is-today").className).toContain("day-full");
    // Backfill yesterday from the calendar.
    ($$(".day").find((d) => d.getAttribute("aria-label")?.startsWith(longDate("2027-01-04"))) as HTMLElement).click();
    await tick();
    expect($("dialog[open] h2").textContent).toBe(longDate("2027-01-04"));
    labelled<HTMLButtonElement>(shared("inputs.one-less", { label: "Deep work" }), "dialog[open]").click();
    await tick();
    expect(db.checkIns.find((c: any) => c.day === "2027-01-04")).toMatchObject({ value: { count: 0 } });
    const row = document.querySelector("dialog[open] .entry.logged") as HTMLElement;
    row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 5, clientY: 5 }));
    await clickText(everyday("check-in.clear-entry"));
    expect(db.checkIns.find((c: any) => c.day === "2027-01-04").value).toBeNull();
    await clickText(CLOSE);
    // Settings: every setting a row, its name on the left and what sets it on the right.
    await clickText(everyday("dashboard.settings"));
    expect($("dialog[open]").textContent).toContain("Deep work");
    const general = $("dialog[open] .settings-section:not([hidden])");
    expect($$("dialog[open] .settings-section:not([hidden]) .setting-row .setting-name").map((n) => n.textContent)).toEqual(
      ["theme", "name", "birthday", "faith", "tradition"].map((k) => everyday(`settings.${k}`)),
    );
    // The faith preference: three short choices, and the tradition from a dropdown while faith is picked. No question.
    expect(general.textContent).not.toContain(shared("faith.question"));
    const faithRow = labelled<HTMLElement>(everyday("settings.faith"), "dialog[open]");
    const pressed = () => $$("[aria-pressed='true']").filter((b) => faithRow.contains(b)).map((b) => b.textContent);
    expect(pressed()).toEqual([everyday("settings.faith-faith")]);
    const tradition = labelled<HTMLSelectElement>(everyday("settings.tradition"), "dialog[open]");
    expect(tradition.value).toBe("christian");
    expect(tradition.closest<HTMLElement>(".setting-row")!.hidden).toBe(false);
    [...faithRow.querySelectorAll("button")].find((b) => b.textContent === everyday("settings.faith-none"))!.click();
    await tick();
    expect(db.profile).toMatchObject({ faith: "none", tradition: null });
    expect(tradition.closest<HTMLElement>(".setting-row")!.hidden).toBe(true);
    // The birthday in the onboarding's three boxes, with no picker: kept once it is a whole, real date, not before.
    expect($$("dialog[open] input[type='date']")).toHaveLength(0);
    const born = labelled<HTMLElement>(everyday("settings.birthday"), "dialog[open]");
    const boxes = [...born.querySelectorAll<HTMLInputElement>(".date-part")];
    expect(boxes.map((b) => b.value)).toEqual(["12", "04", "1990"]);
    const keepBirthday = async (day: string, month: string, year: string) => {
      [day, month, year].forEach((value, i) => type(boxes[i]!, value));
      born.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      await tick();
    };
    await keepBirthday("7", "x5", "19");
    expect(boxes.map((b) => b.value)).toEqual(["7", "5", "19"]);
    expect(db.profile.birthday).toBe("1990-04-12");
    await keepBirthday("07", "05", "1991");
    expect(db.profile.birthday).toBe("1991-05-07");
    await keepBirthday("12", "04", "1990");
    expect(db.profile.birthday).toBe("1990-04-12");
    // Changing a goal in Settings: no way to switch how it is tracked, no Elevated (kept as it was), no From; why is needed.
    const elevatedBefore = db.goals[0].versions.at(-1).elevated;
    const versionsBefore = db.goals[0].versions.length;
    await clickText(meetings("plan.change", { name: "Deep work" }));
    expect(labelled(shared("goal-form.elevated"), "dialog[open]")).toBeNull();
    expect(labelled(shared("goal-form.tracked-label"), "dialog[open]")).toBeNull();
    expect($$("dialog[open] .goal-form input[type='date']")).toHaveLength(0);
    await submit($("dialog[open] .goal-form") as HTMLFormElement);
    expect($("dialog[open] .goal-form .note").textContent).toBe(shared("goal-form.no-why"));
    expect(db.goals[0].versions).toHaveLength(versionsBefore);
    type(labelled(shared("goal-form.why"), "dialog[open]"), "More realistic");
    await submit($("dialog[open] .goal-form") as HTMLFormElement);
    expect(db.goals[0].versions.at(-1)).toMatchObject({ reason: "More realistic", effectiveOn: "2027-01-05", elevated: elevatedBefore });
    // Each form drops down right under what it changes, one at a time; Save and Retire, and a small cross.
    const rowOf = (name: string) => $$("dialog[open] .plan-item").find((r) => r.querySelector(":scope > span:first-child")?.firstChild?.textContent === name)!;
    const inline = () => $$("dialog[open] .plan-inline");
    await clickText(meetings("plan.change", { name: "Deep work" }));
    expect(inline()).toHaveLength(1);
    expect(rowOf("Deep work").nextElementSibling).toBe(inline()[0]!);
    expect(inline()[0]!.querySelector(".goal-form button[type='submit']")!.textContent).toBe(meetings("plan.save"));
    expect(inline()[0]!.querySelector(".form-cancel")!.getAttribute("aria-label")).toBe(shared("goal-form.cancel"));
    await clickText(meetings("plan.stop-tracking", { name: "Deep work" }));
    expect(inline()).toHaveLength(1);
    expect(rowOf("Deep work").nextElementSibling).toBe(inline()[0]!);
    expect(inline()[0]!.textContent).toContain(meetings("plan.stop-what", { what: meetings("plan.what-tracking", { name: "Deep work" }) }));
    expect(inline()[0]!.querySelector("button[type='submit']")!.textContent).toBe(meetings("plan.stop"));
    // The same button again, the cross, Escape or a press anywhere else lets it go; the dialog stays.
    await clickText(meetings("plan.stop-tracking", { name: "Deep work" }));
    expect(inline()).toHaveLength(0);
    await clickText(meetings("plan.stop-tracking", { name: "Deep work" }));
    await clickText(meetings("plan.cancel"));
    expect(inline()).toHaveLength(0);
    await clickText(meetings("plan.change", { name: "Deep work" }));
    await press("Escape", inline()[0]!.querySelector("input")!);
    expect(inline()).toHaveLength(0);
    expect($("dialog[open]")).not.toBeNull();
    await clickText(meetings("plan.change", { name: "Deep work" }));
    $("dialog[open] .settings-nav").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    expect(inline()).toHaveLength(0);
    // Adding an area: its name and level under the heading's plus, Important to start, and Save.
    await clickText(meetings("plan.add-area"));
    const areaAdd = inline()[0]!;
    expect(areaAdd.previousElementSibling!.classList.contains("panel-header")).toBe(true);
    expect(areaAdd.querySelector(".segment[aria-pressed='true']")!.textContent).toBe(LEVELS.find((l) => l.value === "Important")!.text);
    expect(areaAdd.querySelector("button[type='submit']")!.textContent).toBe(meetings("plan.save"));
    expect(labelled(meetings("common.why"), "dialog[open] .plan-inline")).toBeNull();
    await clickText(meetings("plan.cancel"));
    // Adding a goal: the meeting's six cards under the heading's plus, its area above them; Save once a card is open.
    await clickText(meetings("plan.add-goal-task"));
    const goalAdd = inline()[0]!;
    expect(goalAdd.previousElementSibling!.classList.contains("panel-header")).toBe(true);
    expect(goalAdd.querySelectorAll(".kind-card")).toHaveLength(GOAL_CARDS.length);
    const saveGoal = goalAdd.querySelector<HTMLButtonElement>(".goal-composer button[type='submit']")!;
    expect(saveGoal.textContent).toBe(meetings("plan.save"));
    expect(saveGoal.disabled).toBe(true);
    const often = GOAL_CARDS.find((c) => c.key === "often")!;
    await pickChoice(often.name, goalAdd);
    expect(saveGoal.disabled).toBe(false);
    expect(goalAdd.querySelectorAll(".goal-composer button[type='submit']")).toHaveLength(1);
    const areaPick = labelled<HTMLSelectElement>(shared("goal-form.area"), "dialog[open] .plan-inline");
    const areaId = db.categories.at(-1).id;
    type(areaPick, areaId);
    type(labelled(onboarding("area-goals.name-label"), "dialog[open] .plan-inline"), "Stretch");
    await submit(goalAdd.querySelector("form")!);
    const stretch = db.goals.find((g: any) => g.versions[0].name === "Stretch");
    expect(stretch.versions.at(-1)).toMatchObject({ categoryId: areaId, priority: "Medium", elevated: false, style: "frequency", effectiveOn: "2027-01-05", reason: null, meetingId: null });
    expect(inline()).toHaveLength(0);
    // Retired from under its row, with why.
    await clickText(meetings("plan.stop-tracking", { name: "Stretch" }));
    expect(rowOf("Stretch").nextElementSibling).toBe(inline()[0]!);
    type(labelled(meetings("common.why"), "dialog[open] .plan-inline"), "Trying it out");
    await submit(inline()[0]!.querySelector("form")!);
    expect(stretch.versions.at(-1)).toMatchObject({ retired: true, reason: "Trying it out", effectiveOn: "2027-01-05" });
    await clickText(CLOSE);
    // One-off tasks come from the dashboard.
    await clickText(everyday("dashboard.add-task"));
    // Small: no title, its words, an optional due date in the three boxes every date uses, and Save. No area or priority to pick.
    expect($$("dialog[open] h2")).toHaveLength(0);
    expect($("dialog[open]").classList.contains("dialog-small")).toBe(true);
    expect($("dialog[open]").textContent).toContain(onboarding("area-goals.done-default"));
    expect(labelled(shared("goal-form.priority"), "dialog[open]")).toBeNull();
    expect(labelled(shared("goal-form.area"), "dialog[open]")).toBeNull();
    expect($$("dialog[open] input[type=date]")).toHaveLength(0);
    expect($$("dialog[open] .date-part")).toHaveLength(3);
    expect($("dialog[open] .small-form-foot .button").textContent).toBe(everyday("add-task.save"));
    type(labelled(shared("goal-form.name"), "dialog[open]"), "File the taxes");
    // Half a date is said, quietly, and nothing is added until it is whole or empty.
    type(labelled(onboarding("profile.day-label"), "dialog[open]"), "12");
    await submit($("dialog[open] .task-form") as HTMLFormElement);
    expect(taxes()).toBeUndefined();
    expect($("dialog[open] .note").textContent).toBe(onboarding("area-goals.done-incomplete"));
    type(labelled(onboarding("profile.day-label"), "dialog[open]"), "");
    await submit($("dialog[open] .task-form") as HTMLFormElement);
    // The one dropped while setting up the first meeting stays, dropped, on the record.
    expect(db.tasks.filter((x: any) => x.versions.at(-1).status === "open")).toHaveLength(1);
    expect(taxes().plannedAt).toBeNull();
    // Low and in the Tasks area to start, with no due date: the end of this quarter.
    expect(taxes().versions.at(-1)).toMatchObject({ priority: "Low", categoryId: "tasks", dueOn: null, quarter: "2027-Q1" });
    // In Settings ▸ Goals it is under Tasks, after the areas; never offered as an area anywhere else.
    await clickText(everyday("dashboard.settings"));
    const generic = shared("goal-form.area-generic");
    const taskRow = () => $$("dialog[open] .plan-task").find((row) => row.textContent!.startsWith("File the taxes"))!;
    expect(taskRow().closest(".plan-area")!.querySelector("h4")!.textContent).toBe(meetings("plan.tasks"));
    expect([...taskRow().closest(".plan-editor")!.querySelectorAll(".plan-area h4")].at(-1)!.textContent).toBe(meetings("plan.tasks"));
    expect($$("dialog[open] option").some((o) => o.textContent === generic)).toBe(false);
    // Changed from its pencil: its words, its priority and its area, "Generic" among your areas, and no why.
    await clickText(meetings("plan.change", { name: "File the taxes" }));
    const taskForm = $("dialog[open] .plan-inline .goal-form") as HTMLFormElement;
    expect(labelled(shared("goal-form.why"), "dialog[open] .plan-inline")).toBeNull();
    const area = taskForm.querySelector("select") as HTMLSelectElement;
    expect(area.getAttribute("aria-label")).toBe(shared("goal-form.area"));
    expect(area.value).toBe("tasks");
    expect([...area.options].map((o) => o.textContent)).toEqual([...db.categories.filter((c: any) => !c.versions.at(-1).retired).map((c: any) => c.versions.at(-1).name), generic]);
    // Low, Medium, High, from left to right.
    const priorities = [...taskForm.querySelectorAll<HTMLButtonElement>(".segment")];
    expect(priorities.map((b) => b.textContent)).toEqual(["low", "medium", "high"].map((p) => shared(`goal-form.priority-${p}`)));
    priorities[2]!.click();
    type(area, db.categories[0].id);
    await submit(taskForm);
    expect(taxes().versions.map((v: any) => [v.priority, v.categoryId])).toEqual([["Low", "tasks"], ["High", db.categories[0].id]]);
    expect(taskRow().closest(".plan-area")!.querySelector("h4")!.textContent).toBe(db.categories[0].versions.at(-1).name);
    // A Signal renamed in Settings ▸ Signals: its name alone, a new version from today, no reason asked.
    await clickText(meetings("plan.change", { name: "Calm" }));
    const rename = $("dialog[open] .goal-form") as HTMLFormElement;
    expect([...rename.querySelectorAll("input")].map((i) => i.getAttribute("aria-label"))).toEqual([meetings("plan.name")]);
    type(rename.querySelector("input")!, "Calmness");
    await submit(rename);
    expect(db.signals[1].versions.map((v: any) => v.name)).toEqual(["Calm", "Calmness"]);
    expect(db.signals[1].versions.at(-1)).toMatchObject({ effectiveOn: "2027-01-05", reason: null });
    // Retired the same way: no reason, no day to pick.
    await clickText(meetings("plan.stop-rating", { name: "Calmness" }));
    const stop = $("dialog[open] .goal-form") as HTMLFormElement;
    expect(stop.querySelectorAll("input")).toHaveLength(0);
    await submit(stop);
    expect(db.signals[1].versions.at(-1)).toMatchObject({ retired: true, effectiveOn: "2027-01-05", reason: null });
    await clickText(CLOSE);
    // It shows in the Tasks card, under its area, not in Today's.
    expect($(".tasks-panel .task").textContent).toBe("File the taxes");
    expect($(".today-panel .task")).toBeNull();
    // A task is its words: pressing them marks it done, under Completed at the bottom; pressing again opens it.
    const taskButton = () => $(".tasks-panel .task") as HTMLButtonElement;
    expect(taskButton().tagName).toBe("BUTTON");
    expect(taskButton().getAttribute("role")).toBe("checkbox");
    expect(taskButton().getAttribute("aria-checked")).toBe("false");
    expect($$(".tasks-panel input")).toHaveLength(0);
    expect($(".tasks-panel .tasks-completed")).toBeNull();
    taskButton().focus();
    taskButton().click();
    await tick();
    expect(taxes().versions.at(-1)).toMatchObject({ status: "done", doneOn: "2027-01-05" });
    expect(taskButton().getAttribute("aria-checked")).toBe("true");
    expect(taskButton().closest(".tasks-completed")).not.toBeNull();
    expect($(".tasks-completed h3").textContent).toBe(everyday("check-in.tasks-completed"));
    expect($(".tasks-panel > .check-in > :first-child").textContent).toBe(everyday("check-in.no-tasks"));
    expect(document.activeElement).toBe(taskButton());
    taskButton().click();
    await tick();
    expect(taxes().versions.at(-1)).toMatchObject({ status: "open", doneOn: null });
    expect(taskButton().getAttribute("aria-checked")).toBe("false");
    expect($(".tasks-panel .tasks-completed")).toBeNull();
    // A memory added from the dashboard: no meeting, this year to start.
    await clickText(everyday("memories.add"));
    // As a meeting asks for one: no title, the one line, the field, the year (this one to start), and Save.
    expect($$("dialog[open] h2")).toHaveLength(0);
    expect($("dialog[open] .memory-form > p.script").textContent).toBe(everyday("memories.describe"));
    expect(labelled(everyday("memories.year-label"), "dialog[open]").value).toBe("2027");
    expect($("dialog[open] .small-form-foot .button").textContent).toBe(everyday("memories.save"));
    type($("dialog[open] textarea") as HTMLTextAreaElement, "First snow on the hills");
    await submit($("dialog[open] .memory-form") as HTMLFormElement);
    expect(db.memories.at(-1)).toMatchObject({ meetingId: null, year: 2027, text: "First snow on the hills" });
    // The memory of the day is shown with its year (ADR-0024).
    const ofTheDay = db.memories.find((m: any) => m.text === $("blockquote.memory p").textContent);
    expect(ofTheDay).toBeDefined();
    expect($("blockquote.memory .memory-year").textContent).toBe(String(ofTheDay.year));
    // Past: the stones, and the pool of every memory with its year and where it came from.
    // Greyed out on the dashboard for now; drawn on its own here.
    const { pastDialog } = await import("../../app/src/screens/past.ts");
    await pastDialog(createClient());
    await tick();
    expect($("dialog[open]").textContent).toContain(everyday("past.quarterly-to-come"));
    expect($("dialog[open] .past-stone").textContent).toContain(everyday("past.first-meeting"));
    const pool = $("dialog[open] .memories-pool").textContent!;
    const fromDashboard = everyday("memories.from-dashboard");
    expect(pool).toContain(`First snow on the hills 2027 · ${fromDashboard}`);
    expect(pool).toContain(`A long lunch by the lake 2026 · ${everyday("memories.from-meeting", { meeting: everyday("past.first-meeting").replace(/^The /, "the ") })}`);
    // Every memory can be the memory of the day: nothing to keep one off the dashboard.
    expect($$("dialog[open] .memories-pool button").map((b) => b.getAttribute("aria-label"))).toEqual([everyday("memories.change", { memory: "First snow on the hills" })]);
    // One added from the dashboard can be changed: its words and its year.
    await clickText(everyday("memories.change", { memory: "First snow on the hills" }));
    type([...$$("dialog[open]").at(-1)!.querySelectorAll<HTMLInputElement>("input")].find((i) => i.getAttribute("aria-label") === everyday("memories.year-label"))!, "2026");
    await submit($$("dialog[open]").at(-1)!.querySelector(".memory-form") as HTMLFormElement);
    expect(db.memories.at(-1)).toMatchObject({ text: "First snow on the hills", year: 2026 });
    expect($("dialog[open] .memories-pool").textContent).toContain(`First snow on the hills 2026 · ${fromDashboard}`);
    await clickText(everyday("past.write-again"));
    expect($("dialog[open] .past-stone .note").textContent).toMatch(/No folder is chosen/);
    await clickText(CLOSE);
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
    const early = everyday("dashboard.meeting-start-early", { meeting: "Q1 2027" });
    expect($(".countdown").textContent).toBe(countdown(9, "2027-03-24"));
    expect($$("button").some((b) => b.textContent === early)).toBe(false);
    db.settings.earlyMeetings = true;
    await renderDashboard($("#app"), createClient());
    await tick();
    expect($$("button").some((b) => b.textContent === early)).toBe(true);
    db.settings.earlyMeetings = false;

    vi.setSystemTime(new Date(2027, 2, 24, 10));
    // A goal rated 1 to 10, set in Settings to start with next quarter, from a starting rating of 4 (ADR-0028).
    const body = db.categories.find((c: any) => c.versions.at(-1).name === "Body");
    const rated = handlers.save_goal_version!({ input: { goalId: null, categoryId: body.id, name: "Handling conflict", priority: "Medium", style: "rating", config: { style: "rating", cadence: "weekly", target: 6, start: 4 }, effectiveOn: "2027-03-29", reason: "Worth working on" } });
    db.checkIns.push({ id: id(), goalId: rated.id, day: "2027-03-14", value: { rating: 5 }, loggedAt: now() }, { id: id(), goalId: rated.id, day: "2027-03-21", value: { rating: 6 }, loggedAt: now() });
    await renderDashboard($("#app"), createClient());
    await tick();
    expect($(".countdown").textContent).toBe(meetings("common.status-due", { label: "Q1 2027" }));
    await clickText(everyday("dashboard.meeting-start"));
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
    // The opening's words, with the name filled in.
    const openingLines = script("meetings/quarterly-script.txt", "opening").lines;
    expect(openingLines.length).toBeGreaterThan(0);
    for (const line of openingLines) expect($$(".script").some((p) => shape(line).test(p.textContent!))).toBe(true);
    expect(document.body.textContent).not.toMatch(/\{[a-z-]+\}/);
    if (openingLines.some((line) => line.includes("{name}"))) expect(document.body.textContent).toContain("Sam");
    await clickText(meetings("common.begin"));
    // The questionnaire first, then the drawn questions, with memory prompts between.
    const asked: string[] = [];
    let memories = 0;
    while (step()?.startsWith("question:") || step()?.startsWith("memory:")) {
      if (step()!.startsWith("memory:")) {
        memories += 1;
        // A meeting's memory prompt keeps its nudge toward a kind of memory.
        expect($$(".step-memory .script").some((p) => shape(shared("memory.perhaps")).test(p.textContent!))).toBe(true);
        // Every Waystone word on a meeting's screen is linked, its heading and lines alike.
        for (const line of $$(".step-memory h1, .step-memory .script")) expect([...line.querySelectorAll(".term")].map((t) => t.textContent)).toEqual(linkable(line.textContent!, glossaryWords()));
        if (memories === 1) type($("textarea") as HTMLTextAreaElement, "A long walk on the first warm day");
        await clickText(CONTINUE);
        continue;
      }
      asked.push($("h1").textContent!);
      fillAll(() => `Answer ${asked.length}`);
      await clickText(CONTINUE);
    }
    expect(memories).toBeGreaterThanOrEqual(3);
    expect(asked.slice(-DRAW.count.quarterly)).toEqual(db.draws.filter((d: any) => d.meetingId === meeting.id).map((d: any) => d.prompt));
    expect(step()).toBe("felt-overall");
    expect(document.body.textContent).not.toMatch(/lock/i);
    await setSlider(70);
    await clickText(CONTINUE);
    expect(step()).toBe("felt-categories:0");
    expect($(".paged h2").textContent).toBe("Career");

    // Leave, and come back to the very same page.
    await clickText(meetings("common.leave"));
    expect($(".countdown").textContent).toBe(meetings("common.status-resume"));
    await clickText(everyday("dashboard.meeting-carry-on"));
    expect($(".paged h2").textContent).toBe("Career");
    for (let i = 0; i < 3; i++) {
      await setSlider(60);
      await clickText(CONTINUE);
    }
    expect(step()).toBe("felt-goals:0");
    expect($$(".felt-name").map((n) => n.textContent)).toEqual(["Deep work"]);
    await setSlider(50);
    await clickText(CONTINUE);
    expect($$(".felt-name").map((n) => n.textContent)).toEqual(["Words"]);
    await setSlider(50);
    await clickText(CONTINUE);
    // Nothing is set yet: they are drafts until the calm screen before the reveal.
    expect(db.felt.filter((f: any) => f.meetingId === meeting.id)).toHaveLength(0);
    expect(step()).toBe("commit");
    expect($("h1").textContent).toBe(script("meetings/quarterly-script.txt", "commit").heading);
    await clickText(meetings("commit.show"));
    expect(db.felt.filter((f: any) => f.meetingId === meeting.id).map((f: any) => f.scope)).toEqual(["overall", "category", "category", "category", "goal", "goal"]);

    // The reveal: overall first, then the areas, then the goals.
    expect(step()).toBe("reveal");
    expect($$(".reveal li")).toHaveLength(0);
    await clickText(meetings("reveal.show-rest"));
    const kinds = $$(".reveal li").map((l) => l.className.replace("reveal-row ", ""));
    expect(kinds.slice(0, 6)).toEqual(["reveal-overall", "reveal-area", "reveal-area", "reveal-area", "reveal-goal", "reveal-goal"]);
    expect($(".reveal-overall .reveal-felt").textContent).toBe(`${meetings("reveal.felt")}70`);
    // Housekeeping had no goals: watched, shown plainly, not a missing or bad score.
    const home = $$(".reveal-area").find((r) => r.querySelector(".reveal-name")?.textContent === "Housekeeping")!;
    expect(home.querySelector(".reveal-words")!.textContent).toBe(meetings("reveal.watched"));
    expect($(".reveal").textContent).not.toMatch(/NaN/);
    // Going back, the felt scores show where they were set, and can't be moved.
    await clickText(BACK);
    expect(step()).toBe("commit");
    expect($(".step-commit").textContent).toContain(meetings("commit.set"));
    await clickText(meetings("commit.continue"));
    expect(step()).toBe("reveal");
    await clickText(CONTINUE);

    // The task still open is carried forward or dropped, with why.
    expect(step()).toBe("tasks");
    expect($(".task-review").textContent).toContain("File the taxes");
    await clickText(CONTINUE);
    expect(step()).toBe("tasks");
    await clickText(meetings("tasks.carry"));
    expect($(".task-decision .note").textContent).toBe(meetings("common.say-why"));
    type(labelled(meetings("tasks.why-label", { title: "File the taxes" })), "Waiting on a form");
    await clickText(meetings("tasks.carry"));
    expect(taxes().versions.at(-1)).toMatchObject({ quarter: "2027-Q2", status: "open", reason: "Waiting on a form", meetingId: meeting.id });
    await clickText(CONTINUE);

    // Does each target still fit? (ADR-0028) The growth since it was set, then keep it, or one up or down, with why.
    expect(step()).toBe("targets");
    const raise = meetings("targets.raise", { target: 7 });
    expect($(".step-targets").textContent).toContain(shared("rating.growth", { start: 4, lately: 6 }));
    expect($$(".step-targets .segment").map((b) => b.textContent)).toEqual([meetings("targets.keep", { target: 6 }), raise, meetings("targets.lower", { target: 5 })]);
    $$(".step-targets .segment").find((b) => b.textContent === raise)!.click();
    await tick();
    expect($(".step-targets").textContent).toContain(meetings("targets.raised", { from: 6, to: 7 }));
    await clickText(CONTINUE);
    expect($(".step > .note").textContent).toBe(meetings("targets.why-missing"));
    type(labelled(meetings("targets.why-label", { name: "Handling conflict" })), "Six came easily");
    await clickText(CONTINUE);
    expect(rated.versions.at(-1)).toMatchObject({ config: { style: "rating", cadence: "weekly", target: 7, start: 4 }, effectiveOn: "2027-03-29", meetingId: meeting.id, reason: "Six came easily" });
    // Back again: the choice is one step from where it began, and keeping it adds nothing more.
    await clickText(BACK);
    expect(step()).toBe("targets");
    expect($(".step-targets .segment[aria-pressed='true']").textContent).toBe(raise);
    const versions = rated.versions.length;
    await clickText(CONTINUE);
    expect(rated.versions).toHaveLength(versions);

    // A change at the meeting needs a reason, and takes effect next quarter.
    expect(step()).toBe("changes");
    await clickText(meetings("plan.change", { name: "Career" }));
    type(labelled(meetings("plan.area-name")), "Craft");
    await submit($(".goal-form") as HTMLFormElement);
    expect($(".goal-form .note").textContent).toBe(meetings("common.say-why"));
    type(labelled(meetings("common.why"), ".goal-form"), "It is more than the job");
    await submit($(".goal-form") as HTMLFormElement);
    expect(db.categories[0].versions.at(-1)).toMatchObject({ name: "Craft", effectiveOn: "2027-03-29", meetingId: meeting.id, reason: "It is more than the job" });
    await clickText(CONTINUE);

    expect(step()).toBe("focus");
    await clickText(CONTINUE);
    expect($(".step > .note").textContent).toBe(meetings("focus.unpicked"));
    $$(".segment").find((b) => b.textContent === "Body")!.click();
    await clickText(CONTINUE);
    expect($(".step > .note").textContent).toBe(meetings("focus.say-why"));
    type(labelled(meetings("focus.why-label")), "The gym fell away");
    await clickText(CONTINUE);
    expect(db.focus.at(-1)).toMatchObject({ quarter: "2027-Q2", reason: "The gym fell away", meetingId: meeting.id });

    expect(step()).toBe("close");
    // If keeping the report fails, the meeting stays open and the button works again.
    expectPlainArrow();
    db.failNextFinish = "The disk is full.";
    await clickText(CONTINUE);
    expect(meeting.finishedAt).toBeNull();
    expect(db.reports.some((r: any) => r.meetingId === meeting.id)).toBe(false);
    expect($(".step > .note").textContent).toContain("The disk is full.");
    // The folder can't take the file: Waystone's copy is kept, and it says so quietly.
    db.folderProblem = "The file couldn't be written (no space left).";
    await clickText(CONTINUE);
    db.folderProblem = null;
    expect(meeting.finishedAt).not.toBeNull();
    expect($("h1").textContent).toBe(meetings("close.laid"));
    expect($(".step-laid .duration").textContent).toMatch(shape(meetings("close.took")));
    expect($(".report-status").textContent).toBe(shared("stone.report-problem", { problem: "The file couldn't be written (no space left)." }));
    const report = db.reports.find((r: any) => r.meetingId === meeting.id);
    expect(report.fileName).toBe(`${meetings("report.file-quarterly", { date: "2027-03-24", label: "Q1 2027" })}.md`);
    expect(report.markdown).toContain(`# ${meetings("report.title-quarterly", { label: "Q1 2027" })}`);
    expect(report.markdown).toContain(`| **${meetings("report.overall")}** | **70** |`);
    // A watched area: no tracked score and no gap, never an error (ADR-0020).
    expect(report.markdown).toContain("| **Housekeeping** | **60** | **–** |  |  |");
    expect(report.markdown).not.toMatch(/NaN/);
    expect(report.markdown).toContain("Answer 1");
    // The meeting's memory, under the year the meeting looked back on (ADR-0024).
    expect(report.markdown).toContain(`**${meetings("report.memories-year", { year: 2027 })}**\n\n> A long walk on the first warm day`);
    // Changes made in the meeting, each its own quote block with its details and reason.
    const inMeeting = report.markdown.slice(report.markdown.indexOf(`### ${meetings("report.in-meeting")}`));
    expect(inMeeting).toContain(`> **${meetings("report.change-area-changed", { on: "Mar. 29th" })}** Craft\n>\n> - **${meetings("report.detail-name")}** Career → Craft\n> - *"It is more than the job"*`);
    expect(inMeeting).toContain(`> **${meetings("report.change-task-carried", { on: "Mar. 24th" })}** File the taxes (Craft)\n>\n> - **${meetings("report.detail-to")}** Q2 2027\n> - *"Waiting on a form"*`);
    // The full record, last: the setup, the scores and the daily log.
    const record = report.markdown.slice(report.markdown.indexOf(`## ${meetings("report.full-record")}`));
    expect(record).toMatch(/\nMeeting: quarterly Q1 2027 · 2027-01-04 to 2027-03-24 · started 2027-03-24 /);
    expect(record).toContain("\nDaily log, 4 Jan to 24 Mar.");
    expect(record).toMatch(/\nDeep work +·2·+\n/);
    expect(report.markdown.trimEnd().endsWith("```")).toBe(true);
    expect(report.markdown).toContain(meetings("report.focus", { focus: "**Body**" }));
    expect(report.markdown).not.toContain(meetings("report.elevated"));
    expect(report.markdown.slice(0, report.markdown.indexOf(meetings("report.full-record")))).not.toMatch(/1990|04-12|12 April/);
    await clickText(shared("stone.back-to-dashboard"));
    expect($(".countdown").textContent).toBe(countdown(91, "2027-06-23"));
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
      expect($(".countdown").textContent).toBe(meetings("common.status-missed", { label: quarter }));
      expect($$("button").some((b) => b.textContent === everyday("dashboard.meeting-hold"))).toBe(true);
      await clickText(everyday("dashboard.skip-it"));
      await submit($(".skip-form") as HTMLFormElement);
      expect($(".skip .note").textContent).toBe(everyday("dashboard.skip-needs-reason"));
      type(labelled(everyday("dashboard.skip-why-label")), "Travelling for work");
      await submit($(".skip-form") as HTMLFormElement);
    }
    expect(db.skips.map((x: any) => [x.periodStart, x.reason])).toEqual([
      ["2027-03-29", "Travelling for work"], ["2027-06-28", "Travelling for work"], ["2027-10-04", "Travelling for work"],
    ]);
    expect($(".countdown").textContent).toBe(meetings("common.status-due", { label: "2027" }));
    await clickText(everyday("dashboard.meeting-start"));
    const meeting = db.meetings.at(-1);
    expect(meeting).toMatchObject({ kind: "yearly", periodStart: "2027-01-01" });
    await clickText(meetings("common.begin"));
    while (step()?.startsWith("question:") || step()?.startsWith("memory:")) {
      if (step()!.startsWith("memory:")) await clickText(CONTINUE);
      else {
        fillAll(() => "Words");
        await clickText(CONTINUE);
      }
    }
    expect(step()).toBe("felt-overall");
    await setSlider(65);
    await clickText(CONTINUE);
    while (step()?.startsWith("felt-")) {
      for (const slider of $$("[role='slider']")) await setSlider(65, slider);
      await clickText(CONTINUE);
    }
    expect(step()).toBe("commit");
    await clickText(meetings("commit.show"));
    expect(step()).toBe("reveal");
    await clickText(meetings("reveal.show-rest"));
    await clickText(CONTINUE);
    expect(step()).toBe("send-off");
    expect($("h1").textContent).toBe(script("meetings/yearly-script.txt", "send-off").heading);
    expect($(".duration").textContent).toMatch(shape(meetings("send-off.so-far")));
    expectTextOnward(meetings("send-off.carry-on"));
    await clickText(meetings("send-off.carry-on"));
    expectTextOnward(meetings("common.begin"));
    await clickText(meetings("common.begin"));
    expect(step()).toBe("tasks");
    type(labelled(meetings("tasks.why-label", { title: "File the taxes" })), "Done another way");
    await clickText(meetings("tasks.drop"));
    expect(taxes().versions.at(-1)).toMatchObject({ status: "dropped", reason: "Done another way" });
    await clickText(CONTINUE);
    expect(step()).toBe("changes");
    await clickText(CONTINUE);
    expect(step()).toBe("vision");
    const vision30 = () => labelled<HTMLTextAreaElement>(shared("trajectory.vision"));
    // One field: the area's line from before shows under the whole-life words, under the area's name now.
    expect(vision30().value).toBe(`A quiet house by the sea, near friends\n${shared("trajectory.area-line", { area: "Craft", text: "Work I'm proud of, on my own terms" })}`);
    expect($$(".step-vision textarea").filter((t) => t !== vision30())).toHaveLength(0);
    type(vision30(), "A quiet house by the sea, with a boat");
    await clickText(CONTINUE);
    expect($(".step > .note").textContent).toBe(shared("trajectory.say-why"));
    type(labelled(shared("trajectory.why-label")), "Sailing stuck");
    await clickText(CONTINUE);
    expect(step()).toBe("ten-year");
    const vision = db.trajectory.find((t: any) => t.kind === "vision" && t.categoryId === null);
    expect(vision.versions.at(-1)).toMatchObject({ text: "A quiet house by the sea, with a boat", reason: "Sailing stuck", effectiveOn: "2028-01-01", meetingId: meeting.id });
    // Its words now hold everything: the area's own line is set aside, with the same reason.
    expect(db.trajectory.find((t: any) => t.kind === "vision" && t.categoryId !== null).versions.at(-1)).toMatchObject({ retired: true, reason: "Sailing stuck", meetingId: meeting.id });
    await clickText(CONTINUE);
    await clickText(CONTINUE);
    // The stones in time, now to five years first (ADR-0028).
    expect(step()).toBe("stones-near");
    expect(labelled(shared("stones.label", { number: 1 })).value).toBe("Learn to sail");
    await clickText(CONTINUE);
    expect(step()).toBe("stones-far");
    expect(labelled(shared("stones.label", { number: 1 })).value).toBe("Move to the coast");
    await clickText(CONTINUE);
    expect(step()).toBe("focus");
    $$(".segment").find((b) => b.textContent === meetings("focus.none"))!.click();
    await clickText(CONTINUE);
    expect(db.focus.at(-1)).toMatchObject({ quarter: "2028-Q1", categoryId: null });
    expect(step()).toBe("close");
    expectPlainArrow();
    await clickText(CONTINUE);
    expect($("h1").textContent).toBe(meetings("close.laid-yearly"));
    const report = db.reports.find((r: any) => r.meetingId === meeting.id);
    expect(report.fileName).toBe(`${meetings("report.file-yearly", { date: "2027-12-30", label: "2027" })}.md`);
    expect(report.markdown).toContain(`# ${meetings("report.title-yearly", { label: "2027" })}`);
    expect(report.markdown).toContain(`*${meetings("report.kind-yearly")} · ${longDate("2027-12-30")} · ${meetings("report.age", { age: 37 })}`);
    expect(report.markdown).toContain(`> **${meetings("report.change-task-dropped", { on: "Dec. 30th" })}** File the taxes (Craft)\n>\n> - *"Done another way"*`);
    expect(report.markdown).toContain(`> **${meetings("report.change-vision-changed", { on: "Jan. 1st" })}** *"A quiet house by the sea, with a boat"*\n>\n> - *"Sailing stuck"*`);
    expect(report.markdown).toContain(`**${meetings("report.vision")}**  \n*"A quiet house by the sea, with a boat"*`);
    expect(report.markdown).toContain("### 2028");
    // A yearly report's daily log: one block a quarter.
    for (const quarter of ["Q1 2027", "Q2 2027", "Q3 2027", "Q4 2027"]) expect(report.markdown).toContain(`\n${quarter}\n`);
    expect(report.markdown.slice(0, report.markdown.indexOf(meetings("report.full-record")))).not.toMatch(/1990|04-12|12 April/);
  });
});
