/**
 * Updates, only when asked: Settings ▸ Updates, and the store behind it
 * (`app/src/logic/updates.ts`, ADR-0034).
 *
 * The updater is a fake that logs every call, so the tests say not only what
 * Settings shows but that **nothing reached the update server without a
 * click**, and that **nothing was installed before what was typed was saved**.
 * The backup before the install, and the rule that a failed backup stops it,
 * are the shell's, tested in Rust (`src-tauri/src/updates.rs`, `backup.rs`);
 * here the fake answers as Rust does when that happens.
 *
 * The words are Noah's (ADR-0027): each is taken from the content file.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { UpdateStatus } from "../../app/src/data/types.ts";
import { copyFrom } from "../../app/src/logic/copy.ts";
import { canUpdate, createUpdates, updateLine, type UpdaterClient } from "../../app/src/logic/updates.ts";
import { drawUpdates } from "../../app/src/screens/settings.ts";

const t = copyFrom("interface/everyday.txt");

afterEach(() => document.body.replaceChildren());

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

/**
 * The shell's update state, faked as Rust behaves. `backupFails` is the data
 * that couldn't be copied aside: Rust then installs nothing and says
 * `failed: "backup"`. `calls` is every call, in order.
 */
function fakeUpdater({ finds = undefined as string | undefined, installable = true, checkFails = false, downloadFails = false, backupFails = false } = {}) {
  const calls: string[] = [];
  let status: UpdateStatus = { current: "0.1.0", state: "unchecked", installable };
  const set = (next: Partial<UpdateStatus>): UpdateStatus => (status = { current: "0.1.0", installable, ...next } as UpdateStatus);
  const client: UpdaterClient = {
    getUpdateStatus: async () => (calls.push("status"), status),
    updateCheck: async () => {
      calls.push("check");
      if (checkFails) return set({ state: "failed", failed: "check" });
      return finds === undefined ? set({ state: "up-to-date" }) : set({ state: "available", version: finds });
    },
    updateDownload: async () => {
      calls.push("download");
      return downloadFails ? set({ state: "failed", failed: "download", version: finds! }) : set({ state: "ready", version: finds! });
    },
    updateInstall: async () => {
      calls.push("install");
      if (backupFails) {
        set({ state: "failed", failed: "backup", version: finds! });
        throw new Error("The backup couldn't be made.");
      }
      set({ state: "installing", version: finds! });
    },
  };
  return { client, calls };
}

/** Settings' Updates section, drawn on its own with the fake. */
async function section(options: Parameters<typeof fakeUpdater>[0] = {}, saveFirst = async () => 0) {
  const fake = fakeUpdater(options);
  const element = document.createElement("section");
  document.body.append(element);
  drawUpdates(fake.client, element, async () => (fake.calls.push("save"), saveFirst()));
  await settle();
  const buttons = () => [...element.querySelectorAll<HTMLButtonElement>("button")];
  const line = () => element.querySelector("[role=status]")!.textContent;
  const version = () => element.querySelector(".update-version")!.textContent;
  return { ...fake, element, buttons, line, version };
}

describe("Settings ▸ Updates", () => {
  it("shows this copy's version and goes nowhere until asked", async () => {
    const { calls, buttons, line, version, element } = await section({ finds: "0.2.0" });
    expect(element.querySelector("h3")!.textContent).toBe(t("settings.updates"));
    expect(line()).toBe(t("settings.update-unchecked"));
    // The version, beside the words and apart from them: the shell's, not one written in.
    expect(version()).toBe(t("settings.update-version", { version: "0.1.0" }));
    // Reading the shell's state only: no check, no download, no install.
    expect(calls).toEqual(["status"]);
    // One button, an icon with its words for a screen reader and a hover, no label.
    expect(buttons()).toHaveLength(1);
    expect(buttons()[0]!.getAttribute("aria-label")).toBe(t("settings.update-check"));
    expect(buttons()[0]!.title).toBe(t("settings.update-check"));
    expect(buttons()[0]!.textContent).toBe("");
    expect(buttons()[0]!.querySelector("svg")).not.toBeNull();
  });

  it("checks when asked, and says when this is the newest", async () => {
    const { calls, buttons, line, version } = await section();
    buttons()[0]!.click();
    await settle();
    expect(calls).toEqual(["status", "check"]);
    expect(line()).toBe(t("settings.update-none"));
    expect(version()).toBe(t("settings.update-version", { version: "0.1.0" }));
    expect(buttons()).toHaveLength(1);
  });

  it("says so quietly when it couldn't check", async () => {
    const { buttons, line } = await section({ checkFails: true });
    buttons()[0]!.click();
    await settle();
    expect(line()).toBe(t("settings.update-offline"));
    expect(buttons()).toHaveLength(1);
  });

  it("offers a newer version as a second icon button, then saves, then installs", async () => {
    const { calls, buttons, line } = await section({ finds: "0.2.0" });
    buttons()[0]!.click();
    await settle();
    expect(line()).toBe(t("settings.update-available", { version: "0.2.0" }));
    const install = buttons()[1]!;
    expect(install.getAttribute("aria-label")).toBe(t("settings.update-install", { version: "0.2.0" }));
    expect(install.textContent).toBe("");
    install.click();
    await settle();
    // Downloaded, then everything typed saved, and only then the install (which backs up first, in Rust).
    expect(calls.filter((c) => c !== "status")).toEqual(["check", "download", "save", "install"]);
    expect(line()).toBe(t("settings.update-installing"));
  });

  it("installs nothing when something typed couldn't be saved", async () => {
    const { calls, buttons, line } = await section({ finds: "0.2.0" }, async () => 1);
    buttons()[0]!.click();
    await settle();
    buttons()[1]!.click();
    await settle();
    expect(calls).not.toContain("install");
    expect(line()).toBe(t("settings.update-save-failed"));
    // It can be tried again.
    expect(buttons()).toHaveLength(2);
  });

  it("says nothing was installed when the data couldn't be backed up, and can try again without fetching", async () => {
    const { calls, buttons, line } = await section({ finds: "0.2.0", backupFails: true });
    buttons()[0]!.click();
    await settle();
    buttons()[1]!.click();
    await settle();
    expect(line()).toBe(t("settings.update-backup-failed"));
    expect(buttons()).toHaveLength(2);
    calls.length = 0;
    buttons()[1]!.click();
    await settle();
    expect(calls.filter((c) => c !== "status")).toEqual(["download", "save", "install"]);
  });

  it("says a failed download quietly and offers it again", async () => {
    const { buttons, line } = await section({ finds: "0.2.0", downloadFails: true });
    buttons()[0]!.click();
    await settle();
    buttons()[1]!.click();
    await settle();
    expect(line()).toBe(t("settings.update-download-failed"));
    expect(buttons()).toHaveLength(2);
  });

  it("never offers to install on a copy that can't replace itself (a .deb, or a dev build)", async () => {
    const { calls, buttons, line } = await section({ finds: "0.2.0", installable: false });
    buttons()[0]!.click();
    await settle();
    expect(line()).toBe(t("settings.update-by-hand", { version: "0.2.0" }));
    expect(buttons()).toHaveLength(1);
    expect(calls).not.toContain("download");
  });
});

describe("the update store", () => {
  it("makes no call at all until refreshed, and refreshing only reads", async () => {
    const { client, calls } = fakeUpdater({ finds: "0.2.0" });
    const updates = createUpdates({ client, saveFirst: async () => 0 });
    await settle();
    expect(calls).toEqual([]);
    expect(updateLine(updates.view())).toBe("");
    await updates.refresh();
    expect(calls).toEqual(["status"]);
  });

  it("refuses install before a check has found anything", async () => {
    const { client, calls } = fakeUpdater({ finds: "0.2.0" });
    const updates = createUpdates({ client, saveFirst: async () => 0 });
    await updates.refresh();
    expect(canUpdate(updates.view())).toBe(false);
    await updates.update();
    expect(calls).toEqual(["status"]);
  });

  it("shows the download's progress while it runs", async () => {
    let finish: (status: UpdateStatus) => void = () => {};
    let percent = 0;
    const client: UpdaterClient = {
      getUpdateStatus: async () => ({ current: "0.1.0", state: "downloading", version: "0.2.0", percent: (percent += 20), installable: true }),
      updateCheck: async () => ({ current: "0.1.0", state: "available", version: "0.2.0", installable: true }),
      updateDownload: () => new Promise((resolve) => (finish = resolve)),
      updateInstall: async () => {},
    };
    const updates = createUpdates({ client, saveFirst: async () => 0, pollEvery: 5 });
    await updates.check();
    const running = updates.update();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const shown = updates.view().status!;
    expect(shown.state).toBe("downloading");
    expect(updateLine(updates.view())).toBe(t("settings.update-downloading-percent", { percent: shown.percent! }));
    finish({ current: "0.1.0", state: "failed", failed: "download", version: "0.2.0", installable: true });
    await running;
    expect(updateLine(updates.view())).toBe(t("settings.update-download-failed"));
  });
});
