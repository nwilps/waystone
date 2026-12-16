// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { copyFrom } from "../../../app/src/logic/copy.ts";

/*
 * DEV-TOOLS (ADR-0029), temporary: Edit words in a simulated page. The
 * content files are the repo's own, read through a pretend shell that keeps
 * writes in memory; the real shell refuses outside dev mode (`cargo test`,
 * src-tauri/src/dev_wording.rs), and a build for real use leaves the tool
 * out (release.test.ts). No words from content/ are pinned: expected text is
 * read from the files.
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
  list_reports: () => [],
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

const MARKS = /[⁢⁣⁤]/;
const everydayFile = "interface/everyday.txt";

async function dashboard(): Promise<void> {
  const { renderDashboard } = await import("../../../app/src/screens/dashboard.ts");
  const { createClient } = await import("../../../app/src/data/client.ts");
  document.body.innerHTML = '<div id="app"></div>';
  await renderDashboard($("#app"), createClient());
  await tick();
}

async function turnOn(): Promise<void> {
  await dashboard();
  await clickText("Dev", $(".dashboard"));
  const row = [...$("dialog[open]").querySelectorAll("li")].find((li) => li.textContent!.startsWith("Edit words"))!;
  await clickText("Turn on", row);
  await tick(50);
}

/**
 * A button on the paper whose words are one whole line of the everyday file,
 * and that line: its text, or the label of an icon-only one (the pills).
 */
async function wordsButton(): Promise<{ button: HTMLButtonElement; key: string; line: number; words: string; shown: () => string | undefined }> {
  const { entriesOf } = await import("../../../app/src/dev/wording.ts");
  const lines = entriesOf(everydayFile, disk(everydayFile)).filter((e) => !e.words.includes("{"));
  for (const b of buttons($("#app"))) {
    const shown = () => (b.textContent?.trim() || b.getAttribute("aria-label")?.trim()) ?? undefined;
    const found = lines.find((e) => e.words === shown());
    if (found) return { button: b, key: found.section, line: found.line, words: found.words, shown };
  }
  throw new Error(`no button with a whole line's words in: ${$("#app").textContent?.slice(0, 300)}`);
}

const press = (element: Element, init: MouseEventInit = {}) => element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
const editor = () => $(".dev-ew-editor");
const editorField = () => editor().querySelector("textarea") as HTMLTextAreaElement;
const changedLines = (before: string, after: string) => after.split("\n").map((line, i) => [i + 1, line] as const).filter(([i, line]) => line !== before.split("\n")[i - 1]);

describe("Edit words", () => {
  beforeAll(async () => {
    await import("../../../app/src/dev/edit-words.ts");
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 10) });
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
    Element.prototype.scrollIntoView ??= () => {};
  });
  afterEach(async () => {
    const words = await import("../../../app/src/dev/edit-words.ts");
    words.turnOff();
    // Turning off draws the dashboard again, which listens again once the shell answers.
    await tick(50);
    words.stopListening();
  });

  it("is offered only in dev mode, and outside it the shell refuses to write", async () => {
    reset(false);
    await dashboard();
    expect(document.body.textContent).not.toContain("Edit words");
    expect(buttons().some((b) => b.textContent?.trim() === "Dev")).toBe(false);
    // Even reached by hand, nothing can be written while the shell's dev mode is off.
    const words = await import("../../../app/src/dev/edit-words.ts");
    const { createClient } = await import("../../../app/src/data/client.ts");
    words.turnOn(createClient(), () => void dashboard());
    await tick(50);
    const { button } = await wordsButton();
    press(button);
    type(editorField(), "Example words");
    await clickText("Save", editor());
    expect(editor().textContent).toContain("The dev tools are off");
    expect(called("dev_write_content")).toHaveLength(0);
  });

  it("turns on from the Dev menu, with the paper showing no marks, and off again", async () => {
    reset(true);
    await turnOn();
    const { contentText } = await import("../../../app/src/logic/content-files.ts");
    expect(contentText(everydayFile)).toMatch(MARKS);
    expect($("#dev-edit-words-bar")).not.toBeNull();
    expect(document.body.innerHTML).not.toMatch(MARKS);
    const { SHORTCUT } = await import("../../../app/src/dev/edit-words.ts");
    await clickText(`Turn off Edit words (${SHORTCUT})`);
    expect($("#dev-edit-words-bar")).toBeNull();
    expect(contentText(everydayFile)).not.toMatch(MARKS);
    expect(contentText(everydayFile)).toBe(disk(everydayFile));
  });

  it("outlines words on hover, and edits a button's words where they stand, saving only that line", async () => {
    reset(true);
    await turnOn();
    const { button, line, words, shown } = await wordsButton();
    const before = disk(everydayFile);
    (button.querySelector("span") ?? button).dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    const outlined = $(".dev-ew-hover");
    expect(outlined?.textContent?.trim() || outlined?.getAttribute("aria-label")).toBe(words);
    const callsBefore = calls.length;
    press(button);
    // The click opened the editor, not the button's own action.
    expect(editor()).not.toBeNull();
    expect(calls.slice(callsBefore).filter(([c]) => !c.startsWith("dev_"))).toEqual([]);
    expect(editorField().value).toBe(words);
    expect(editor().textContent).toContain(`content/${everydayFile}`);
    expect(editor().textContent).toContain(`line ${line}`);
    type(editorField(), "Example new words");
    expect(shown()).toBe("Example new words");
    await clickText("Save", editor());
    expect(called("dev_write_content")).toHaveLength(1);
    const after = state.files.get(everydayFile) as string;
    expect(changedLines(before, after)).toEqual([[line, "Example new words"]]);
    expect(editor()).toBeNull();
    expect($("#dev-edit-words-bar").textContent).toContain(`line ${line}`);
    // Drawn again, the paper reads the saved words.
    await dashboard();
    await tick(50);
    expect(buttons($("#app")).some((b) => (b.textContent?.trim() || b.getAttribute("aria-label")) === "Example new words")).toBe(true);
  });

  it("keeps placeholders, fills them as they were on the paper, and refuses a broken line", async () => {
    reset(true);
    await turnOn();
    const { copyFrom } = await import("../../../app/src/logic/copy.ts");
    const { entriesOf } = await import("../../../app/src/dev/wording.ts");
    const path = "interface/onboarding.txt";
    const entry = entriesOf(path, disk(path)).find((e) => e.section === "common.area-progress")!;
    const shown = document.createElement("p");
    shown.textContent = copyFrom(path)("common.area-progress", { number: 2, total: 5 });
    $("#app").append(shown);
    await tick();
    expect(shown.textContent).not.toMatch(MARKS);
    press(shown);
    expect(editorField().value).toBe(entry.words);
    type(editorField(), "{number} out of {total}, example");
    expect(shown.textContent).toBe("2 out of 5, example");
    type(editorField(), "# a comment");
    await clickText("Save", editor());
    expect(editor().querySelector(".note")!.textContent).toContain(`Line ${entry.line}`);
    expect(called("dev_write_content")).toHaveLength(0);
    type(editorField(), "{number} out of {total}, example");
    await clickText("Save", editor());
    expect((state.files.get(path) as string).split("\n")[entry.line - 1]).toBe("{number} out of {total}, example");
  });

  it("finds a question by its words, and edits it in its own file", async () => {
    reset(true);
    await turnOn();
    const { parsePrompts } = await import("../../../app/src/logic/content.ts");
    const path = "onboarding/day-one-prompts.txt";
    const question = parsePrompts(disk(path))[0]!;
    const label = document.createElement("label");
    label.textContent = question.text;
    $("#app").append(label);
    press(label);
    expect(editorField().value).toBe(question.text);
    expect(editor().textContent).toContain(`content/${path}`);
  });

  it("lets the app have Alt-clicks and typing, and Escape puts the words back", async () => {
    reset(true);
    await turnOn();
    const { button, words, shown } = await wordsButton();
    press(button, { altKey: true });
    expect(editor()).toBeNull();
    const field = document.createElement("textarea");
    field.value = "Typed by the user";
    $("#app").append(field);
    press(field);
    expect(editor()).toBeNull();
    press(button);
    type(editorField(), "Example new words");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(editor()).toBeNull();
    expect(shown()).toBe(words);
    expect(called("dev_write_content")).toHaveLength(0);
  });

  it("never lets a mark reach the shell", async () => {
    reset(true);
    handlers.save_draft = () => null;
    await turnOn();
    const { copyFrom } = await import("../../../app/src/logic/copy.ts");
    const { createClient } = await import("../../../app/src/data/client.ts");
    const marked = copyFrom(everydayFile)([...(await import("../../../app/src/logic/copy.ts")).copyWords(everydayFile).keys()][0]!);
    expect(marked).toMatch(MARKS);
    await createClient().saveDraft("example", marked);
    expect(calls.every(([, args]) => !MARKS.test(JSON.stringify(args ?? {})))).toBe(true);
  });

  it("turns on and off by its shortcut inside a meeting, with focus in a text box, staying on the step", async () => {
    reset(true);
    handlers.save_draft = () => null;
    await dashboard();
    const { SHORTCUT } = await import("../../../app/src/dev/edit-words.ts");
    const t = copyFrom("interface/everyday.txt");
    await clickText(t("dashboard.first-meeting-start"), $(".dashboard"));
    await tick(50);
    const step = () => $(".onboarding article.step");
    expect(step()).not.toBeNull();
    const heading = step().querySelector("h1")?.textContent;
    let field = step().querySelector<HTMLInputElement | HTMLTextAreaElement>("textarea, input[type=text]");
    if (!field) step().append((field = document.createElement("textarea")));
    field.focus();
    let typed = 0;
    field.addEventListener("keydown", () => typed++);
    const shortcut = (at: Element) => {
      const event = new KeyboardEvent("keydown", { key: "E", code: "KeyE", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true });
      at.dispatchEvent(event);
      return event;
    };

    const on = shortcut(field);
    await tick(50);
    expect(on.defaultPrevented).toBe(true);
    expect(typed).toBe(0);
    expect($("#dev-edit-words-bar")).not.toBeNull();
    expect(byText(`Turn off Edit words (${SHORTCUT})`, $("#dev-edit-words-bar"))).toBeTruthy();
    // Still in the meeting, on the same step, drawn again with its words traced.
    expect($(".dashboard")).toBeNull();
    expect(step().querySelector("h1")?.textContent).toBe(heading);
    expect(document.body.innerHTML).not.toMatch(MARKS);

    const box = step().querySelector<HTMLInputElement | HTMLTextAreaElement>("textarea, input[type=text]") ?? step().appendChild(document.createElement("textarea"));
    box.focus();
    shortcut(box);
    await tick(50);
    expect($("#dev-edit-words-bar")).toBeNull();
    expect($(".dashboard")).toBeNull();
    expect(step().querySelector("h1")?.textContent).toBe(heading);
    // Other keys with Ctrl and Shift are left to the app.
    const other = new KeyboardEvent("keydown", { key: "F", code: "KeyF", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true });
    box.dispatchEvent(other);
    expect(other.defaultPrevented).toBe(false);
    expect($("#dev-edit-words-bar")).toBeNull();
  });

  it("turns on by its shortcut from a dialog, and the Dev menu shows the shortcut and follows it", async () => {
    reset(true);
    await dashboard();
    const { SHORTCUT } = await import("../../../app/src/dev/edit-words.ts");
    await clickText("Dev", $(".dashboard"));
    const row = () => [...$("dialog[open]").querySelectorAll("li")].find((li) => li.textContent!.startsWith("Edit words"))!;
    expect(row().textContent).toContain(SHORTCUT);
    expect(row().querySelector("button")!.getAttribute("aria-label")).toContain(SHORTCUT);
    $("dialog[open]").dispatchEvent(new KeyboardEvent("keydown", { key: "E", code: "KeyE", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    await tick(50);
    expect($("#dev-edit-words-bar")).not.toBeNull();
    expect(byText("Turn off", row())).toBeTruthy();
  });

  it("has no shortcut outside dev mode", async () => {
    reset(false);
    await dashboard();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "E", code: "KeyE", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    await tick(50);
    expect($("#dev-edit-words-bar")).toBeNull();
  });

  it("flags the screen on show for Claude from its bar, opens with the note to edit, and clears it (ADR-0033)", async () => {
    reset(true);
    await turnOn();
    const { parseChangeList } = await import("../../../app/src/dev/changes.ts");
    const flag = () => byText("Flag this screen for Claude", $("#dev-edit-words-bar"));
    expect(flag().classList.contains("dev-ew-flag-on")).toBe(false);
    flag().click();
    await tick();
    type(editor().querySelector("textarea")!, "Example: fewer words here.");
    await clickText("Save the flag", editor());
    const saved = parseChangeList(state.files.get("editor-changes.md") as string).flags;
    expect(saved).toMatchObject([{ screen: "app/dashboard", action: "change", note: "Example: fewer words here." }]);
    expect(editor()).toBeNull();
    expect(flag().classList.contains("dev-ew-flag-on")).toBe(true);
    // Opened again, it holds the note; clearing it takes the flag away.
    flag().click();
    await tick();
    expect((editor().querySelector("textarea") as HTMLTextAreaElement).value).toBe("Example: fewer words here.");
    await clickText("Clear the flag", editor());
    expect(parseChangeList(state.files.get("editor-changes.md") as string).flags).toEqual([]);
    expect(flag().classList.contains("dev-ew-flag-on")).toBe(false);
  });

  it("changes a Waystone word's reminder from the reminder itself, saving its glossary line (ADR-0033)", async () => {
    reset(true);
    await turnOn();
    const { entriesOf } = await import("../../../app/src/dev/wording.ts");
    const { term } = await import("../../../app/src/ui/term.ts");
    const entry = entriesOf("glossary.txt", disk("glossary.txt"))[0]!;
    const word = term(entry.section, entry.section);
    $("#app").append(word);
    await tick();
    word.dispatchEvent(new Event("pointerenter"));
    const tip = $(".term-tip");
    expect(tip.hidden).toBe(false);
    expect(tip.textContent).toBe(entry.words);
    press(tip);
    expect(editorField().value).toBe(entry.words);
    type(editorField(), "An invented example reminder.");
    await clickText("Save", editor());
    expect(changedLines(readFileSync("content/glossary.txt", "utf8"), state.files.get("glossary.txt") as string)).toEqual([[entry.line, "An invented example reminder."]]);
  });

  it("makes selected words a new Waystone word, at the glossary's end, linked everywhere (ADR-0033)", async () => {
    reset(true);
    await turnOn();
    Range.prototype.getBoundingClientRect ??= () => new DOMRect(10, 10, 40, 16);
    const words = $("#app h3") ?? $("#app h2");
    const range = document.createRange();
    range.selectNodeContents(words);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    words.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    await tick();
    await clickText("Make these words a Waystone word");
    const box = editor();
    type(box.querySelector("input")!, "waypoint");
    type(box.querySelector("textarea")!, "An invented example reminder.");
    await clickText("Save the word", box);
    const original = readFileSync("content/glossary.txt", "utf8");
    expect(state.files.get("glossary.txt")).toBe(`${original.trimEnd()}\n\n[waypoint]\nAn invented example reminder.\n`);
    const { parseGlossary, taughtBefore } = await import("../../../app/src/logic/glossary.ts");
    const now = parseGlossary(state.files.get("glossary.txt") as string);
    expect(now.get("waypoint")).toBe("An invented example reminder.");
    // Linked on the first screen of all, where no built-in word is.
    expect(taughtBefore(["profile", "cairn"], "profile", now.keys())).toEqual(["waypoint"]);
  });
});
