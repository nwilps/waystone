// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { copyFrom } from "../../../app/src/logic/copy.ts";

/*
 * DEV-TOOLS (ADR-0022), temporary: the Dev button and menu in a simulated
 * page. They show only in dev mode; the shell's own refusal is tested by
 * `cargo test` (src-tauri/src/dev.rs). Invented example data only.
 */

const calls: [string, any][] = [];
const state: Record<string, any> = {};
function reset(enabled: boolean) {
  calls.length = 0;
  Object.assign(state, {
    enabled,
    scratch: false,
    target: null,
    profile: { name: null, birthday: null, faith: null, tradition: null },
    onboarding: { meeting: null, steps: [] },
    meetings: [],
    spots: undefined,
    draws: undefined,
  });
}
const handlers: Record<string, (a: any) => any> = {
  dev_status: () => ({ enabled: state.enabled, scratch: state.enabled && state.scratch, resetTarget: state.enabled ? state.target : null }),
  dev_reset_current_meeting: () => ({ said: "The first meeting is gone.", backup: "before-restore-2026-12-30T10-00-00.sqlite3", rowsRemoved: 9 }),
  dev_wipe_everything: () => ({ said: "Everything is gone.", backup: "before-restore-2026-12-30T10-00-00.sqlite3", rowsRemoved: 9 }),
  dev_begin_scratch: () => void (state.scratch = true),
  dev_end_scratch: () => void (state.scratch = false),
  dev_save_flow_map: () => "/home/example/Waystone flow map.md",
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
};
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string, args: any) => {
    calls.push([cmd, args]);
    const handler = handlers[cmd];
    if (!handler) throw new Error(`no handler ${cmd}`);
    return structuredClone(handler(args ?? {}));
  },
}));

const tick = () => new Promise((r) => setTimeout(r, 20));
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const buttons = (within: ParentNode = document) => [...within.querySelectorAll("button")];
const clickText = async (text: string, within: ParentNode = document) => {
  const b = buttons(within).find((b) => b.textContent?.trim() === text || b.getAttribute("aria-label") === text);
  if (!b) throw new Error(`no button "${text}" in: ${(within as Element).textContent?.slice(0, 300)}`);
  b.click();
  await tick();
};
const called = (cmd: string) => calls.filter(([c]) => c === cmd);
/** The dashboard's Settings button, in Noah's words (content/interface/everyday.txt). */
const SETTINGS = copyFrom("interface/everyday.txt")("dashboard.settings");

async function showDashboard(): Promise<void> {
  const { renderDashboard } = await import("../../../app/src/screens/dashboard.ts");
  const { createClient } = await import("../../../app/src/data/client.ts");
  document.body.innerHTML = '<div id="app"></div>';
  await renderDashboard($("#app"), createClient());
  await tick();
}

describe("the dev tools", () => {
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

  it("show nothing outside dev mode", async () => {
    reset(false);
    await showDashboard();
    expect(buttons().some((b) => b.textContent === "Dev")).toBe(false);
    await clickText(SETTINGS);
    expect(buttons($("dialog[open]")).some((b) => b.textContent === "Dev")).toBe(false);
    expect(called("dev_reset_current_meeting")).toHaveLength(0);
  });

  it("offer a reset and a wipe, each after one plain confirmation", async () => {
    reset(true);
    state.target = { meeting: { id: "m", kind: "yearly", periodStart: "2026-01-01", periodEnd: "2026-12-31", startedAt: "2026-12-30T09:00:00.000Z", finishedAt: null }, onboarding: true };
    await showDashboard();
    await clickText("Dev", $(".dashboard"));
    const menu = $("dialog[open]");
    expect(menu.textContent).toContain("Reset the current meeting");
    expect(menu.textContent).toContain("Waystone goes back to a fresh install.");
    await clickText("Reset", menu);
    expect(menu.textContent).toContain("This can't be undone, though a backup is saved first.");
    expect(menu.textContent).toContain("Report files already in your reports folder are left alone.");
    await clickText("Cancel", menu);
    expect(called("dev_reset_current_meeting")).toHaveLength(0);
    await clickText("Reset", menu);
    await clickText("Reset the meeting", menu);
    expect(called("dev_reset_current_meeting")).toHaveLength(1);
    expect($("dialog[open] .dev-outcome").textContent).toContain("A copy was saved first");
    await clickText("Wipe", $("dialog[open]"));
    expect($("dialog[open]").textContent).toContain("This can't be undone, though a backup is saved first.");
    await clickText("Wipe everything", $("dialog[open]"));
    expect(called("dev_wipe_everything")).toHaveLength(1);
    // And in Settings.
    for (const d of $$("dialog[open]")) (d as HTMLDialogElement).close();
    await clickText(SETTINGS);
    expect(buttons($("dialog[open]")).some((b) => b.textContent === "Dev")).toBe(true);
  });

  it("open the flow map, copy it, and jump into a step in a scratch run", async () => {
    reset(true);
    let copied = "";
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void (copied = t) }, configurable: true });
    await showDashboard();
    await clickText("Dev", $(".dashboard"));
    await clickText("Open", $("dialog[open]"));
    expect($(".dev-flow")).not.toBeNull();
    expect($$(".dev-flow-section h2").map((e) => e.firstChild!.textContent)).toEqual(["The onboarding", "The quarterly meeting", "The yearly meeting"]);
    // Nobody has answered the faith question yet: every question, and the count says whose it is.
    expect($$(".dev-flow-section h2")[0]!.textContent).toMatch(/\d+ steps, for: Every question, with its tags$/);
    await clickText("Copy as Markdown");
    expect(copied).toContain("## The onboarding");
    await clickText("Save as Markdown");
    expect(called("dev_save_flow_map")).toHaveLength(1);
    // The preview changes the questions shown.
    const select = $("select[aria-label='Questions for']") as HTMLSelectElement;
    expect(select.value).toBe(String(select.options.length - 1));
    expect($(".dev-flow").textContent).toContain("@faith:christian");
    const before = $$(".dev-flow-step").length;
    // A meeting before the first one is refused, plainly, with nothing started.
    select.value = "0";
    select.dispatchEvent(new Event("change"));
    expect($$(".dev-flow-step").length).toBeLessThan(before);
    const quarterly = $$(".dev-flow-section")[1]!.querySelector(".dev-flow-step")!;
    await clickText("Jump here", quarterly);
    expect(quarterly.textContent).toContain("there isn't a finished one yet");
    expect(called("dev_begin_scratch")).toHaveLength(0);
    // The onboarding's Levels step opens for real, in a scratch copy.
    const levels = $$(".dev-flow-step").find((s) => /^\d+\. Levels /.test(s.querySelector("h3")!.textContent!))!;
    await clickText("Jump here", levels);
    expect(called("dev_begin_scratch")[0]![1]).toEqual({ copy: true });
    expect(called("reach_step").at(-1)![1]).toMatchObject({ meetingId: "m", step: "levels" });
    await tick();
    expect($(".step-levels")).not.toBeNull();
    expect($(".dev-scratch").textContent).toContain("Nothing done here is kept.");
    await clickText("Leave the scratch run");
    expect(called("dev_end_scratch")).toHaveLength(1);
    expect($(".dev-scratch")).toBeNull();
    await tick();
    expect($(".dashboard")).not.toBeNull();
    // With the faith question answered, the map opens on that person's questions.
    state.profile = { ...state.profile, faith: "faith", tradition: "christian" };
    await clickText("Dev", $(".dashboard"));
    await clickText("Open", $("dialog[open]"));
    const chosen = $("select[aria-label='Questions for']") as HTMLSelectElement;
    expect(chosen.options[chosen.selectedIndex]!.textContent).toBe(`${copyFrom("interface/shared.txt")("faith.faith")}: Christian`);
  });
});
