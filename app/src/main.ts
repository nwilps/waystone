/**
 * Waystone's window: the onboarding until the first meeting is finished
 * (ADR-0012), then the dashboard (ADR-0015).
 */
import { createClient } from "./data/client.ts";
import { renderDashboard } from "./screens/dashboard.ts";
import { renderOnboarding } from "./screens/onboarding.ts";
import { h } from "./ui/dom.ts";
import "./style/tokens.css";
import "./style/app.css";

const root = document.querySelector<HTMLDivElement>("#app");

async function start(root: HTMLElement): Promise<void> {
  const client = createClient();
  const onboarding = await client.getOnboarding();
  if (onboarding.meeting?.finishedAt) await renderDashboard(root, client);
  else await renderOnboarding(root, client, () => void renderDashboard(root, client));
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
