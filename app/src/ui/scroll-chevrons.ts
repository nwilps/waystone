/**
 * Small chevrons on a box that scrolls (ADR-0033, borrowed from Write-ist's
 * `scroll-window.ts`): up at its top while words have scrolled off it, down
 * at its bottom while words wait under it, neither when everything fits.
 * Waystone draws no scroll bars (app.css), so these are what say there is
 * more. Which one shows is decided in `logic/scroll-chevrons.ts`.
 *
 * They are for the eye only: hidden from a screen reader, which reads the
 * whole box anyway, and never in the pointer's way. They sit beside the box,
 * in its parent, laid over the box's own padding ("inside", a card's
 * generous margin, or its scroll padding where that is deeper) or the room just past its edges ("outside", a dialog's
 * body), so they move nothing and never cover words that show.
 *
 * They are kept right on the first draw, after every scroll however it
 * moved, when the box or what is in it changes size, when words come and go,
 * when the window changes size and once the fonts have loaded.
 */
import { ChevronDown, ChevronUp, type IconNode } from "lucide";
import { chevronsFor, edgeTolerance } from "../logic/scroll-chevrons.ts";
import { h, icon } from "./dom.ts";

type Place = "inside" | "outside";

interface Watched {
  readonly box: HTMLElement;
  readonly refresh: () => void;
  readonly stop: () => void;
}

const watched = new Set<Watched>();

function refreshAll(): void {
  for (const w of watched) w.refresh();
}

let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("resize", refreshAll);
  // Words drawn again in the bundled faces can change how far a box scrolls.
  void document.fonts?.ready.then(refreshAll);
  document.fonts?.addEventListener?.("loadingdone", refreshAll);
}

function chevron(node: IconNode, way: "up" | "down"): HTMLElement {
  const element = h("span", { class: `scroll-chevron scroll-chevron-${way}`, "aria-hidden": "true", hidden: true });
  element.append(icon(node, "icon scroll-chevron-icon"));
  return element;
}

/** Content's top and bottom on screen: every child that takes room, as the box's padding is not content. */
function contentEdges(box: HTMLElement): { top: number | null; bottom: number | null } {
  let top: number | null = null;
  let bottom: number | null = null;
  for (const child of box.children) {
    if (child.classList.contains("scroll-chevron")) continue;
    const r = child.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    top = top === null ? r.top : Math.min(top, r.top);
    bottom = bottom === null ? r.bottom : Math.max(bottom, r.bottom);
  }
  return { top, bottom };
}

/**
 * Gives `box` its chevrons. It may be called before the box is on the
 * paper: they are put beside it once it is. Returns a way to look again,
 * for a caller who has changed something none of the watchers sees.
 */
export function scrollChevrons(box: HTMLElement, place: Place = "inside"): () => void {
  const up = chevron(ChevronUp, "up");
  const down = chevron(ChevronDown, "down");
  up.classList.add(`scroll-chevron-${place}`);
  down.classList.add(`scroll-chevron-${place}`);
  const sizes = typeof ResizeObserver === "function" ? new ResizeObserver(() => refresh()) : null;
  const changes = new MutationObserver(() => {
    for (const child of box.children) sizes?.observe(child);
    refresh();
  });

  const stop = () => {
    sizes?.disconnect();
    changes.disconnect();
    box.removeEventListener("scroll", refresh);
    box.removeEventListener("scrollend", refresh);
    up.remove();
    down.remove();
    watched.delete(self);
  };

  function refresh(): void {
    if (!box.isConnected) {
      // Taken off the paper: done with it. Not yet put on it: the size watcher says when it is.
      if (started) stop();
      return;
    }
    started = true;
    const parent = box.parentElement;
    if (!parent) return;
    if (up.parentElement !== parent) {
      if (getComputedStyle(parent).position === "static") parent.classList.add("scroll-chevron-host");
      parent.append(up, down);
    }
    const style = getComputedStyle(box);
    const view = box.getBoundingClientRect();
    const edges = contentEdges(box);
    const shown = chevronsFor({
      scrollable: style.overflowY === "auto" || style.overflowY === "scroll",
      scrollTop: box.scrollTop,
      scrollHeight: box.scrollHeight,
      clientHeight: box.clientHeight,
      viewTop: view.top,
      viewBottom: view.bottom,
      contentTop: edges.top,
      contentBottom: edges.bottom,
      tolerance: edgeTolerance(window.devicePixelRatio),
    });
    up.hidden = !shown.up;
    down.hidden = !shown.down;
    if (!shown.up && !shown.down) return;
    // Laid out from the box's own place in its parent, which no animation moves.
    const left = box.offsetLeft + box.offsetWidth / 2;
    const size = up.offsetHeight || down.offsetHeight;
    // The room a chevron sits in: the box's padding, or its scroll padding where a card asks for more
    // (Signals and Tasks ask for Today's, so every card's chevrons sit level).
    const padTop = Math.max(parseFloat(style.paddingTop) || 0, parseFloat(style.scrollPaddingTop) || 0);
    const padBottom = Math.max(parseFloat(style.paddingBottom) || 0, parseFloat(style.scrollPaddingBottom) || 0);
    const top = place === "inside" ? box.offsetTop + box.clientTop + Math.max(0, (padTop - size) / 2) : box.offsetTop - size;
    const bottom = place === "inside" ? box.offsetTop + box.clientTop + box.clientHeight - Math.max(size, (padBottom + size) / 2) : box.offsetTop + box.offsetHeight;
    for (const c of [up, down]) c.style.setProperty("--chevron-left", `${left}px`);
    up.style.setProperty("--chevron-top", `${top}px`);
    down.style.setProperty("--chevron-top", `${bottom}px`);
  }

  let started = false;
  const self: Watched = { box, refresh, stop };
  watched.add(self);
  listen();
  box.addEventListener("scroll", refresh, { passive: true });
  box.addEventListener("scrollend", refresh, { passive: true });
  sizes?.observe(box);
  for (const child of box.children) sizes?.observe(child);
  changes.observe(box, { childList: true, subtree: true, characterData: true });
  queueMicrotask(refresh);
  return refresh;
}
