/**
 * Settings (ADR-0015), as an app's settings window: its sections down the
 * left, the one picked on the right. Every setting is a row, its name on
 * the left and what sets it on the right (ui/setting-row.ts, ADR-0036).
 * General holds light or dark (docs/design/visual-pass.md), then your name,
 * birthday and the faith and spirituality preference (ADR-0021); then your
 * areas, your goals with their tasks, your Signals, and your memories by
 * year (ADR-0038); where reports are
 * written (ADR-0002), with the backups folded under it (ADR-0001,
 * ADR-0014); and, apart at the foot of the list, updates, checked for only
 * when asked (ADR-0034).
 *
 * Goals change here like anywhere: a new version from today, with a reason
 * the next report will show (ADR-0005). Nothing is deleted; a goal you stop
 * tracking is retired, with why.
 */
import { Activity, Archive, ChevronRight, Download, FileText, FolderOpen, LayoutGrid, RefreshCw, RotateCcw, Sparkles, Target, UserRound, Wrench, type IconNode } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { devSettingsSection } from "../dev/dev-menu.ts"; // DEV-TOOLS (ADR-0022): temporary.
import { parseBirthDate } from "../logic/birth-date.ts";
import { copyFrom } from "../logic/copy.ts";
import { FAITH_CHOICES, GENERAL, traditionName, type Faith, type FaithPreference } from "../logic/faith.ts";
import { backupWords } from "../logic/notices.ts";
import { saveEverything } from "../logic/saving.ts";
import { canCheck, canUpdate, createUpdates, updateLine, type UpdaterClient } from "../logic/updates.ts";
import { APPEARANCES, appearanceOf, type Appearance } from "../logic/theme.ts";
import { dateBoxes } from "../ui/date-boxes.ts";
import { openDialog } from "../ui/dialog.ts";
import { autosave, button, fill, h, icon, note } from "../ui/dom.ts";
import { dropdown } from "../ui/dropdown.ts";
import { segmented } from "../ui/inputs.ts";
import { settingGroup, settingRow } from "../ui/setting-row.ts";
import { scrollChevrons } from "../ui/scroll-chevrons.ts";
import { applyAppearance } from "../ui/theme.ts";
import { memoriesSettings } from "./memories.ts";
import { planEditor, type PlanPart } from "./plan-editor.ts";
import { preferenceIn, TRADITIONS } from "./questions.ts";

const t = copyFrom("interface/everyday.txt");

interface Page {
  readonly label: string;
  readonly icon: IconNode;
  readonly section: HTMLElement;
}

export function settingsDialog(client: Client, today: Day, onboarded: boolean, onChanged: () => void): void {
  const dialog = openDialog(t("settings.title"), onChanged, { className: "settings-dialog" });
  const section = () => h("section", { class: "settings-section" });
  const general = section();
  const reports = section();
  const updates = section();
  // Areas, goals and Signals are first set up at the first meeting.
  const plan = (show: PlanPart, heading: string) =>
    onboarded ? planEditor({ client, today, part: { show, heading } }) : h("section", { class: "settings-section" }, h("h3", {}, heading), h("p", { class: "quiet" }, t("settings.plan-none")));
  const pages: Page[] = [
    { label: t("settings.general"), icon: UserRound, section: general },
    { label: t("settings.areas"), icon: LayoutGrid, section: plan("areas", t("settings.areas")) },
    { label: t("settings.goals"), icon: Target, section: plan("goals", t("settings.goals")) },
    { label: t("settings.signals"), icon: Activity, section: plan("signals", t("settings.signals")) },
    { label: t("settings.memories"), icon: Sparkles, section: memoriesSettings(client, today, t("settings.memories")) },
    { label: t("settings.reports"), icon: FileText, section: reports },
  ];
  const updatesPage: Page = { label: t("settings.updates"), icon: RefreshCw, section: updates };

  const pane = h("div", { class: "settings-pane" });
  const items = new Map<Page, HTMLButtonElement>();
  const pick = (page: Page) => {
    for (const [p, item] of items) {
      item.setAttribute("aria-current", String(p === page));
      p.section.hidden = p !== page;
    }
    pane.scrollTop = 0;
  };
  const item = (page: Page) => {
    const element = h("button", { type: "button", class: "settings-nav-item", onclick: () => pick(page) }, icon(page.icon), h("span", {}, page.label));
    items.set(page, element);
    return element;
  };
  const list = h("div", { class: "settings-nav-list" }, pages.map(item));
  // DEV-TOOLS (ADR-0022): temporary; its own section, listed only once the dev tools say they are on.
  const dev: Page = {
    label: "Dev",
    icon: Wrench,
    section: devSettingsSection(client, today, dialog.close, () => {
      list.append(item(dev));
      dev.section.hidden = true;
    }),
  };
  dev.section.hidden = true;
  const nav = h("nav", { class: "settings-nav", "aria-label": t("settings.title") }, list, h("div", { class: "settings-nav-foot" }, item(updatesPage)));
  pane.append(...pages.map((p) => p.section), dev.section, updates);
  dialog.body.append(h("div", { class: "settings-layout" }, nav, pane));
  scrollChevrons(pane, "outside");
  pick(pages[0]!);

  void drawGeneral(client, general, today);
  void drawReports(client, reports, today);
  drawUpdates(client, updates);
}

/**
 * Light or dark, then name, birthday and the faith preference: each kept as
 * soon as it is set. The birthday is typed in the onboarding's three boxes,
 * and kept once it is a whole, real date.
 */
async function drawGeneral(client: Client, section: HTMLElement, today: Day): Promise<void> {
  const [profile, settings] = await Promise.all([client.getProfile(), client.getSettings()]);
  const problem = note();
  const name = h("input", { type: "text", class: "setting-field setting-field-name", "aria-label": t("settings.name"), value: profile.name ?? "" });
  const birthday = dateBoxes(t("settings.birthday"), profile.birthday, () => {
    const parsed = born();
    if (birthday.whole() && "problem" in parsed) return problem.say(parsed.problem);
    problem.say(null);
    save.change(undefined);
  });
  const born = () => parseBirthDate(...birthday.parts(), today);
  const save = autosave(async () => {
    const parsed = born();
    if (!name.value.trim() || "problem" in parsed) return;
    try {
      await client.setProfile(name.value, parsed.day);
      problem.say(null);
    } catch (error) {
      problem.say(String(error));
    }
  });
  name.addEventListener("input", () => save.change(undefined));
  for (const element of [name, birthday.element]) element.addEventListener("focusout", () => void save.flush());
  fill(
    section,
    h("h3", {}, t("settings.general")),
    settingGroup(t("settings.appearance"), settingRow(t("settings.theme"), appearance(client, appearanceOf(settings.appearance), problem))),
    settingGroup(
      t("settings.about-you"),
      settingRow(t("settings.name"), name, { field: true }),
      settingRow(t("settings.birthday"), birthday.element),
      ...faithRows(client, profile.faith === null ? null : preferenceIn(profile), problem),
    ),
    problem.element,
  );
}

/**
 * The faith preference (ADR-0021) in two rows: its three choices in a row,
 * and, with faith, the tradition from a dropdown. The onboarding asks the
 * same in full (faith-picker.ts).
 */
function faithRows(client: Client, start: FaithPreference | null, problem: ReturnType<typeof note>): HTMLElement[] {
  let preference = start;
  const keep = (next: FaithPreference) => {
    preference = next;
    tradition.hidden = !(next.faith === "faith" && TRADITIONS.length > 0);
    void client.setFaith(next.faith, next.tradition).then(() => problem.say(null), (e) => problem.say(String(e)));
  };
  const words: Readonly<Record<Faith, string>> = { none: t("settings.faith-none"), spiritual: t("settings.faith-spiritual"), faith: t("settings.faith-faith") };
  const faith = segmented(t("settings.faith"), FAITH_CHOICES.map((c) => ({ value: c.value, text: words[c.value] })), start?.faith, (picked) => {
    if (preference?.faith !== picked) keep({ faith: picked, tradition: null });
  });
  const pick = h(
    "select",
    { "aria-label": t("settings.tradition") },
    [GENERAL, ...TRADITIONS].map((value) => h("option", { value, selected: value === (start?.tradition ?? GENERAL) }, value === GENERAL ? t("settings.tradition-general") : traditionName(value))),
  );
  pick.addEventListener("change", () => keep({ faith: "faith", tradition: pick.value === GENERAL ? null : pick.value }));
  const tradition = settingRow(t("settings.tradition"), dropdown(pick));
  tradition.hidden = !(start?.faith === "faith" && TRADITIONS.length > 0);
  return [settingRow(t("settings.faith"), faith), tradition];
}

/** System, Light or Dark: shown as soon as it is picked, and kept. */
function appearance(client: Client, start: Appearance, problem: ReturnType<typeof note>): HTMLElement {
  let current = start;
  const words: Readonly<Record<Appearance, string>> = { system: t("settings.appearance-system"), light: t("settings.appearance-light"), dark: t("settings.appearance-dark") };
  const choices = APPEARANCES.map((appearance) => {
    const choice = button(words[appearance], async () => {
      const before = current;
      current = appearance;
      show();
      applyAppearance(appearance);
      try {
        await client.setAppearance(appearance);
        problem.say(null);
      } catch (error) {
        current = before;
        show();
        applyAppearance(before);
        problem.say(String(error));
      }
    }, { className: "segment" });
    choice.dataset.appearance = appearance;
    return choice;
  });
  const show = () => choices.forEach((choice) => choice.setAttribute("aria-pressed", String(choice.dataset.appearance === current)));
  show();
  return h("div", { class: "segmented appearance", role: "group", "aria-label": t("settings.theme") }, choices);
}

/** Where reports are written, its folder dimmed under it; the backups folded away beneath. */
async function drawReports(client: Client, section: HTMLElement, today: Day): Promise<void> {
  const settings = await client.getSettings();
  const problem = note();
  const choose = async () => {
    try {
      await client.chooseReportFolder();
      problem.say(null);
      await drawReports(client, section, today);
    } catch (error) {
      problem.say(String(error));
    }
  };
  const folder = settings.reportFolder;
  fill(
    section,
    h("h3", {}, t("settings.reports")),
    settingGroup(
      null,
      settingRow(
        t("settings.report-folder"),
        button(folder ? t("settings.change-folder") : t("settings.choose-folder"), () => void choose(), { icon: FolderOpen, iconOnly: true, className: "icon-button" }),
        { detail: folder ?? t("settings.no-report-folder") },
      ),
    ),
    problem.element,
    backupsFold(client, today),
  );
}

/** The backups, folded until asked for. */
function backupsFold(client: Client, today: Day): HTMLElement {
  const inside = h("div", { class: "settings-fold-body" });
  void drawBackups(client, inside, today);
  return h("details", { class: "settings-fold" }, h("summary", {}, icon(ChevronRight, "icon settings-fold-chevron"), h("span", {}, t("settings.backups"))), inside);
}

async function drawBackups(client: Client, section: HTMLElement, today: Day): Promise<void> {
  const [list, failed] = await Promise.all([client.listBackups(), client.getBackupProblem()]);
  const problem = note();
  const backUp = button(t("settings.back-up"), async () => {
    try {
      const saved = await client.backUp(today);
      problem.say(saved ? t("settings.saved-to", { path: saved }) : null);
    } catch (error) {
      problem.say(String(error));
    }
  }, { icon: Archive, iconOnly: true, className: "icon-button" });
  const open = button(t("settings.open-data-folder"), () => void client.openDataFolder().catch((e) => problem.say(String(e))), { icon: FolderOpen, iconOnly: true, className: "icon-button" });
  const kinds = { daily: t("settings.backup-daily"), "before-update": t("settings.backup-before-update"), "before-restore": t("settings.backup-before-restore") } as const;
  const confirm = h("div", { class: "form-slot" });
  const row = (fileName: string, kind: keyof typeof kinds, madeAt: string | null) => {
    const when = madeAt ? new Date(madeAt).toLocaleString() : fileName;
    return settingRow(
      kinds[kind],
      button(t("settings.restore-copy", { when }), () =>
        confirm.replaceChildren(
          h(
            "div",
            { class: "goal-form" },
            h("p", {}, t("settings.restore-confirm")),
            h(
              "div",
              { class: "actions" },
              button(t("settings.cancel"), () => confirm.replaceChildren(), { className: "button quiet" }),
              button(t("settings.restore"), async () => {
                try {
                  await client.restoreBackup(fileName);
                  location.reload();
                } catch (error) {
                  problem.say(String(error));
                }
              }, { icon: RotateCcw }),
            ),
          ),
        ),
      { icon: RotateCcw, iconOnly: true, className: "icon-button" }),
      { detail: when },
    );
  };
  fill(
    section,
    failed ? h("p", { class: "quiet backup-problem", role: "status" }, backupWords(failed)) : null,
    settingGroup(null, settingRow(t("settings.back-up"), backUp), settingRow(t("settings.data-folder"), open)),
    list.length === 0 ? h("p", { class: "quiet" }, t("settings.no-backups")) : settingGroup(null, ...list.map((b) => row(b.fileName, b.kind, b.madeAt))),
    confirm,
    problem.element,
  );
}

/**
 * This copy's version, dimmed beside what Waystone says about updates, and
 * two icon buttons: check for updates, and, once one is found, install it.
 * Nothing goes online until the first is pressed.
 */
export function drawUpdates(client: UpdaterClient, section: HTMLElement, saveFirst: () => Promise<number> = saveEverything): void {
  const updates = createUpdates({ client, saveFirst });
  const line = h("span", { class: "update-line", role: "status" });
  const version = h("span", { class: "update-version" });
  const check = button(t("settings.update-check"), () => void updates.check(), { icon: RefreshCw, iconOnly: true, className: "icon-button update-check" });
  const slot = h("span", { class: "update-install" });
  const draw = () => {
    const view = updates.view();
    line.textContent = updateLine(view);
    version.textContent = view.status ? t("settings.update-version", { version: view.status.current }) : "";
    check.disabled = !canCheck(view);
    check.classList.toggle("is-busy", view.status?.state === "checking");
    const next = view.status?.version;
    slot.replaceChildren(
      canUpdate(view) && next !== undefined
        ? button(t("settings.update-install", { version: next }), () => void updates.update(), { icon: Download, iconOnly: true, className: "icon-button" })
        : "",
    );
  };
  const stop = updates.listen(() => (section.isConnected ? draw() : stop()));
  fill(section, h("h3", {}, t("settings.updates")), h("div", { class: "update-card" }, h("p", { class: "update-status" }, line, version), h("span", { class: "actions" }, check, slot)));
  void updates.refresh();
}
