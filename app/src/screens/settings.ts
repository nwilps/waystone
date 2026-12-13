/**
 * Settings (ADR-0015): your name and birthday, the faith and spirituality
 * preference (ADR-0021), light or dark (docs/design/visual-pass.md), your areas, goals and Signals,
 * where reports are written (ADR-0002), the backups (ADR-0001, ADR-0014), and
 * previewing another date (ADR-0031), temporary.
 *
 * Goals change here like anywhere: a dated new version, with a reason the
 * next report will show (ADR-0005). Nothing is deleted; a goal you stop
 * tracking is retired, with why.
 */
import { Archive, Eye, FolderOpen, RotateCcw, Undo2 } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { devSettingsSection } from "../dev/dev-menu.ts"; // DEV-TOOLS (ADR-0022): temporary.
import { copyFrom } from "../logic/copy.ts";
import { backupWords } from "../logic/notices.ts";
import { APPEARANCES, appearanceOf, type Appearance } from "../logic/theme.ts";
import { isPreviewing, previewDate, setPreviewDate } from "../logic/today.ts";
import { openDialog } from "../ui/dialog.ts";
import { autosave, button, fill, h, note } from "../ui/dom.ts";
import { applyAppearance } from "../ui/theme.ts";
import { faithPicker } from "./faith-picker.ts";
import { planEditor } from "./plan-editor.ts";
import { preferenceIn } from "./questions.ts";

const t = copyFrom("interface/everyday.txt");

export function settingsDialog(client: Client, today: Day, onboarded: boolean, onChanged: () => void): void {
  const dialog = openDialog(t("settings.title"), onChanged);
  const you = h("section", { class: "settings-section" });
  const looks = h("section", { class: "settings-section" });
  const reports = h("section", { class: "settings-section" });
  const backups = h("section", { class: "settings-section" });
  // Areas, goals and Signals are first set up at the first meeting.
  const plan = onboarded
    ? planEditor({ client, today })
    : h("section", { class: "settings-section" }, h("h3", {}, t("settings.plan")), h("p", { class: "quiet" }, t("settings.plan-none")));
  dialog.body.append(you, looks, plan, reports, backups, previewSection(today, dialog.close));
  dialog.body.append(devSettingsSection(client)); // DEV-TOOLS (ADR-0022): temporary; empty outside dev mode.
  void drawYou(client, you);
  void drawAppearance(client, looks);
  void drawReports(client, reports);
  void drawBackups(client, backups, today);
}

async function drawYou(client: Client, section: HTMLElement): Promise<void> {
  const profile = await client.getProfile();
  const problem = note();
  const name = h("input", { type: "text", "aria-label": t("settings.name"), value: profile.name ?? "" });
  const birthday = h("input", { type: "date", "aria-label": t("settings.birthday"), value: profile.birthday ?? "" });
  const save = autosave(async () => {
    if (!name.value.trim() || !birthday.value) return;
    try {
      await client.setProfile(name.value, birthday.value);
      problem.say(null);
    } catch (error) {
      problem.say(String(error));
    }
  });
  for (const input of [name, birthday]) {
    input.addEventListener("input", () => save.change(undefined));
    input.addEventListener("blur", () => void save.flush());
  }
  // Saved as soon as it is picked; the next questions follow it.
  const faith = faithPicker(profile.faith === null ? null : preferenceIn(profile), (picked) =>
    void client.setFaith(picked.faith, picked.tradition).then(() => problem.say(null), (e) => problem.say(String(e))),
  );
  fill(section, h("h3", {}, t("settings.you")), h("label", { class: "field" }, t("settings.name") + " ", name), h("label", { class: "field" }, t("settings.birthday") + " ", birthday), faith, problem.element);
}

/** System, Light or Dark: shown as soon as it is picked, and kept. */
async function drawAppearance(client: Client, section: HTMLElement): Promise<void> {
  let current = appearanceOf((await client.getSettings()).appearance);
  const problem = note();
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
  fill(section, h("h3", {}, t("settings.appearance")), h("div", { class: "segmented appearance", role: "group", "aria-label": t("settings.appearance") }, choices), problem.element);
}

async function drawReports(client: Client, section: HTMLElement): Promise<void> {
  const settings = await client.getSettings();
  const problem = note();
  const choose = async () => {
    try {
      await client.chooseReportFolder();
      problem.say(null);
      await drawReports(client, section);
    } catch (error) {
      problem.say(String(error));
    }
  };
  const early = h("input", { type: "checkbox", "aria-label": t("settings.early-label"), checked: settings.earlyMeetings });
  early.addEventListener("change", () => void client.setEarlyMeetings(early.checked).catch((e) => problem.say(String(e))));
  fill(
    section,
    h("h3", {}, t("settings.reports")),
    h(
      "p",
      { class: "plan-item" },
      h("span", {}, settings.reportFolder ? t("settings.report-folder", { folder: settings.reportFolder }) : t("settings.no-report-folder")),
      button(settings.reportFolder ? t("settings.change-folder") : t("settings.choose-folder"), () => void choose(), { icon: FolderOpen, className: "button quiet" }),
    ),
    h("label", { class: "field check" }, early, " " + t("settings.early")),
    problem.element,
  );
}

/**
 * Preview a date (ADR-0031): Waystone acts as if today were the day picked,
 * until Back to today or until it is closed. Held in memory only. Closing
 * Settings draws the dashboard again on that day.
 */
function previewSection(today: Day, close: () => void): HTMLElement {
  const day = h("input", { type: "date", "aria-label": t("settings.preview-label"), value: previewDate() ?? today });
  const show = button(t("settings.preview-show"), () => {
    if (!day.value) return;
    setPreviewDate(day.value);
    close();
  }, { icon: Eye, className: "button quiet" });
  const back = isPreviewing()
    ? button(t("preview.back-to-today"), () => {
        setPreviewDate(null);
        close();
      }, { icon: Undo2, className: "button quiet" })
    : null;
  return h("section", { class: "settings-section preview-section" }, h("h3", {}, t("settings.preview")), h("div", { class: "actions" }, day, show, back));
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
  }, { icon: Archive, className: "button quiet" });
  const open = button(t("settings.open-data-folder"), () => void client.openDataFolder().catch((e) => problem.say(String(e))), { icon: FolderOpen, className: "button quiet" });
  const kinds = { daily: t("settings.backup-daily"), "before-update": t("settings.backup-before-update"), "before-restore": t("settings.backup-before-restore") } as const;
  const confirm = h("div", { class: "form-slot" });
  const row = (fileName: string, kind: keyof typeof kinds, madeAt: string | null) =>
    h(
      "li",
      { class: "plan-item" },
      h("span", {}, kinds[kind], h("span", { class: "entry-detail" }, ` ${madeAt ? new Date(madeAt).toLocaleString() : fileName}`)),
      button(t("settings.restore"), () =>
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
      { icon: RotateCcw, className: "button quiet" }),
    );
  fill(
    section,
    h("h3", {}, t("settings.backups")),
    failed ? h("p", { class: "quiet backup-problem", role: "status" }, backupWords(failed)) : null,
    h("div", { class: "actions" }, backUp, open),
    list.length === 0 ? h("p", { class: "quiet" }, t("settings.no-backups")) : h("ul", { class: "plan-list" }, list.map((b) => row(b.fileName, b.kind, b.madeAt))),
    confirm,
    problem.element,
  );
}
