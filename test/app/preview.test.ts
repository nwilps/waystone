// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { copyFrom } from "../../app/src/logic/copy.ts";
import { longDate as longDay } from "../../app/src/logic/dates-format.ts";

/*
 * DEV-TOOLS (ADR-0022, ADR-0031): Preview a date, dev mode only. Waystone acts
 * as if today were another day, in memory only, and keeps nothing done
 * meanwhile. The shell is a small stand-in that records every command it is
 * sent, and says dev mode is on unless a test turns it off. Invented example
 * data only.
 */
const everyday = copyFrom("interface/everyday.txt");

const calls: string[] = [];
const shell = { dev: true };
const goal = {
  id: "goal-1",
  createdAt: "2026-12-12T10:00:00.000Z",
  versions: [{ id: "gv-1", categoryId: "area-1", name: "Example walks", priority: "High", style: "frequency", config: { style: "frequency", per: "week", times: 3 }, effectiveOn: "2027-01-01", recordedAt: "2026-12-12T10:00:00.000Z", retired: false }],
};
const area = {
  id: "area-1",
  createdAt: "2026-12-12T10:00:00.000Z",
  versions: [{ id: "cv-1", name: "Example area", level: "Important", tasksPriority: "Medium", effectiveOn: "2026-12-12", recordedAt: "2026-12-12T10:00:00.000Z", retired: false }],
};
const meeting = { id: "m", kind: "yearly", periodStart: "2027-01-01", periodEnd: "2027-12-31", startedAt: "2026-12-12T09:00:00.000Z", finishedAt: "2026-12-12T11:00:00.000Z" };
const handlers: Record<string, () => unknown> = {
  get_profile: () => ({ name: "Example", birthday: "1990-06-15", faith: "none", tradition: null }),
  get_onboarding: () => ({ meeting, steps: [] }),
  get_settings: () => ({ reportFolder: null, earlyMeetings: false, signalsOffered: true, appearance: "system" }),
  get_backup_problem: () => null,
  get_focus: () => null,
  get_draft: () => null,
  list_meetings: () => [meeting],
  list_categories: () => [area],
  list_goals: () => [goal],
  dev_status: () => ({ enabled: shell.dev, scratch: false, resetTarget: null }),
  log_check_in: () => ({ id: "c", goalId: "goal-1", day: "2026-12-13", value: { count: 1 }, loggedAt: "2026-12-13T10:00:00.000Z" }),
};
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string) => {
    calls.push(cmd);
    const handler = handlers[cmd];
    if (handler) return structuredClone(handler());
    if (cmd.startsWith("list_")) return [];
    throw new Error(`no handler ${cmd}`);
  },
}));

const tick = () => new Promise((r) => setTimeout(r, 30));
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const clickText = async (text: string) => {
  const b = $$("button").find((b) => b.textContent?.trim() === text || b.getAttribute("aria-label") === text);
  if (!b) throw new Error(`no button "${text}"`);
  b.click();
  await tick();
};
/**
 * What was stored in localStorage or sessionStorage that mentions the preview.
 * (The dashboard keeps light or dark there each time it is drawn: not this.)
 */
const storageWrites = () => {
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  return () => setItem.mock.calls.map((c) => c.join(" ")).filter((c) => /preview|2027/i.test(c)).length;
};
const storedPreview = () => [localStorage, sessionStorage].some((s) => Object.keys(s).some((k) => /preview|2027/i.test(`${k} ${s.getItem(k)}`)));

afterEach(async () => {
  vi.unstubAllEnvs();
  (await import("../../app/src/logic/today.ts")).setPreviewDate(null);
  vi.restoreAllMocks();
  shell.dev = true;
});

describe("the previewed day", () => {
  it("is never there when Waystone starts", async () => {
    vi.resetModules();
    const today = await import("../../app/src/logic/today.ts");
    expect(today.previewDate()).toBeNull();
    expect(today.isPreviewing()).toBe(false);
  });

  it("is today for every screen while set, is kept nowhere, and goes with Back to today", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 13, 10) });
    const writes = storageWrites();
    const today = await import("../../app/src/logic/today.ts");
    expect(today.currentDay()).toBe("2026-12-13");
    today.setPreviewDate("2027-01-04");
    expect(today.currentDay()).toBe("2027-01-04");
    expect(today.previewDate()).toBe("2027-01-04");
    // Anything that isn't a whole date changes nothing.
    for (const bad of ["", "2027-02-31", "2027-1-4", "tomorrow"]) today.setPreviewDate(bad);
    expect(today.currentDay()).toBe("2027-01-04");
    expect(writes()).toBe(0);
    expect(storedPreview()).toBe(false);
    today.setPreviewDate(null);
    expect(today.currentDay()).toBe("2026-12-13");
    vi.useRealTimers();
  });
});

describe("the data client while a date is previewed", () => {
  it("sends only reads, refuses every other command, and writes again after Back to today", async () => {
    const { createClient, PreviewRefusal, onlyReads } = await import("../../app/src/data/client.ts");
    const { setPreviewDate } = await import("../../app/src/logic/today.ts");
    const sent: string[] = [];
    const client = createClient(async <R,>(command: string) => {
      sent.push(command);
      return undefined as R;
    });
    const every = [...readFileSync("app/src/data/client.ts", "utf8").matchAll(/invoke<[^>]*>\("(\w+)"/g)].map((m) => m[1]!);
    const writes = every.filter((c) => !onlyReads(c));
    // The writes named in ADR-0031 are among them.
    for (const c of ["set_profile", "begin_onboarding", "reach_step", "finish_meeting_with_report", "save_answer", "add_memory", "edit_memory", "remove_memory", "enter_felt_score", "commit_felt_scores", "log_check_in", "rate_signal", "choose_focus", "skip_meeting", "restore_backup", "back_up", "choose_report_folder", "save_report", "write_report_again", "dev_wipe_everything", "dev_write_content"]) {
      expect(writes).toContain(c);
    }

    setPreviewDate("2027-01-04");
    const refused: string[] = [];
    for (const call of Object.values(client) as ((...args: unknown[]) => Promise<unknown>)[]) {
      await call().catch((error: unknown) => {
        expect(error).toBeInstanceOf(PreviewRefusal);
        expect((error as Error).message).toBe(everyday("dev.preview-not-kept"));
        refused.push("refused");
      });
    }
    expect(sent.every(onlyReads)).toBe(true);
    // Every read reached the shell (`listCategories` and `listAllCategories` share one).
    expect([...new Set(sent)].sort()).toEqual(every.filter(onlyReads).sort());
    expect(refused).toHaveLength(writes.length);

    setPreviewDate(null);
    await client.logCheckIn("goal-1", "2026-12-13", { count: 1 });
    expect(sent.at(-1)).toBe("log_check_in");
  });
});

describe("the dashboard on a previewed day", () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
  });

  it("shows the goals from the day they start, from Settings, and goes back to today", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 13, 10) });
    const writes = storageWrites();
    const { renderDashboard } = await import("../../app/src/screens/dashboard.ts");
    const { createClient } = await import("../../app/src/data/client.ts");
    const { previewDate } = await import("../../app/src/logic/today.ts");
    document.body.innerHTML = '<div id="app"></div>';
    await renderDashboard($("#app"), createClient());
    await tick();
    const entries = () => $$(".today-panel .entry .entry-name span:first-child").filter((e) => !e.closest(".plan-ahead")).map((e) => e.textContent);
    const ahead = () => $$(".today-panel .plan-ahead .entry-name span:first-child").map((e) => e.textContent);
    // Today, the goals haven't started: they are shown greyed, with nothing to log yet.
    expect(ahead()).toEqual(["Example walks"]);
    expect(entries()).toEqual([]);
    expect($(".preview-note")).toBeNull();

    // Preview a date, from Settings' Dev section.
    await clickText(everyday("dashboard.settings"));
    await tick();
    const section = $$("dialog .settings-section .preview-section").find((s) => s.querySelector("h4")?.textContent === everyday("dev.preview"))!;
    expect(section).toBeDefined();
    const day = section.querySelector<HTMLInputElement>("input[type='date']")!;
    expect(day.getAttribute("aria-label")).toBe(everyday("dev.preview-label"));
    expect(day.value).toBe("2026-12-13");
    day.value = "2027-01-04";
    await clickText(everyday("dev.preview-show"));
    await tick();

    expect(previewDate()).toBe("2027-01-04");
    expect($("dialog[open]")).toBeNull();
    expect($(".preview-note").textContent).toContain(everyday("dev.preview-note", { date: longDay("2027-01-04") }));
    expect($(".today-panel h2").textContent).toBe(longDay("2027-01-04"));
    expect(entries()).toEqual(["Example walks"]);
    expect(ahead()).toEqual([]);
    // Only looking: the check-in can't be changed, and nothing starts a meeting or adds anything.
    expect($(".today-panel .check-in").inert).toBe(true);
    expect($$(".meeting-call button")).toEqual([]);
    expect($$(".panel-plus")).toEqual([]);
    // Nothing was written anywhere: no command but reads, no storage.
    expect(calls.filter((c) => !c.startsWith("get_") && !c.startsWith("list_") && !c.startsWith("dev_read") && c !== "dev_status")).toEqual([]);
    expect(writes()).toBe(0);
    expect(storedPreview()).toBe(false);

    // Back to today, from beside the note.
    await clickText(everyday("dev.preview-back"));
    await tick();
    expect(previewDate()).toBeNull();
    expect($(".preview-note")).toBeNull();
    expect($(".today-panel h2").textContent).toBe(longDay("2026-12-13"));
    expect($(".today-panel .check-in").inert).toBe(false);
    expect($$(".panel-plus").map((b) => [...b.closest(".panel")!.classList].find((c) => c !== "panel-scroll" && c.endsWith("-panel")))).toEqual(["memory-panel", "signals-panel", "tasks-panel"]);
    expect(ahead()).toEqual(["Example walks"]);
    vi.useRealTimers();
  });

  it("can go back to today from Settings too", async () => {
    const { renderDashboard } = await import("../../app/src/screens/dashboard.ts");
    const { createClient } = await import("../../app/src/data/client.ts");
    const { previewDate, setPreviewDate } = await import("../../app/src/logic/today.ts");
    setPreviewDate("2027-03-01");
    document.body.innerHTML = '<div id="app"></div>';
    await renderDashboard($("#app"), createClient());
    await tick();
    await clickText(everyday("dashboard.settings"));
    await tick();
    const back = $$("dialog .preview-section button").find((b) => b.textContent?.trim() === everyday("dev.preview-back"))!;
    back.click();
    await tick();
    expect(previewDate()).toBeNull();
    expect($(".preview-note")).toBeNull();
  });
});

describe("outside dev mode", () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
  });

  /** The dashboard and Settings drawn, and whether any part of the preview is on screen. */
  const drawn = async () => {
    const { renderDashboard } = await import("../../app/src/screens/dashboard.ts");
    const { createClient } = await import("../../app/src/data/client.ts");
    document.body.innerHTML = '<div id="app"></div>';
    await renderDashboard($("#app"), createClient());
    await tick();
    const note = $(".preview-note");
    await clickText(everyday("dashboard.settings"));
    await tick();
    const control = $("dialog .preview-section") ?? $$("dialog input").find((i) => i.getAttribute("aria-label") === everyday("dev.preview-label")) ?? null;
    return { note, control };
  };

  it("the shell saying dev mode is off: no control in Settings, and no note", async () => {
    shell.dev = false;
    const { note, control } = await drawn();
    expect(control).toBeNull();
    expect(note).toBeNull();
    expect($$("dialog h4").some((h) => h.textContent === everyday("dev.preview"))).toBe(false);
  });

  it("a build for real use: no day can be previewed, today is the real day, every command is sent, and nothing shows", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 13, 10) });
    const today = await import("../../app/src/logic/today.ts");
    // A day set while the dev tools were on is ignored once they are off…
    today.setPreviewDate("2027-01-04");
    vi.stubEnv("DEV", false);
    expect(today.currentDay()).toBe("2026-12-13");
    expect(today.isPreviewing()).toBe(false);
    expect(today.previewDate()).toBeNull();
    // …and none can be set.
    today.setPreviewDate(null);
    vi.stubEnv("DEV", false);
    today.setPreviewDate("2027-03-01");
    expect(today.currentDay()).toBe("2026-12-13");
    expect(today.isPreviewing()).toBe(false);

    const { createClient } = await import("../../app/src/data/client.ts");
    const sent: string[] = [];
    const client = createClient(async <R,>(command: string) => {
      sent.push(command);
      return undefined as R;
    });
    await client.logCheckIn("goal-1", "2026-12-13", { count: 1 });
    expect(sent).toEqual(["log_check_in"]);

    const { note, control } = await drawn();
    expect(note).toBeNull();
    expect(control).toBeNull();
    expect($(".today-panel h2").textContent).toBe(longDay("2026-12-13"));
    vi.useRealTimers();
  });
});
