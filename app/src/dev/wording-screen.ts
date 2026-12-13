/**
 * DEV-TOOLS (ADR-0027): the wording editor's screen. Every word Waystone
 * says, one screen at a time, in big fields, with the real screen beside it
 * showing the words as they are typed; Save writes them into the repo's
 * `content/` files. Screens can be flagged for Claude, and new option cards
 * sketched, in `content/editor-changes.md`. Temporary.
 *
 * The preview of a meeting's step is the flow map's "Jump here", drawn into
 * the preview's box: a scratch copy in memory, the real screen, the unsaved
 * words lent to it through `unsavedContent`. The editor remembers where it
 * was, so it opens there again if the paper is loaded again.
 *
 * Each line says where it shows up in plain English, a search finds any
 * line in any file, and picking a line outlines its words in the preview:
 * the preview is read with Edit words' marks on (ADR-0029). What is rarely
 * needed (words never shown, whole files, sketches) waits under Advanced.
 */
import { ArrowDown, ArrowLeft, ArrowUp, CircleHelp, Flag, FlagOff, Pencil, Plus, Save, Search, Trash2, X, type IconNode } from "lucide";
import type { Client } from "../data/client.ts";
import { plainContentText as contentText, unsavedContent } from "../logic/content-files.ts";
import { fillPlaceholders } from "../logic/content.ts";
import { nudgeWords } from "../logic/memories.ts";
import { TRADITIONS } from "../screens/questions.ts";
import { button, fill, h, icon, note } from "../ui/dom.ts";
import { term } from "../ui/term.ts";
import { ACTION_WORDS, ACTIONS, CHANGE_LIST_PATH, DEFAULT_GROUP, clearFlag, flagOf, flagProblem, flagWords, moveCard, parseChangeList, removeCard, saveCard, serialiseChangeList, setFlag, type Card, type ChangeList } from "./changes.ts";
import { SYNTAX } from "./cheat-sheet.ts";
import { fillFor, previewIndex, previews, type Preview } from "./flow-map.ts";
import { scan, showing, startMarking, stopMarking, usesNow, watch } from "./edit-words.ts";
import { isAdvanced, locationOf } from "./locations.ts";
import { closeOthers, jumpHere, scratchBanner } from "./scratch.ts";
import { applyEdits, entriesOf, kindOf, ROLE_WORDS, type Entry } from "./wording.ts";
import { FILES, GROUP_WORDS, NOT_EDITABLE, screens, type Group, type Screen } from "./wording-screens.ts";

/** Where the editor was, kept across the dev server's reload after a save. */
const REOPEN = "waystone-wording-editor";

interface Reopen {
  readonly item: string;
  readonly said: string | null;
  readonly chosen: number;
}

/** The editor to open again after a reload, if it was open. */
export function reopenWanted(): Reopen | null {
  try {
    const found = sessionStorage.getItem(REOPEN);
    return found ? (JSON.parse(found) as Reopen) : null;
  } catch {
    return null;
  }
}

const remember = (where: Reopen | null) => {
  try {
    if (where) sessionStorage.setItem(REOPEN, JSON.stringify(where));
    else sessionStorage.removeItem(REOPEN);
  } catch {
    // No session storage: the editor simply opens fresh after a reload.
  }
};

/** Lucide's icons by the names lucide.dev uses (`book-open`), loaded only in the dev server. */
let lucideIcons: Promise<Map<string, IconNode>> | null = null;
export function iconNames(): Promise<Map<string, IconNode>> {
  lucideIcons ??= (import.meta.env.DEV ? import("lucide").then((m) => m.icons) : Promise.resolve({} as Record<string, IconNode>)).then(
    (icons) => new Map(Object.entries(icons).map(([name, node]) => [name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([a-zA-Z])(\d)/g, "$1-$2").toLowerCase(), node])),
  );
  return lucideIcons;
}

type Item = { kind: "screen"; screen: Screen } | { kind: "file"; path: string } | { kind: "cards" } | { kind: "fixed" } | { kind: "unseen" };

export async function renderWordingEditor(root: HTMLElement, client: Client, onBack: () => void, reopen: Reopen | null = null): Promise<void> {
  const problem = note();
  const options = previews(TRADITIONS);
  const profile = await client.getProfile();
  // A preview needs one person's questions: theirs once answered, else faith with the first tradition, which asks the most.
  const own = previewIndex(options, profile.faith, profile.tradition, TRADITIONS);
  let chosen = reopen?.chosen ?? (options[own]!.preview === "every" ? Math.max(0, options.findIndex((o) => o.preview !== "every" && o.preview.tradition !== null)) : own);
  const preview = (): Preview => options[chosen]!.preview;

  // The files as they are on disk, the words typed since, and the change list.
  const disk = new Map<string, string>();
  const drafts = new Map<string, Map<number, string>>();
  let changesText = "";
  let changes: ChangeList;
  try {
    for (const { path } of FILES) disk.set(path, await client.devReadContent(path));
    changesText = await client.devReadContent(CHANGE_LIST_PATH);
  } catch (error) {
    root.replaceChildren(h("main", { class: "dev-flow" }, h("h1", {}, "Wording editor"), h("p", {}, `The content files couldn't be read: ${String(error)}`), button("Back", () => onBack(), { icon: ArrowLeft, className: "button quiet" })));
    return;
  }
  changes = parseChangeList(changesText);
  // The paper reads the files as the dev server loaded them; lend it the disk's words where they differ.
  for (const [path, text] of disk) if (text !== contentTextSafe(path)) unsavedContent.set(path, text);

  let list = screens(preview());
  let item: Item = itemFor(reopen?.item ?? null, list);
  let said: string | null = reopen?.said ?? null;

  const listBox = h("nav", { class: "dev-wording-list", "aria-label": "What to edit" });
  const editBox = h("section", { class: "dev-wording-edit" });
  const previewBox = h("div", { class: "dev-wording-paper" });
  const previewSide = h("section", { class: "dev-wording-preview", "aria-label": "Preview" }, h("h2", {}, "Preview"), previewBox);
  const syntax = h(
    "aside",
    { class: "dev-wording-syntax", hidden: true, "aria-label": "Syntax help" },
    h("header", { class: "plan-item" }, h("h2", {}, "Syntax help"), button("Close the syntax help", () => (syntax.hidden = true), { icon: X, iconOnly: true, className: "icon-button" })),
    SYNTAX.map((rule) => h("section", {}, h("h3", {}, rule.title), rule.says.map((p) => h("p", {}, p)), h("pre", { class: "dev-wording-example" }, rule.example))),
  );

  const where = (): Reopen => ({ item: itemId(item), said: null, chosen });
  const unsavedCount = () => [...drafts.values()].reduce((n, d) => n + d.size, 0);
  const textOf = (path: string) => disk.get(path) ?? "";
  const entriesIn = (path: string) => entriesOf(path, textOf(path));
  const isUnsaved = (screen: Screen) => screen.parts.some((p) => p.lines.some((l) => drafts.get(p.path)?.has(l)));

  /** Lends the typed words to the paper, file by file, where they can be read. */
  const lend = () => {
    for (const [path, edits] of drafts) {
      const saved = applyEdits(path, textOf(path), edits);
      if (saved.text !== undefined) unsavedContent.set(path, saved.text);
    }
  };

  // ---------------------------------------------------------------- the list

  const drawList = () => {
    const entry = (label: string, target: Item, marks: (Node | string | null)[] = []) =>
      h(
        "li",
        {},
        h(
          "button",
          { type: "button", class: `dev-wording-pick${itemId(target) === itemId(item) ? " current" : ""}`, "aria-current": itemId(target) === itemId(item) ? "true" : null, onclick: () => void select(target) },
          h("span", {}, label),
          ...marks,
        ),
      );
    const groups: Group[] = ["onboarding", "quarterly", "yearly", "app"];
    const query = searchBox.value.trim().toLowerCase();
    if (query) {
      const found = everyEntry().filter((e) => [e.words, e.section, e.path, locationOf(e, usesNow())].some((s) => s.toLowerCase().includes(query)));
      return fill(
        listBox,
        searchRow,
        h("h3", {}, found.length === 0 ? "Nothing has those words." : `${found.length} line${found.length === 1 ? "" : "s"}`),
        h(
          "ol",
          { class: "dev-wording-items" },
          found.slice(0, 80).map((e) =>
            h("li", {}, h("button", { type: "button", class: "dev-wording-pick", onclick: () => void goToLine(e.path, e.line) }, h("span", {}, e.words), h("span", { class: "entry-detail" }, ` ${locationOf(e, usesNow())}`))),
          ),
        ),
        found.length > 80 ? h("p", { class: "quiet" }, `The first 80 are shown. Add a word to narrow it down.`) : null,
      );
    }
    fill(
      listBox,
      searchRow,
      h("label", { class: "field stacked" }, h("span", {}, "Questions for"), faithSelect),
      groups.map((group) =>
        h(
          "section",
          {},
          h("h3", {}, GROUP_WORDS[group]),
          h(
            "ol",
            { class: "dev-wording-items" },
            list
              .filter((s) => s.group === group)
              .map((s) => {
                const flag = flagOf(changes, s.id);
                return entry(s.title, { kind: "screen", screen: s }, [
                  isUnsaved(s) ? h("span", { class: "dev-unsaved" }, " not saved") : null,
                  flag ? h("span", { class: "dev-flag", title: flag.note || null }, icon(Flag), ` ${flagWords(flag)}`) : null,
                ]);
              }),
          ),
        ),
      ),
      h(
        "details",
        { class: "dev-wording-advanced", open: advancedOpen || ["file", "cards", "fixed", "unseen"].includes(item.kind) },
        h("summary", {}, "Advanced"),
        h("section", {}, h("h3", {}, "Words you can't click"), h("ol", { class: "dev-wording-items" }, entry(`Read aloud, file names, saved as data (${unseen().length})`, { kind: "unseen" }))),
        h("section", {}, h("h3", {}, "Whole files"), h("ol", { class: "dev-wording-items" }, FILES.map((f) => entry(f.path, { kind: "file", path: f.path }, drafts.get(f.path)?.size ? [h("span", { class: "dev-unsaved" }, " not saved")] : [])))),
        h("section", {}, h("h3", {}, "Sketches for Claude"), h("ol", { class: "dev-wording-items" }, entry(`Mockup cards (${changes.cards.length})`, { kind: "cards" }))),
        h("section", {}, h("h3", {}, "Everything else"), h("ol", { class: "dev-wording-items" }, entry("Not editable here", { kind: "fixed" }))),
      ),
    );
    listBox.querySelector<HTMLDetailsElement>(".dev-wording-advanced")?.addEventListener("toggle", (event) => (advancedOpen = (event.target as HTMLDetailsElement).open));
  };

  // ---------------------------------------------------------------- search, and finding a line

  let advancedOpen = false;
  const searchBox = h("input", { type: "search", class: "wide dev-wording-search", "aria-label": "Search every word", placeholder: "Search every word, key or place" });
  searchBox.addEventListener("input", () => drawList());
  const searchRow = h("label", { class: "field" }, icon(Search), searchBox);
  const everyEntry = () => FILES.flatMap((f) => entriesIn(f.path));
  /** The lines rarely needed and never clickable on the paper: read aloud, file names, saved as data. */
  const unseen = () => everyEntry().filter((e) => isAdvanced(e, usesNow()));

  /** Opens the item holding a line, puts the cursor in its field, and outlines its words in the preview. */
  const goToLine = async (path: string, line: number) => {
    const entry = everyEntry().find((e) => e.path === path && e.line === line);
    const screen = list.find((s) => s.parts.some((p) => p.path === path && p.lines.includes(line)));
    const target: Item = entry && isAdvanced(entry, usesNow()) ? { kind: "unseen" } : screen ? { kind: "screen", screen } : { kind: "file", path };
    searchBox.value = "";
    await select(target);
    const area = editBox.querySelector<HTMLTextAreaElement>(`textarea[data-line="${path}|${line}"]`);
    area?.focus();
    area?.scrollIntoView?.({ block: "nearest" });
    highlight(path, line);
  };

  const faithSelect = h("select", { "aria-label": "Questions for" }, options.map((o, i) => h("option", { value: String(i), selected: i === chosen }, o.label)));
  faithSelect.addEventListener("change", () => {
    chosen = Number(faithSelect.value);
    list = screens(preview());
    if (item.kind === "screen") item = itemFor(item.screen.id, list);
    void select(item);
  });

  // ---------------------------------------------------------------- editing words

  const field = (path: string, e: Entry) => {
    const draft = drafts.get(path)?.get(e.line);
    const area = h("textarea", { class: "writing dev-wording-field", rows: Math.max(2, Math.ceil(e.words.length / 60)), "aria-label": `${ROLE_WORDS[e.role]}, line ${e.line} of ${path}`, "data-line": `${path}|${e.line}`, value: draft ?? e.words });
    area.addEventListener("focus", () => highlight(path, e.line));
    area.addEventListener("input", () => {
      const edits = drafts.get(path) ?? new Map<number, string>();
      if (area.value === e.words) edits.delete(e.line);
      else edits.set(e.line, area.value);
      if (edits.size > 0) drafts.set(path, edits);
      else drafts.delete(path);
      said = null;
      drawStatus();
      drawList();
      schedulePreview();
    });
    return h(
      "div",
      { class: "field stacked dev-wording-line" },
      h("span", { class: "dev-wording-label" }, locationOf(e, usesNow()), h("span", { class: "entry-detail" }, ` ${ROLE_WORDS[e.role].toLowerCase()}, [${e.section}] line ${e.line}`), e.tags ? h("span", { class: "dev-tags" }, e.tags) : null),
      area,
    );
  };

  const status = h("p", { class: "dev-wording-status", role: "status" });
  const saveProblem = note();
  const drawStatus = () => {
    const count = unsavedCount();
    status.textContent = said ?? (count === 0 ? "Everything is saved." : `Not saved yet: ${count} line${count === 1 ? "" : "s"} changed.`);
  };

  const save = async () => {
    saveProblem.say(null);
    const files: { path: string; text: string; expected: string }[] = [];
    for (const [path, edits] of drafts) {
      const saved = applyEdits(path, textOf(path), edits);
      if (saved.problem) {
        saveProblem.say(`${saved.problem.message} (${path})`);
        return;
      }
      if (saved.text !== textOf(path)) files.push({ path, text: saved.text, expected: textOf(path) });
    }
    if (files.length === 0) {
      drafts.clear();
      said = "Everything is saved.";
      return void select(item);
    }
    try {
      await client.devWriteContent(files);
    } catch (error) {
      saveProblem.say(String(error));
      return;
    }
    for (const f of files) {
      disk.set(f.path, f.text);
      unsavedContent.set(f.path, f.text);
    }
    drafts.clear();
    said = "Saved.";
    list = screens(preview());
    if (item.kind === "screen") item = itemFor(item.screen.id, list);
    await select(item);
  };

  const saveRow = () => h("div", { class: "actions dev-wording-save" }, button("Save", () => void save(), { icon: Save }), status, saveProblem.element);

  // ---------------------------------------------------------------- flags

  const flagPanel = (screen: Screen) => {
    const current = flagOf(changes, screen.id);
    const flagSaid = note();
    const others = list.filter((s) => s.id !== screen.id);
    const pickScreen = (label: string, value: string | null) =>
      h("select", { "aria-label": label }, others.map((s) => h("option", { value: s.id, selected: s.id === value }, `${GROUP_WORDS[s.group]}: ${s.title}`)));
    const action = h("select", { "aria-label": "What should happen to this screen" }, ACTIONS.map((a) => h("option", { value: a, selected: current?.action === a }, ACTION_WORDS[a])));
    const withScreen = pickScreen("Merge it with", current?.with ?? null);
    const [side, toId] = (current?.to ?? "after ").split(/ (.*)/);
    const toSide = h("select", { "aria-label": "Before or after" }, ["before", "after"].map((v) => h("option", { value: v, selected: v === (side || "after") }, v === "before" ? "Before" : "After")));
    const toScreen = pickScreen("Move it next to", toId ?? null);
    const noteBox = h("textarea", { class: "writing short", rows: 3, "aria-label": "A note for Claude", value: current?.note ?? "" });
    const mergeRow = h("label", { class: "field" }, "With ", withScreen);
    const moveRow = h("div", { class: "field" }, "Move it ", toSide, " ", toScreen);
    const showRows = () => {
      mergeRow.hidden = action.value !== "merge";
      moveRow.hidden = action.value !== "move";
    };
    action.addEventListener("change", showRows);
    showRows();
    const write = async (next: ChangeList, words: string) => {
      const text = serialiseChangeList(next);
      try {
        await client.devWriteContent([{ path: CHANGE_LIST_PATH, text, expected: changesText }]);
        changesText = text;
        changes = next;
        drawList();
        await select(item, words);
      } catch (error) {
        flagSaid.say(String(error));
      }
    };
    return h(
      "details",
      { class: "dev-wording-flag", open: !!current },
      h("summary", {}, current ? `Flagged for Claude: ${flagWords(current)}` : "Flag this screen for Claude"),
      h("p", { class: "quiet" }, "A flag changes nothing in the app. It goes into content/editor-changes.md, for Claude to work through."),
      h("label", { class: "field" }, "What should happen ", action),
      mergeRow,
      moveRow,
      h("label", { class: "field stacked" }, h("span", {}, "A note for Claude"), noteBox),
      h(
        "div",
        { class: "actions" },
        button(current ? "Save the flag" : "Flag it", () => {
          const flag = { screen: screen.id, action: action.value, with: action.value === "merge" ? withScreen.value : null, to: action.value === "move" ? `${toSide.value} ${toScreen.value}` : null, name: `${GROUP_WORDS[screen.group]}: ${screen.title}`, note: noteBox.value.trim() };
          const why = flagProblem(flag);
          if (why) return flagSaid.say(why);
          void write(setFlag(changes, flag), "Flag saved.");
        }, { icon: Flag }),
        current ? button("Clear the flag", () => void write(clearFlag(changes, screen.id), "Flag cleared."), { icon: FlagOff, className: "button quiet" }) : null,
      ),
      flagSaid.element,
    );
  };

  // ---------------------------------------------------------------- mockup cards

  const cardView = (c: Card, iconsByName: Map<string, IconNode>) =>
    h(
      "div",
      { class: "kind-card dev-mockup" },
      iconsByName.get(c.icon) ? icon(iconsByName.get(c.icon)!) : h("span", { class: "dev-tags" }, c.icon || "no icon"),
      h("span", { class: "choice-text" }, c.title),
      c.description ? h("span", { class: "choice-detail" }, c.description) : null,
      c.examples.length > 0 ? h("span", { class: "choice-detail" }, c.examples.map((e) => `“${e}”`).join(" ")) : null,
    );

  const cardsPage = async () => {
    const iconsByName = await iconNames();
    const slot = h("div", { class: "form-slot" });
    const cardSaid = note();
    const write = async (next: ChangeList, words: string) => {
      const text = serialiseChangeList(next);
      try {
        await client.devWriteContent([{ path: CHANGE_LIST_PATH, text, expected: changesText }]);
        changesText = text;
        changes = next;
        drawList();
        await select(item, words);
      } catch (error) {
        cardSaid.say(String(error));
      }
    };
    const form = (index: number | null) => {
      const old = index === null ? null : changes.cards[index]!;
      const formSaid = note();
      const title = h("input", { type: "text", class: "wide", "aria-label": "Title", value: old?.title ?? "" });
      const iconName = h("input", { type: "search", class: "wide", "aria-label": "Icon", placeholder: "Search Lucide's icons: book, heart, walk", value: old?.icon ?? "" });
      const iconShown = h("span", { class: "dev-icon-preview" });
      const matches = h("div", { class: "dev-icon-matches", role: "group", "aria-label": "Matching icons" });
      const drawIcon = () => {
        const name = iconName.value.trim().toLowerCase();
        const node = iconsByName.get(name);
        fill(iconShown, node ? icon(node) : null, h("span", { class: "entry-detail" }, node ? ` ${name}` : name ? " No Lucide icon has that name yet." : ""));
        const found = name ? [...iconsByName.keys()].filter((n) => n.includes(name)).slice(0, 24) : [];
        fill(matches, found.map((n) => button(n, () => ((iconName.value = n), drawIcon()), { icon: iconsByName.get(n), iconOnly: true, className: `icon-button${n === name ? " current" : ""}` })));
      };
      iconName.addEventListener("input", drawIcon);
      drawIcon();
      const description = h("input", { type: "text", class: "wide", "aria-label": "One-line description", value: old?.description ?? "" });
      const examples = h("textarea", { class: "writing short", rows: 3, "aria-label": "Examples, one a line", value: old?.examples.join("\n") ?? "" });
      const noteBox = h("textarea", { class: "writing short", rows: 3, "aria-label": "A note for Claude", value: old?.note ?? "" });
      const group = h("input", { type: "text", "aria-label": "Group", value: old?.group ?? DEFAULT_GROUP });
      slot.replaceChildren(
        h(
          "div",
          { class: "goal-form" },
          h("label", { class: "field stacked" }, h("span", {}, "Title"), title),
          h("div", { class: "field stacked" }, h("label", { class: "field stacked" }, h("span", {}, "Icon"), iconName), iconShown, matches),
          h("label", { class: "field stacked" }, h("span", {}, "One-line description"), description),
          h("label", { class: "field stacked" }, h("span", {}, "Examples, one a line"), examples),
          h("label", { class: "field stacked" }, h("span", {}, "A note for Claude: why, and where it is heading"), noteBox),
          h("label", { class: "field" }, "Group ", group),
          h(
            "div",
            { class: "actions" },
            button("Cancel", () => slot.replaceChildren(), { className: "button quiet" }),
            button(old ? "Save the card" : "Add the card", () => {
              const name = iconName.value.trim().toLowerCase();
              if (!title.value.trim()) return formSaid.say("Give the card a title.");
              if (!iconsByName.has(name)) return formSaid.say("Pick an icon Lucide has: type part of its name and choose one below.");
              const card = { title: title.value.replace(/\s+/g, " ").trim(), group: group.value.trim() || DEFAULT_GROUP, icon: name, description: description.value.replace(/\s+/g, " ").trim(), examples: examples.value.split("\n").map((e) => e.trim()).filter(Boolean), note: noteBox.value.trim() };
              void write(saveCard(changes, index, card), "Card saved.");
            }, { icon: Save }),
          ),
          formSaid.element,
        ),
      );
      title.focus();
    };
    return [
      h("h2", {}, "Mockup cards"),
      h("p", { class: "quiet" }, "Sketch option cards for Claude to build, like the goal-kind cards. They are saved in content/editor-changes.md and change nothing in the app."),
      said ? h("p", { class: "dev-wording-status", role: "status" }, said) : null,
      h(
        "ol",
        { class: "dev-mockups" },
        changes.cards.map((c, i) =>
          h(
            "li",
            { class: "dev-mockup-row" },
            cardView(c, iconsByName),
            h("div", { class: "dev-mockup-meta" }, h("span", { class: "entry-detail" }, `${c.group} · ${c.date}`), c.note ? h("p", { class: "quiet" }, c.note) : null),
            h(
              "div",
              { class: "actions" },
              button(`Edit ${c.title}`, () => form(i), { icon: Pencil, iconOnly: true, className: "icon-button" }),
              button(`Move ${c.title} up`, () => void write(moveCard(changes, i, -1), "Card moved."), { icon: ArrowUp, iconOnly: true, className: "icon-button" }),
              button(`Move ${c.title} down`, () => void write(moveCard(changes, i, 1), "Card moved."), { icon: ArrowDown, iconOnly: true, className: "icon-button" }),
              button(`Remove ${c.title}`, () => void write(removeCard(changes, i), "Card removed."), { icon: Trash2, iconOnly: true, className: "icon-button" }),
            ),
          ),
        ),
      ),
      h("div", { class: "actions" }, button("New card", () => form(null), { icon: Plus })),
      slot,
      cardSaid.element,
    ];
  };

  // ---------------------------------------------------------------- the preview

  /** The line whose words are outlined in the preview, kept as the preview draws again. */
  let outlined: { path: string; line: number } | null = null;
  const highlight = (path: string, line: number) => {
    outlined = { path, line };
    for (const old of previewBox.querySelectorAll(".dev-ew-highlight")) old.classList.remove("dev-ew-highlight");
    const found = [...previewBox.querySelectorAll(`[data-ew-line="${CSS.escape(`${path}|${line}`)}"]`), ...showing(previewBox, path, line)];
    for (const element of found) element.classList.add("dev-ew-highlight");
    found[0]?.scrollIntoView?.({ block: "nearest" });
  };
  // The preview is read with Edit words' marks, so a line's words can be found on it.
  startMarking();
  const stopWatching = watch(previewBox);
  const outlineAgain = () => {
    scan(previewBox);
    if (outlined) highlight(outlined.path, outlined.line);
  };

  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let previewRun = 0;
  const schedulePreview = () => {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => void drawPreview(), 600);
  };

  /** The words as they'll read, for what has no screen of its own to open. */
  const paperOf = (path: string, lines: readonly number[]) => {
    const kind = kindOf(path)!;
    const fills = path.includes("onboarding") ? fillFor("onboarding") : fillFor("quarterly");
    const wordsOf = (e: Entry) => fillPlaceholders(drafts.get(path)?.get(e.line) ?? e.words, kind === "script" || kind === "copy" ? fills : {});
    return entriesIn(path)
      .filter((e) => lines.includes(e.line))
      .map((e) => {
        const shown = paperLine(e, wordsOf(e));
        shown.setAttribute("data-ew-line", `${path}|${e.line}`);
        return shown;
      });
  };

  /** One line as it will read, for the preview of what has no screen of its own. */
  const paperLine = (e: Entry, words: string): HTMLElement => {
    if (e.role === "heading") return h("h2", {}, words);
    if (e.role === "question" || e.role === "follow-up") return h("label", { class: "field stacked" }, h("span", {}, words), h("textarea", { class: "writing short", rows: 2, disabled: true }));
    if (e.role === "reminder") return h("p", {}, term(e.section, e.section), ": ", words);
    if (e.role === "nudge") return h("p", { class: "quiet" }, nudgeWords(words));
    if (e.role === "words") return h("p", {}, words, h("span", { class: "dev-tags" }, ` ${e.section}`));
    return h("p", { class: "script" }, words);
  };

  const drawPreview = async () => {
    const run = ++previewRun;
    lend();
    if (item.kind === "screen" && item.screen.step) {
      const p = preview();
      if (p === "every") return fill(previewBox, h("p", { class: "quiet" }, "Pick one person's questions above to see the real screen."));
      const why = await jumpHere(previewBox, client, item.screen.step, p, () => fill(previewBox, h("p", { class: "quiet" }, "The preview is closed. Pick a screen to open it again."))).catch((e) => String(e));
      if (run === previewRun && why) fill(previewBox, h("p", { class: "quiet" }, why, " Its words are shown as they'll read below."), ...item.screen.parts.flatMap((part) => paperOf(part.path, part.lines)));
    } else if (item.kind === "screen") fill(previewBox, ...item.screen.parts.flatMap((part) => paperOf(part.path, part.lines)));
    else if (item.kind === "file") fill(previewBox, paperOf(item.path, entriesIn(item.path).map((e) => e.line)));
    else if (item.kind === "unseen") fill(previewBox, h("p", { class: "quiet" }, "None of these are on the paper as words you can click. This is how they read:"), ...unseenParts().flatMap((part) => paperOf(part.path, part.lines)));
    else fill(previewBox, h("p", { class: "quiet" }, "Nothing to preview here."));
    if (run === previewRun) outlineAgain();
  };

  /** The words you can't click, by file. */
  const unseenParts = () => FILES.map((f) => ({ path: f.path, lines: unseen().filter((e) => e.path === f.path).map((e) => e.line) })).filter((p) => p.lines.length > 0);

  // ---------------------------------------------------------------- choosing what to edit

  const select = async (next: Item, words: string | null = null) => {
    item = next;
    if (words) said = words;
    remember(where());
    drawList();
    drawStatus();
    saveProblem.say(null);
    if (item.kind === "screen") {
      const s = item.screen;
      fill(
        editBox,
        h("h2", {}, s.title, h("span", { class: "entry-detail" }, ` ${s.id}`)),
        s.parts.length === 0 ? h("p", { class: "quiet" }, "This screen has no words of its own in the content files. Its words come from your data, or from the shared pieces listed under the rest of the app.") : null,
        s.parts.map((part) => h("section", { class: "dev-wording-part" }, h("h3", { class: "entry-detail" }, part.path), entriesIn(part.path).filter((e) => part.lines.includes(e.line)).map((e) => field(part.path, e)))),
        s.parts.length > 0 ? saveRow() : null,
        flagPanel(s),
      );
    } else if (item.kind === "file") {
      const path = item.path;
      let section = "";
      fill(
        editBox,
        h("h2", {}, path, h("span", { class: "entry-detail" }, ` ${FILES.find((f) => f.path === path)?.words ?? ""}`)),
        entriesIn(path).flatMap((e) => {
          const heading = e.section !== section ? h("h3", { class: "entry-detail" }, `[${e.section}]`) : null;
          section = e.section;
          return [heading, field(path, e)];
        }),
        saveRow(),
      );
    } else if (item.kind === "unseen") {
      fill(
        editBox,
        h("h2", {}, "Words you can't click"),
        h("p", { class: "quiet" }, "Words read aloud by screen readers, the report file's name, and words saved with your data as they are written. Edit words can't reach them on the paper, so they are here."),
        unseenParts().map((part) => h("section", { class: "dev-wording-part" }, h("h3", { class: "entry-detail" }, part.path), entriesIn(part.path).filter((e) => part.lines.includes(e.line)).map((e) => field(part.path, e)))),
        saveRow(),
      );
    } else if (item.kind === "cards") {
      fill(editBox, ...(await cardsPage()));
    } else {
      fill(
        editBox,
        h("h2", {}, "Not editable here"),
        h("p", { class: "quiet" }, "These words are on the paper but not in a content file, and why."),
        h("ul", { class: "plan-list" }, NOT_EDITABLE.map((n) => h("li", {}, h("span", {}, n.what), h("span", { class: "entry-detail" }, ` ${n.why}`)))),
      );
    }
    said = null;
    schedulePreview();
  };

  const leave = async (anyway: boolean) => {
    if (!anyway && unsavedCount() > 0) {
      fill(
        leaving,
        h("p", {}, "Some changes aren't saved yet."),
        h("div", { class: "actions" }, button("Save them", () => void save().then(() => (unsavedCount() === 0 ? leave(true) : undefined)), { icon: Save }), button("Leave without them", () => void leave(true), { className: "button quiet" })),
      );
      return;
    }
    clearTimeout(previewTimer);
    previewRun++;
    remember(null);
    stopWatching();
    stopMarking();
    unsavedContent.clear();
    await client.devEndScratch().catch(() => undefined);
    scratchBanner(false, client, onBack);
    onBack();
  };
  const leaving = h("div", { class: "form-slot" });

  closeOthers();
  root.replaceChildren(
    h(
      "main",
      { class: "dev-wording" },
      h(
        "header",
        { class: "top" },
        h("h1", {}, "Wording editor"),
        h("nav", { class: "tools" }, button("Syntax help", () => (syntax.hidden = !syntax.hidden), { icon: CircleHelp, className: "button quiet" }), button("Back", () => void leave(false), { icon: ArrowLeft, className: "button quiet" })),
      ),
      leaving,
      problem.element,
      syntax,
      h("div", { class: "dev-wording-body" }, listBox, editBox, previewSide),
    ),
  );
  await select(item);
}

function contentTextSafe(path: string): string | null {
  try {
    return contentText(path);
  } catch {
    return null;
  }
}

const itemId = (item: Item) => (item.kind === "screen" ? item.screen.id : item.kind === "file" ? `file/${item.path}` : item.kind);

function itemFor(id: string | null, list: readonly Screen[]): Item {
  if (id?.startsWith("file/")) return { kind: "file", path: id.slice(5) };
  if (id === "cards") return { kind: "cards" };
  if (id === "fixed") return { kind: "fixed" };
  if (id === "unseen") return { kind: "unseen" };
  const screen = list.find((s) => s.id === id) ?? list[0]!;
  return { kind: "screen", screen };
}
