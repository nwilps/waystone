/**
 * DEV-TOOLS (ADR-0029): Edit words. Turned on from the Dev menu, it lets the
 * app be used as usual while any words on the paper can be changed where
 * they stand: hovering words outlines them, clicking opens a small editor
 * with the line as written, `{placeholders}` and all, and Save writes that
 * one line back into its file in `content/`, checked by the same rules as
 * the content files' own rules. The paper shows the new words as they are typed.
 * Hold Alt to click through to the app. Ctrl+Shift+E turns it on and off
 * from anywhere, inside a meeting or a dialog too. Temporary.
 *
 * Three more things on it (ADR-0033). The flag in its bar notes, for Claude,
 * what should change on the screen on show, in `content/editor-changes.md`;
 * it is filled in while that screen has a flag. A Waystone word's reminder
 * can be clicked and changed like any other words. And words selected on
 * the paper (drag across them) can be made a new Waystone word: a small book
 * by the selection opens a box for the word and its reminder, added to the
 * end of `content/glossary.txt`, underlined everywhere from the next draw.
 *
 * How words are traced: while it is on, every line of words is read with
 * invisible marks around it (`marks.ts`). As the paper draws, the marks are
 * taken off and remembered against the element that shows them; nothing
 * marked ever reaches the shell (`devSend`). Questions, nudges and words read
 * before the marks were on are found by their words instead.
 *
 * Only in a dev build: `dev-menu.ts` loads this file behind
 * `import.meta.env.DEV`, so a build for real use doesn't contain it, and the
 * shell refuses to write content outside `npm run app:dev` anyway.
 */
import { BookA, Check, Flag, FlagOff, PenLine, Save, X } from "lucide";
import { devSend, type Client } from "../data/client.ts";
import { CONTENT_PATHS, devContent, plainContentText, unsavedContent } from "../logic/content-files.ts";
import { PLACEHOLDER } from "../logic/content.ts";
import { parseGlossary } from "../logic/glossary.ts";
import { placeTip } from "../logic/tip-place.ts";
import { devStep } from "../screens/stepper.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { glossary, tipOwner } from "../ui/term.ts";
import { CHANGE_LIST_PATH, clearFlag, flagOf, parseChangeList, serialiseChangeList, setFlag, type ChangeList } from "./changes.ts";
import { locationOf, usesIn, type Uses } from "./locations.ts";
import { Registry, decorate, fillsFrom, hasMarks, matcherFor, readMarks, refill, stripDeep } from "./marks.ts";
import { SOURCES } from "./sources.ts";
import { applyEdits, entriesOf, kindOf, type Entry } from "./wording.ts";

/** The bar's id while Edit words is on. Also what the build test looks for: a build for real use must not contain it. */
export const EDIT_WORDS_ID = "dev-edit-words-bar";
/**
 * The keys that turn Edit words on and off from anywhere: no screen uses
 * Ctrl+Shift+E (the stepper takes only the bare left and right arrows, the
 * felt slider takes arrows, Page Up and Down, Home and End, and Escape
 * closes things).
 */
export const SHORTCUT = "Ctrl+Shift+E";
/** Kept for the session, so a reload opens with Edit words still on. */
const STORED = "waystone-edit-words";

// ---------------------------------------------------------------- the marks

const registry = new Registry();
const decorated = new Map<string, { raw: string; out: string }>();
let wanted = 0;

function decorateOnce(path: string, text: string): string {
  const known = decorated.get(path);
  if (known?.raw === text) return known.out;
  const out = decorate(path, text, registry);
  decorated.set(path, { raw: text, out });
  return out;
}

/** Marks on, for as long as Edit words wants them. */
export function startMarking(): void {
  if (wanted++ > 0) return;
  devContent.decorate = decorateOnce;
  devSend.clean = stripDeep;
}

export function stopMarking(): void {
  if (wanted === 0 || --wanted > 0) return;
  devContent.decorate = null;
  devSend.clean = null;
}

/**
 * Every line of words, read fresh: the files as the paper reads them now.
 * Checked once a turn of the event loop, not once a lookup: a lookup runs for
 * every element on the paper, and comparing whole files each time is slow.
 */
const editable = () => CONTENT_PATHS.filter((p) => kindOf(p) !== null);
interface Lines {
  readonly texts: string[];
  readonly entries: Entry[];
  readonly byLine: ReadonlyMap<string, Entry>;
  readonly match: (shown: string) => Entry[];
}
let known: Lines | null = null;
let checked = false;
function lines(): Lines {
  if (known && checked) return known;
  checked = true;
  queueMicrotask(() => (checked = false));
  const texts = editable().map(plainContentText);
  if (known && texts.every((t, i) => t === known!.texts[i])) return known;
  const entries = editable().flatMap((p, i) => entriesOf(p, texts[i]!));
  return (known = { texts, entries, byLine: new Map(entries.map((e) => [`${e.path}|${e.line}`, e])), match: matcherFor(entries) });
}

export const entryAt = (path: string, line: number) => lines().byLine.get(`${path}|${line}`);

let uses: Uses | null = null;
export const usesNow = () => (uses ??= usesIn(SOURCES));

// ---------------------------------------------------------------- reading the marks off the paper

/** Attributes found by their words, as marks are only ever read off the paper (a box's hint, words read aloud, a tooltip). */
const ATTRIBUTES = ["placeholder", "aria-label", "title", "data-tip"] as const;
/** Elements that can only hold plain text: their marks are kept on them, or on their list. */
const TEXT_ONLY = new Set(["OPTION", "OPTGROUP", "TEXTAREA", "TITLE", "SCRIPT", "STYLE"]);

/** What an element shows, by line: its text, or one of its attributes, with the words as they were seen. */
interface Shown {
  readonly ids: number[];
  seen: string;
}
const shownBy = new WeakMap<Element, Map<string, Shown>>();

function remember(element: Element, where: string, ids: readonly number[], seen: string): void {
  const all = shownBy.get(element) ?? new Map<string, Shown>();
  const old = all.get(where);
  all.set(where, { ids: [...new Set([...(old && old.seen === seen ? old.ids : []), ...ids])], seen });
  shownBy.set(element, all);
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

function unmarkText(node: Text): void {
  const { text, segments } = readMarks(node.data);
  const parent = node.parentElement;
  if (!parent || segments.length === 0) {
    if (text !== node.data) node.data = text;
    return;
  }
  const ids = segments.map((s) => s.id);
  if (TEXT_ONLY.has(parent.tagName)) {
    node.data = text;
    const holder = parent.closest("select") ?? parent;
    remember(holder, "text", ids, squash(holder.textContent ?? ""));
    return;
  }
  const top = segments.filter((s) => s.depth === 0);
  const whole = top.length === 1 && text.slice(0, top[0]!.start).trim() === "" && text.slice(top[0]!.end).trim() === "";
  if (segments.some((s) => !s.closed) || (whole && parent.childNodes.length === 1)) {
    node.data = text;
    remember(parent, "text", ids, squash(parent.textContent ?? ""));
    return;
  }
  const pieces = document.createDocumentFragment();
  let at = 0;
  for (const s of top) {
    pieces.append(text.slice(at, s.start));
    const words = text.slice(s.start, s.end);
    const span = h("span", { class: "dev-ew-words" }, words);
    remember(span, "text", segments.filter((x) => x.start >= s.start && x.end <= s.end).map((x) => x.id), squash(words));
    pieces.append(span);
    at = s.end;
  }
  pieces.append(text.slice(at));
  node.replaceWith(pieces);
}

/** Takes the marks off every attribute: any of them may hold words (`aria-description`, a Waystone word's `data-tip`). */
function unmarkAttributes(element: Element): void {
  for (const { name, value } of [...element.attributes]) {
    if (!hasMarks(value)) continue;
    const { text, segments } = readMarks(value);
    element.setAttribute(name, text);
    remember(element, name, segments.map((s) => s.id), squash(text));
  }
}

/** Takes the marks off everything under `root`, remembering what each element shows. */
export function scan(root: Node): void {
  if (root instanceof Text) return hasMarks(root.data) ? unmarkText(root) : undefined;
  if (!(root instanceof Element || root instanceof Document || root instanceof DocumentFragment)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (hasMarks((n as Text).data)) found.push(n as Text);
  found.forEach(unmarkText);
  if (root instanceof Element) unmarkAttributes(root);
  for (const element of (root as ParentNode).querySelectorAll("*")) unmarkAttributes(element);
}

/** Keeps `root` free of marks as the paper draws, calling `after` once the marks are off. Returns the way to stop. */
export function watch(root: Node, after?: () => void): () => void {
  scan(root);
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "characterData") scan(r.target);
      else if (r.type === "attributes") unmarkAttributes(r.target as Element);
      else for (const n of r.addedNodes) if (n.isConnected) scan(n);
    }
    after?.();
  });
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
  return () => observer.disconnect();
}

// ---------------------------------------------------------------- what words are where

/** Words on the paper traced to their line. */
export interface Target {
  readonly entry: Entry;
  readonly element: Element;
  /** "text", or the attribute that holds the words. */
  readonly where: string;
  /** The words as they stand on the paper, blanks filled. */
  readonly shown: string;
}

const currentOf = (element: Element, where: string) => squash((where === "text" ? element.textContent : element.getAttribute(where)) ?? "");

/** The lines an element shows by its marks, still showing them. */
function marksOn(element: Element): Target[] {
  const out: Target[] = [];
  for (const [where, shown] of shownBy.get(element) ?? []) {
    if (currentOf(element, where) !== shown.seen) continue;
    for (const id of shown.ids) {
      const at = registry.find(id);
      const entry = at && entryAt(at.path, at.line);
      if (entry) out.push({ entry, element, where, shown: shown.seen });
    }
  }
  return out;
}

/** The lines an element shows, found by their words. */
function wordsOn(element: Element): Target[] {
  const out: Target[] = [];
  const { match } = lines();
  const text = element.children.length <= 3 ? currentOf(element, "text") : "";
  for (const entry of match(text)) out.push({ entry, element, where: "text", shown: text });
  for (const name of ATTRIBUTES) {
    const value = element.getAttribute(name);
    if (value) for (const entry of match(value)) out.push({ entry, element, where: name, shown: squash(value) });
  }
  return out;
}

/** Lines quoted inside other words: a nudge inside "Perhaps: …". */
function quotedIn(targets: readonly Target[]): Target[] {
  const { match } = lines();
  return targets.flatMap((t) => Object.values(fillsFrom(t.entry.words, t.shown) ?? {}).flatMap((value) => match(value).map((entry) => ({ entry, element: t.element, where: "quoted", shown: squash(value) }))));
}

const isOurs = (element: Element) => !!element.closest(".dev-ew-ui");
const sameLine = (a: Entry, b: Entry) => a.path === b.path && a.line === b.line;

/**
 * Whether words held at `where` can be pointed at from `depth` levels below:
 * text from anywhere inside; an attribute only on the element itself (or the
 * icon in it), and words read aloud only where nothing else is shown.
 */
const reachable = (element: Element, where: string, depth: number) =>
  where === "text" || where === "quoted" || (depth <= 1 && (where === "placeholder" || where === "title" || where === "data-tip" || (where === "aria-label" && squash(element.textContent ?? "") === "")));

/** A field to type in: its hint can be changed while it shows, and otherwise the click is the app's. */
function fieldTargets(field: HTMLInputElement | HTMLTextAreaElement): Target[] {
  if (field.value !== "" || !field.getAttribute("placeholder")) return [];
  const found = marksOn(field).filter((t) => t.where === "placeholder");
  return found.length > 0 ? found : wordsOn(field).filter((t) => t.where === "placeholder");
}

/**
 * The words at `start`: marked words inside it (a button's label) or around
 * it, nearest first; failing that, the nearest element found by its words.
 */
export function targetsAt(start: Element): Target[] {
  if (isOurs(start)) return [];
  // A Waystone word's reminder, open beside it: the glossary line it shows.
  const word = tipOwner(start);
  if (word) {
    const found = marksOn(word).filter((t) => t.where === "data-tip");
    return found.length > 0 ? found : wordsOn(word).filter((t) => t.where === "data-tip");
  }
  if (start instanceof HTMLInputElement || start instanceof HTMLTextAreaElement) return fieldTargets(start);
  const done = (found: Target[]) => {
    const all = [...found, ...quotedIn(found)];
    return all.filter((t, i) => all.findIndex((o) => sameLine(o.entry, t.entry) && o.where === t.where) === i);
  };
  const inside = start.children.length <= 3 ? [...start.querySelectorAll("*")].flatMap(marksOn).filter((t) => t.where === "text") : [];
  if (inside.length > 0) return done(inside);
  const around = (find: (el: Element) => Target[], levels: number) => {
    let depth = 0;
    for (let el: Element | null = start; el && el !== document.body && depth < levels; el = el.parentElement, depth++) {
      if (isOurs(el)) return [];
      const level = depth;
      const found = find(el).filter((t) => reachable(el!, t.where, level));
      if (found.length > 0) return found;
    }
    return [];
  };
  const marks = around(marksOn, 5);
  if (marks.length > 0) return done(marks);
  return done(around(wordsOn, 3));
}

// ---------------------------------------------------------------- Edit words itself

let state: { client: Client; restart: () => void; stopWatching: () => void; bar: HTMLElement; status: HTMLElement; flag: HTMLButtonElement } | null = null;
let hovered: Element | null = null;
let editor: { element: HTMLElement; cancel: () => void } | null = null;

export const editWordsOn = () => state !== null;

/** Whether Edit words was on before the paper was loaded again. */
export function wantedOn(): boolean {
  try {
    return sessionStorage.getItem(STORED) === "on";
  } catch {
    return false;
  }
}

const keep = (on: boolean) => {
  try {
    if (on) sessionStorage.setItem(STORED, "on");
    else sessionStorage.removeItem(STORED);
  } catch {
    // No session storage: Edit words is simply off after a reload.
  }
};

function hover(element: Element | null): void {
  if (hovered === element) return;
  hovered?.classList.remove("dev-ew-hover");
  hovered = element;
  hovered?.classList.add("dev-ew-hover");
}

const onOver = (event: PointerEvent | MouseEvent) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target || event.altKey || editor) return hover(null);
  hover(targetsAt(target)[0]?.element ?? null);
};

/** What a press acts on by itself: anywhere else a press on words may start selecting them. */
const CONTROLS = "button, a, input, textarea, select, label, summary, [tabindex], [role=button], [role=slider], [role=combobox], [role=option], [role=checkbox], [role=radio], [role=switch], [role=tab], [role=link]";

/** The words selected on the paper, outside Edit words' own boxes and any field. */
function selection(): { text: string; rect: DOMRect } | null {
  const selected = window.getSelection();
  if (!selected || selected.isCollapsed || selected.rangeCount === 0) return null;
  const range = selected.getRangeAt(0);
  const from = range.commonAncestorContainer;
  const element = from instanceof Element ? from : from.parentElement;
  if (!element || isOurs(element) || element.closest("input, textarea, [contenteditable]")) return null;
  const text = squash(selected.toString());
  return text && text.length <= 60 && !/[[\]]/.test(text) ? { text, rect: range.getBoundingClientRect() } : null;
}

/**
 * A press on words opens the editor instead of reaching the app; with Alt
 * held, it reaches the app. A press on words that aren't a control may start
 * a selection, so only its click is kept, and a click that ends a selection
 * opens nothing.
 */
const onPress = (event: MouseEvent) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target || event.altKey || isOurs(target)) return;
  const found = targetsAt(target);
  if (found.length === 0) return;
  const selecting = (event.type === "pointerdown" || event.type === "mousedown") && event.detail <= 1 && !target.closest(CONTROLS);
  if (!selecting) event.preventDefault();
  event.stopImmediatePropagation();
  // Kept from the app, a press that ends a selection still offers to make it a Waystone word.
  if (event.type === "mouseup") onSelect(event);
  if (event.type === "click" && !selection()) openEditor(found);
};

const onKey = (event: KeyboardEvent) => {
  if (event.key === "Alt") hover(null);
  if (event.key === "Escape" && editor) {
    event.preventDefault();
    event.stopImmediatePropagation();
    editor.cancel();
  }
};

const PRESSES = ["pointerdown", "mousedown", "mouseup", "click", "dblclick"] as const;

/** Turns Edit words on, and draws the paper again so its words are marked. */
export function turnOn(client: Client, restart: () => void): void {
  if (state) return;
  keep(true);
  startMarking();
  const status = h("span", { class: "dev-ew-status", role: "status" });
  const flag = button("Flag this screen for Claude", () => void openFlag(), { icon: Flag, iconOnly: true, className: "icon-button dev-ew-flag" });
  const bar = h(
    "div",
    { id: EDIT_WORDS_ID, class: "dev-ew-bar dev-ew-ui" },
    h("span", { class: "dev-ew-title" }, "Edit words is on."),
    h("span", { class: "quiet" }, "Click any words to change them. Hold Alt to use the app."),
    status,
    flag,
    button(`Turn off Edit words (${SHORTCUT})`, () => turnOff(), { icon: X, className: "button quiet" }),
  );
  document.body.append(bar);
  const stopWatching = watch(document.body, follow);
  for (const type of PRESSES) window.addEventListener(type, onPress as EventListener, true);
  window.addEventListener("pointerover", onOver, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("mouseup", onSelect, true);
  window.addEventListener("keyup", onSelect, true);
  state = { client, restart, stopWatching, bar, status, flag };
  restart();
  void readChanges();
}

/** Turns Edit words off, and draws the paper again: with `redraw` if given, else as it was turned on. */
export function turnOff(redraw?: () => void): void {
  if (!state) return;
  const { restart, stopWatching, bar } = state;
  editor?.cancel();
  hover(null);
  for (const type of PRESSES) window.removeEventListener(type, onPress as EventListener, true);
  window.removeEventListener("pointerover", onOver, true);
  window.removeEventListener("keydown", onKey, true);
  window.removeEventListener("mouseup", onSelect, true);
  window.removeEventListener("keyup", onSelect, true);
  pick?.remove();
  pick = null;
  stopWatching();
  bar.remove();
  state = null;
  keep(false);
  stopMarking();
  (redraw ?? restart)();
}

// ---------------------------------------------------------------- the editor beside the words

/** Every place on the paper showing a line, the clicked one included. */
function placesOf(target: Target): { element: Element; where: string; shown: string }[] {
  const out = [{ element: target.element, where: target.where, shown: target.shown }];
  for (const element of document.body.querySelectorAll("*")) {
    for (const t of marksOn(element)) if (sameLine(t.entry, target.entry) && !(t.element === target.element && t.where === target.where)) out.push(t);
  }
  return out.filter((p) => p.where !== "quoted");
}

/** Puts words on the paper where a line stood; only where nothing else shares the element. */
function put(element: Element, where: string, words: string): void {
  if (where === "text") {
    const own = shownBy.get(element)?.get("text");
    if (own && own.ids.length > 1) return;
    if (element.children.length > 0 && !own) return;
    element.textContent = words;
  } else element.setAttribute(where, words);
  const own = shownBy.get(element)?.get(where);
  if (own) own.seen = squash(words);
}

function openEditor(targets: readonly Target[]): void {
  editor?.cancel();
  hover(null);
  const anchor = targets[0]!.element;
  const holder = anchor.closest("dialog[open]") ?? document.body;
  const box = h("div", { class: "dev-ew-editor dev-ew-ui", role: "dialog", "aria-label": "Edit these words" });
  holder.append(box);
  const place = () => {
    const rect = anchor.getBoundingClientRect();
    box.style.setProperty("--dev-ew-top", `${Math.round(rect.bottom)}px`);
    box.style.setProperty("--dev-ew-left", `${Math.round(rect.left)}px`);
  };
  place();
  let restore: (() => void) | null = null;
  const cancel = () => {
    restore?.();
    box.remove();
    editor = null;
  };
  editor = { element: box, cancel };

  const edit = (target: Target) => {
    const entry = entryAt(target.entry.path, target.entry.line) ?? target.entry;
    const places = placesOf(target);
    const before = places.map((p) => ({ ...p, was: p.where === "text" ? p.element.textContent ?? "" : p.element.getAttribute(p.where) ?? "" }));
    restore = () => before.forEach((p) => put(p.element, p.where, p.was));
    const problem = note();
    const field = h("textarea", { class: "writing short dev-ew-field", rows: Math.max(2, Math.ceil(entry.words.length / 50)), "aria-label": "The words, as written in the file", value: entry.words });
    field.addEventListener("input", () => {
      problem.say(null);
      for (const p of places) put(p.element, p.where, refill(entry.words, field.value.replace(/\s+/g, " "), p.shown));
    });
    field.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        void save();
      }
    });
    const blanks = [...new Set([...entry.words.matchAll(PLACEHOLDER)].map((m) => `{${m[1]}}`))];
    const save = async () => {
      if (!state) return;
      const { client } = state;
      const { path, line } = entry;
      try {
        const disk = await client.devReadContent(path);
        const now = entriesOf(path, disk).find((e) => e.line === line);
        if (!now || now.words !== entry.words) return problem.say("This line changed in its file since the paper read it. Close this, then click the words again.");
        const saved = applyEdits(path, disk, new Map([[line, field.value]]));
        if (saved.problem) return problem.say(saved.problem.message);
        if (saved.text !== disk) {
          await client.devWriteContent([{ path, text: saved.text, expected: disk }]);
          unsavedContent.set(path, saved.text);
          checked = false;
        }
        restore = null;
        box.remove();
        editor = null;
        state.status.textContent = saved.text === disk ? "Nothing changed." : `Saved line ${line} of content/${path}.`;
      } catch (error) {
        problem.say(String(error));
      }
    };
    fill(
      box,
      h("p", { class: "dev-ew-where" }, locationOf(entry, usesNow())),
      h("p", { class: "dev-tags" }, `content/${entry.path} · [${entry.section}] · line ${entry.line}`),
      field,
      blanks.length > 0 ? h("p", { class: "quiet" }, `Waystone fills in ${blanks.join(", ")}. Keep ${blanks.length === 1 ? "it" : "them"} where the words should go.`) : null,
      entry.tags ? h("p", { class: "quiet" }, `Its quiet tags stay as they are:${entry.tags}`) : null,
      h("div", { class: "actions" }, button("Save", () => void save(), { icon: Save }), button("Cancel", () => cancel(), { icon: X, className: "button quiet" })),
      problem.element,
    );
    field.focus();
  };

  const unique = targets.filter((t, i) => targets.findIndex((o) => sameLine(o.entry, t.entry)) === i);
  if (unique.length === 1) return edit(unique[0]!);
  fill(
    box,
    h("p", { class: "dev-ew-where" }, "These words come from more than one line. Which one?"),
    h(
      "ul",
      { class: "plan-list" },
      unique.map((t) => h("li", {}, button(`${locationOf(t.entry, usesNow())}: ${t.entry.words}`, () => edit(t), { icon: PenLine, className: "button quiet dev-ew-choice" }))),
    ),
    h("div", { class: "actions" }, button("Cancel", () => cancel(), { icon: X, className: "button quiet" })),
  );
}

// ---------------------------------------------------------------- the layer, and drawing again

/** Where Edit words' own boxes go: in an open dialog, which would otherwise keep them out of reach, else on the body. */
const layer = () => document.querySelector("dialog[open]") ?? document.body;

/** Draws again whatever is on screen: a meeting's step where it stands, else as Edit words was turned on. */
function redrawHere(): void {
  const step = devStep.current;
  if (step?.article.isConnected) void step.redraw().catch(() => state?.restart());
  else state?.restart();
}

/** After the paper changes: the bar follows a dialog opened or closed, and its flag the screen on show. */
function follow(): void {
  if (!state) return;
  const into = layer();
  if (state.bar.parentElement !== into) into.append(state.bar);
  const on = !!(changes && flagOf(changes, screenHere().screen));
  if (state.flag.classList.contains("dev-ew-flag-on") !== on) {
    state.flag.classList.toggle("dev-ew-flag-on", on);
    state.flag.setAttribute("aria-pressed", String(on));
  }
}

// ---------------------------------------------------------------- flagging a screen for Claude (ADR-0033)

/** The change list as last read from disk, to show the flag as on or off. */
let changes: ChangeList | null = null;

const slug = (words: string) => words.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "dialog";

/** The screen on show, as the change list keys it: an open dialog, a meeting's step, or the dashboard. */
export function screenHere(): { screen: string; name: string | null } {
  const dialog = document.querySelector("dialog[open]");
  if (dialog) {
    const name = squash(dialog.querySelector("h2")?.textContent ?? "") || null;
    return { screen: `app/${slug(name ?? "")}`, name };
  }
  const step = devStep.current;
  if (step?.article.isConnected) return { screen: step.screen, name: step.name };
  return { screen: "app/dashboard", name: null };
}

async function readChanges(): Promise<string | null> {
  if (!state) return null;
  try {
    const disk = await state.client.devReadContent(CHANGE_LIST_PATH);
    changes = parseChangeList(disk);
    follow();
    return disk;
  } catch {
    // Outside dev mode the shell reads nothing: the flag simply stays off.
    return null;
  }
}

/** The flag's box, over the bar: what Claude should change on this screen, kept as a `change` flag. */
async function openFlag(): Promise<void> {
  if (!state) return;
  editor?.cancel();
  hover(null);
  const here = screenHere();
  const { client, bar } = state;
  const box = h("div", { class: "dev-ew-editor dev-ew-flag-box dev-ew-ui", role: "dialog", "aria-label": `Flag ${here.screen} for Claude` });
  box.style.setProperty("--dev-ew-bottom", `${Math.round(document.documentElement.clientHeight - bar.getBoundingClientRect().top)}px`);
  layer().append(box);
  const cancel = () => {
    box.remove();
    editor = null;
  };
  editor = { element: box, cancel };
  const problem = note();
  const disk = await readChanges();
  if (disk === null || !changes) {
    fill(box, problem.element);
    return problem.say("The dev tools are off.");
  }
  const current = flagOf(changes, here.screen);
  const field = h("textarea", { class: "writing short dev-ew-field", rows: 4, "aria-label": "What Claude should change on this screen", value: current?.note ?? "" });
  const write = async (next: ChangeList) => {
    try {
      const text = serialiseChangeList(next);
      if (text !== disk) await client.devWriteContent([{ path: CHANGE_LIST_PATH, text, expected: disk }]);
      changes = next;
      cancel();
      follow();
    } catch (error) {
      problem.say(String(error));
    }
  };
  const clear = () => void write(clearFlag(changes!, here.screen));
  const save = () => {
    const words = field.value.trim();
    // Emptied, the flag goes; empty to begin with, nothing is written.
    if (!words) return current ? clear() : cancel();
    void write(setFlag(changes!, { screen: here.screen, action: current?.action ?? "change", with: current?.with ?? null, to: current?.to ?? null, name: here.name ?? current?.name ?? null, note: words }));
  };
  field.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      save();
    }
  });
  fill(
    box,
    h("p", { class: "dev-tags" }, here.screen),
    field,
    h(
      "div",
      { class: "actions" },
      button("Save the flag", save, { icon: Check, iconOnly: true, className: "icon-button" }),
      current ? button("Clear the flag", clear, { icon: FlagOff, iconOnly: true, className: "icon-button" }) : null,
      button("Close", cancel, { icon: X, iconOnly: true, className: "icon-button" }),
    ),
    problem.element,
  );
  field.focus();
}

// ---------------------------------------------------------------- a new Waystone word from selected words (ADR-0033)

/** The small book by selected words, while there are some. */
let pick: HTMLElement | null = null;

/** Once a selection is made, by the pointer or the keys: the book by it, or none. */
const onSelect = (event: Event) => {
  if (event.target instanceof Element && isOurs(event.target)) return;
  // After the browser has settled the selection.
  setTimeout(() => {
    pick?.remove();
    pick = null;
    const found = state && !editor ? selection() : null;
    if (!found) return;
    const at = found.rect;
    pick = button("Make these words a Waystone word", () => openNewWord(found.text, at), { icon: BookA, iconOnly: true, className: "icon-button dev-ew-pick dev-ew-ui" });
    layer().append(pick);
    const win = { left: 0, top: 0, right: document.documentElement.clientWidth, bottom: document.documentElement.clientHeight };
    const place = placeTip({ left: at.right, top: at.top, right: at.right, bottom: at.bottom }, { width: pick.offsetWidth, height: pick.offsetHeight }, 0, null, win);
    pick.style.setProperty("--dev-ew-left", `${place.left}px`);
    pick.style.setProperty("--dev-ew-top", `${place.top}px`);
  });
};

/** The glossary with one more word at its end, in its own format: `[word]`, then its reminder. */
export function withWord(glossaryText: string, word: string, reminder: string): string {
  return `${glossaryText.replace(/\s*$/, "")}\n\n[${word}]\n${reminder}\n`;
}

/** A new word as the glossary can hold it: lowercase, one line, nothing its format reads as markup. */
export const wordFrom = (words: string) => squash(words).toLowerCase().replace(/[[\]#@{}]/g, "").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
const reminderFrom = (words: string) => squash(words).replace(/^[#[\s]+/, "");

function openNewWord(selected: string, at: DOMRect): void {
  if (!state) return;
  editor?.cancel();
  pick?.remove();
  pick = null;
  window.getSelection()?.removeAllRanges();
  const box = h("div", { class: "dev-ew-editor dev-ew-ui", role: "dialog", "aria-label": "A new Waystone word" });
  box.style.setProperty("--dev-ew-top", `${Math.round(at.bottom)}px`);
  box.style.setProperty("--dev-ew-left", `${Math.round(at.left)}px`);
  layer().append(box);
  const cancel = () => {
    box.remove();
    editor = null;
  };
  editor = { element: box, cancel };
  const problem = note();
  const word = h("input", { type: "text", class: "dev-ew-field", "aria-label": "The word, singular and lowercase", value: wordFrom(selected) });
  const reminder = h("textarea", { class: "writing short dev-ew-field", rows: 2, "aria-label": "Its reminder, one line" });
  const save = async () => {
    if (!state) return;
    const w = wordFrom(word.value);
    const r = reminderFrom(reminder.value);
    if (!w) return word.focus();
    if (!r) return reminder.focus();
    if (glossary().has(w)) return problem.say(`“${w}” is a Waystone word already. Click its reminder to change it.`);
    const { client, status } = state;
    try {
      const disk = await client.devReadContent("glossary.txt");
      const text = withWord(disk, w, r);
      if (parseGlossary(text).get(w) !== r) return problem.say("Those words can't be read back as a reminder.");
      await client.devWriteContent([{ path: "glossary.txt", text, expected: disk }]);
      unsavedContent.set("glossary.txt", text);
      checked = false;
      cancel();
      status.textContent = `Saved [${w}] in content/glossary.txt.`;
      redrawHere();
    } catch (error) {
      problem.say(String(error));
    }
  };
  word.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      reminder.focus();
    }
  });
  reminder.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void save();
    }
  });
  fill(
    box,
    word,
    reminder,
    h("div", { class: "actions" }, button("Save the word", () => void save(), { icon: Check, iconOnly: true, className: "icon-button" }), button("Close", cancel, { icon: X, iconOnly: true, className: "icon-button" })),
    problem.element,
  );
  reminder.focus();
}

// ---------------------------------------------------------------- the shortcut

let shortcut: { client: Client; redraw: () => void } | null = null;

export const isShortcut = (event: KeyboardEvent) => event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey && (event.code === "KeyE" || event.key.toLowerCase() === "e");

/** Caught first, on the way down, so neither a box being typed in nor a dialog keeps it. */
const onShortcut = (event: KeyboardEvent) => {
  if (!shortcut || !isShortcut(event)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.repeat) return;
  if (state) turnOff(shortcut.redraw);
  else turnOn(shortcut.client, shortcut.redraw);
};

/** Listens for the shortcut; `redraw` draws again whatever is on screen. Called each time the dashboard draws. */
export function listenForShortcut(client: Client, redraw: () => void): void {
  if (!shortcut) window.addEventListener("keydown", onShortcut, true);
  shortcut = { client, redraw };
}

/** Stops listening: for the tests. */
export function stopListening(): void {
  window.removeEventListener("keydown", onShortcut, true);
  shortcut = null;
}
