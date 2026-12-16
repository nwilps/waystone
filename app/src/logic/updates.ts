/**
 * Updates, **only when asked** (Settings ▸ Updates, ADR-0034), modelled on
 * Write-ist's.
 *
 * Waystone never contacts the update server on its own. Nothing here runs at
 * launch, on a timer or in the background; making the store calls nothing at
 * all. The one state is in Rust (`src-tauri/src/updates.rs`), reached through
 * the client's update commands, so the webview is given none of the updater
 * plugin's permissions. `getUpdateStatus` only reads that state; only `check`
 * and `update` below go online, and only from a click.
 *
 * Installing saves what is being typed first (`saving.ts`), then the shell
 * backs the data up and installs only if the backup was made.
 */
import type { UpdateStatus } from "../data/types.ts";
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/everyday.txt");

/** The updater, as the store reaches it: the data client, or a fake in the tests. */
export interface UpdaterClient {
  /** Reads only; never goes online. */
  readonly getUpdateStatus: () => Promise<UpdateStatus>;
  readonly updateCheck: () => Promise<UpdateStatus>;
  /** Fetch the update found, unless it is already fetched. */
  readonly updateDownload: () => Promise<UpdateStatus>;
  /** Back the data up, install what was fetched and restart into it. Does not come back when it works. */
  readonly updateInstall: () => Promise<void>;
}

/** The state as Settings draws it: Rust's, and the one step that is the webview's own. */
export interface UpdatesView {
  /** None until the first read comes back. */
  readonly status: UpdateStatus | undefined;
  /** What is being typed is being saved before the install. */
  readonly saving: boolean;
  /** Something typed could not be saved, so nothing was installed. */
  readonly unsaved: boolean;
}

export interface Updates {
  readonly view: () => UpdatesView;
  /** Hear every change. Answers how to stop. */
  readonly listen: (heard: () => void) => () => void;
  /** Read where things stand. Never goes online. */
  readonly refresh: () => Promise<void>;
  /** Check for updates. */
  readonly check: () => Promise<void>;
  /** Install: fetch if needed, save what is typed, then the shell backs up, installs and restarts. */
  readonly update: () => Promise<void>;
}

export interface UpdatesOptions {
  readonly client: UpdaterClient;
  /** Save everything still being typed. Resolves to how many saves failed; nothing is installed unless none did. */
  readonly saveFirst: () => Promise<number>;
  /** How often the download's progress is read, in milliseconds. */
  readonly pollEvery?: number;
}

/** Whether install can be used now. */
export function canUpdate(view: UpdatesView): boolean {
  const status = view.status;
  if (status === undefined || !status.installable || view.saving || status.version === undefined) return false;
  return status.state === "available" || status.state === "ready" || status.state === "failed";
}

/** Whether check can be used now: not while something is already running. */
export function canCheck(view: UpdatesView): boolean {
  const state = view.status?.state;
  return !view.saving && state !== "checking" && state !== "downloading" && state !== "installing";
}

export function createUpdates(options: UpdatesOptions): Updates {
  let view: UpdatesView = { status: undefined, saving: false, unsaved: false };
  const listeners = new Set<() => void>();
  const stateNow = (): UpdateStatus["state"] | undefined => view.status?.state;
  const set = (next: Partial<UpdatesView>): void => {
    view = { ...view, ...next };
    for (const heard of listeners) heard();
  };
  /** Ask Rust; a refusal is said as the state Rust is in after it. */
  const ask = async (step: () => Promise<UpdateStatus>): Promise<void> => {
    try {
      set({ status: await step() });
    } catch {
      set({ status: await options.client.getUpdateStatus().catch(() => view.status) });
    }
  };

  return {
    view: () => view,
    listen: (heard) => {
      listeners.add(heard);
      return () => void listeners.delete(heard);
    },
    refresh: () => ask(options.client.getUpdateStatus),
    check: async () => {
      if (!canCheck(view)) return;
      set({ unsaved: false, ...(view.status === undefined ? {} : { status: { ...view.status, state: "checking" } }) });
      await ask(options.client.updateCheck);
    },
    update: async () => {
      if (!canUpdate(view)) return;
      set({ unsaved: false });
      if (view.status?.state !== "ready") {
        // Progress is read while the download runs; the download answers when it is done.
        let fetching = true;
        const reading = setInterval(
          () =>
            void options.client.getUpdateStatus().then(
              (status) => {
                if (fetching && status.state === "downloading") set({ status });
              },
              () => {},
            ),
          options.pollEvery ?? 250,
        );
        set({ status: { ...view.status!, state: "downloading" } });
        try {
          await ask(options.client.updateDownload);
        } finally {
          fetching = false;
          clearInterval(reading);
        }
        // Read again: the download has changed it.
        if (stateNow() !== "ready") return;
      }
      set({ saving: true });
      const failed = await options.saveFirst().catch(() => 1);
      if (failed > 0) {
        set({ saving: false, unsaved: true });
        return;
      }
      set({ saving: false, status: { ...view.status!, state: "installing" } });
      try {
        await options.client.updateInstall();
      } catch {
        // The backup or the install stopped: Rust says which.
        await ask(options.client.getUpdateStatus);
      }
    },
  };
}

/** The line beside the buttons: this copy's version until someone checks, then what was found. */
export function updateLine(view: UpdatesView): string {
  const status = view.status;
  if (status === undefined) return "";
  if (view.unsaved) return t("settings.update-save-failed");
  if (view.saving) return t("settings.update-installing");
  const version = status.version ?? "";
  switch (status.state) {
    case "unchecked":
      return t("settings.update-current", { version: status.current });
    case "checking":
      return t("settings.update-checking");
    case "up-to-date":
      return t("settings.update-none", { version: status.current });
    case "downloading":
      return status.percent === undefined ? t("settings.update-downloading") : t("settings.update-downloading-percent", { percent: status.percent });
    case "installing":
      return t("settings.update-installing");
    case "failed":
      if (status.failed === "check" && status.version === undefined) return t("settings.update-offline");
      if (status.failed === "download") return t("settings.update-download-failed");
      if (status.failed === "backup") return t("settings.update-backup-failed");
      if (status.failed === "install") return t("settings.update-install-failed");
      break;
  }
  if (!status.installable) return t("settings.update-by-hand", { version });
  return t("settings.update-available", { version });
}
