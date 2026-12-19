/**
 * Waystone's window: always the dashboard (ADR-0015). Before the first
 * meeting is finished, the dashboard is where it starts (ADR-0012).
 */
import { getCurrentWindow } from "@tauri-apps/api/window";
import { createClient } from "./data/client.ts";
import { saveBeforeClosing } from "./logic/saving.ts";
import { renderDashboard } from "./screens/dashboard.ts";
import { suppressSystemMenu } from "./ui/context-menu.ts";
import { h } from "./ui/dom.ts";
import { startWindowSize } from "./ui/sizes.ts";
import { startTheme } from "./ui/theme.ts";
import "./style/tokens.css";
import "./style/app.css";

// Light or dark before anything is drawn, as it was last time.
startTheme();
// The window's size, for the layout's unit, before anything is drawn (ui/sizes.ts).
startWindowSize();

// No system right-click menu anywhere: Waystone offers its own where it has one (ADR-0038).
suppressSystemMenu(document);

// Closing the window first saves whatever is still being typed (ADR-0014).
if ("__TAURI_INTERNALS__" in window) void saveBeforeClosing(getCurrentWindow()).catch(() => undefined);

const root = document.querySelector<HTMLDivElement>("#app");

async function start(root: HTMLElement): Promise<void> {
  await renderDashboard(root, createClient());
}

if (root) {
  start(root).catch((error) => {
    // Outside the app's own window (a plain browser on the dev server) there
    // is no database to talk to.
    const inTauri = "__TAURI_INTERNALS__" in window;
    root.replaceChildren(
      h(
        "p",
        { class: "note" },
        inTauri ? `Waystone couldn't open your data: ${String(error)}` : "Waystone runs in its own window: start it with npm run app.",
      ),
    );
  });
}
