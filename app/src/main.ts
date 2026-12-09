/**
 * Waystone's window.
 *
 * A placeholder only: the dashboard, onboarding, meetings and reports are still
 * being designed, so nothing here is a design for them. The cairn is three
 * stones, the largest at the bottom: each meeting lays a stone (ADR-0002).
 */
import { createElement, Stone } from "lucide";
import "./style/tokens.css";
import "./style/app.css";

const root = document.querySelector<HTMLDivElement>("#app");
if (root) {
  const cairn = document.createElement("div");
  cairn.className = "cairn";
  cairn.setAttribute("aria-hidden", "true");
  for (const size of ["small", "medium", "large"]) {
    const stone = createElement(Stone);
    stone.classList.add("stone", `stone-${size}`);
    cairn.append(stone);
  }

  const name = document.createElement("h1");
  name.className = "name";
  name.textContent = "Waystone";

  root.replaceChildren(cairn, name);
}
