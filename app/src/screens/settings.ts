/**
 * Settings (ADR-0015): your name and birthday, the faith and spirituality
 * preference (ADR-0021), your areas, goals and Signals,
 * where reports are written (ADR-0002), and the backups (ADR-0001, ADR-0014).
 *
 * Goals change here like anywhere: a dated new version, with a reason the
 * next report will show (ADR-0005). Nothing is deleted; a goal you stop
 * tracking is retired, with why.
 */
import { Archive, FolderOpen, RotateCcw } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { devSettingsSection } from "../dev/dev-menu.ts"; // DEV-TOOLS (ADR-0022): temporary.
import { backupWords } from "../logic/notices.ts";
import { openDialog } from "../ui/dialog.ts";
import { autosave, button, fill, h, note } from "../ui/dom.ts";
import { faithPicker } from "./faith-picker.ts";
import { planEditor } from "./plan-editor.ts";
import { preferenceIn } from "./questions.ts";

export function settingsDialog(client: Client, today: Day, onboarded: boolean, onChanged: () => void): void {
  const dialog = openDialog("Settings", onChanged);
  const you = h("section", { class: "settings-section" });
  const reports = h("section", { class: "settings-section" });
  const backups = h("section", { class: "settings-section" });
  // Areas, goals and Signals are first set up at the first meeting.
  const plan = onboarded
    ? planEditor({ client, today })
    : h("section", { class: "settings-section" }, h("h3", {}, "Areas, goals and Signals"), h("p", { class: "quiet" }, "None yet. You set them up at your first meeting."));
  dialog.body.append(you, plan, reports, backups);
  dialog.body.append(devSettingsSection(client)); // DEV-TOOLS (ADR-0022): temporary; empty outside dev mode.
  void drawYou(client, you);
  void drawReports(client, reports);
  void drawBackups(client, backups, today);
}

async function drawYou(client: Client, section: HTMLElement): Promise<void> {
  const profile = await client.getProfile();
  const problem = note();
  const name = h("input", { type: "text", "aria-label": "Name", value: profile.name ?? "" });
  const birthday = h("input", { type: "date", "aria-label": "Birthday", value: profile.birthday ?? "" });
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
  fill(section, h("h3", {}, "You"), h("label", { class: "field" }, "Name ", name), h("label", { class: "field" }, "Birthday ", birthday), faith, problem.element);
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
  const early = h("input", { type: "checkbox", "aria-label": "Let the next meeting start early", checked: settings.earlyMeetings });
  early.addEventListener("change", () => void client.setEarlyMeetings(early.checked).catch((e) => problem.say(String(e))));
  fill(
    section,
    h("h3", {}, "Reports and meetings"),
    h(
      "p",
      { class: "plan-item" },
      h("span", {}, settings.reportFolder ? `Reports are written to ${settings.reportFolder}` : "No folder chosen yet. Waystone keeps a copy of every report until you choose one."),
      button(settings.reportFolder ? "Change folder" : "Choose folder", () => void choose(), { icon: FolderOpen, className: "button quiet" }),
    ),
    h("label", { class: "field check" }, early, " Let the next meeting start early, for trying it out"),
    problem.element,
  );
}

async function drawBackups(client: Client, section: HTMLElement, today: Day): Promise<void> {
  const [list, failed] = await Promise.all([client.listBackups(), client.getBackupProblem()]);
  const problem = note();
  const backUp = button("Back up everything", async () => {
    try {
      const saved = await client.backUp(today);
      problem.say(saved ? `Saved to ${saved}` : null);
    } catch (error) {
      problem.say(String(error));
    }
  }, { icon: Archive, className: "button quiet" });
  const open = button("Open data folder", () => void client.openDataFolder().catch((e) => problem.say(String(e))), { icon: FolderOpen, className: "button quiet" });
  const kinds = { daily: "Daily copy", "before-update": "Before an update", "before-restore": "Before a restore" } as const;
  const confirm = h("div", { class: "form-slot" });
  const row = (fileName: string, kind: keyof typeof kinds, madeAt: string | null) =>
    h(
      "li",
      { class: "plan-item" },
      h("span", {}, kinds[kind], h("span", { class: "entry-detail" }, ` ${madeAt ? new Date(madeAt).toLocaleString() : fileName}`)),
      button("Restore", () =>
        confirm.replaceChildren(
          h(
            "div",
            { class: "goal-form" },
            h("p", {}, "Restore this copy? Everything entered since it was made will be replaced. The current data is copied aside first, so this can be undone."),
            h(
              "div",
              { class: "actions" },
              button("Cancel", () => confirm.replaceChildren(), { className: "button quiet" }),
              button("Restore", async () => {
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
    h("h3", {}, "Backups"),
    failed ? h("p", { class: "quiet backup-problem", role: "status" }, backupWords(failed)) : null,
    h("div", { class: "actions" }, backUp, open),
    list.length === 0 ? h("p", { class: "quiet" }, "No copies yet. One is made each day you open Waystone.") : h("ul", { class: "plan-list" }, list.map((b) => row(b.fileName, b.kind, b.madeAt))),
    confirm,
    problem.element,
  );
}
