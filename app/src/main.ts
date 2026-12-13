/**
 * Waystone's window: always the dashboard (ADR-0015). Before the first
 * meeting is finished, the dashboard is where it starts (ADR-0012).
 */
import { createClient } from "./data/client.ts";
import { renderDashboard } from "./screens/dashboard.ts";
import { h } from "./ui/dom.ts";
import { startTheme } from "./ui/theme.ts";
import "./style/tokens.css";
import "./style/app.css";

// Light or dark before anything is drawn, as it was last time.
startTheme();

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
