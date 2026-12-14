// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import type { Client } from "../../../app/src/data/client.ts";

/*
 * DEV-TOOLS (ADR-0022, ADR-0015's layout scaling): the window's size in
 * Settings' Dev section. Shown only in dev mode, and only once the shell says
 * so; a build for real use leaves it out (release.test.ts).
 */
const everyday = copyFrom("interface/everyday.txt");
const tick = () => new Promise((r) => setTimeout(r, 30));

async function section(enabled: boolean): Promise<HTMLElement> {
  vi.resetModules();
  const { devSettingsSection } = await import("../../../app/src/dev/dev-menu.ts");
  const client = { devStatus: async () => ({ enabled, scratch: false, resetTarget: null }) } as unknown as Client;
  const slot = devSettingsSection(client, "2026-12-13", () => {});
  document.body.replaceChildren(slot);
  await tick();
  return slot;
}

afterEach(() => {
  vi.unstubAllEnvs();
  document.body.replaceChildren();
});

describe("the window's size in Settings", () => {
  it("shows the window in CSS pixels, its device pixel ratio and the unit, and follows a resize", async () => {
    const slot = await section(true);
    const readout = slot.querySelector(".window-section")!;
    expect(readout.querySelector("h4")?.textContent).toBe(everyday("dev.window"));
    expect(readout.textContent).toContain(everyday("dev.window-size", { width: window.innerWidth, height: window.innerHeight }));
    expect(readout.textContent).toContain(everyday("dev.window-ratio", { ratio: window.devicePixelRatio }));
    expect(readout.querySelector(".dev-unit-probe")).not.toBeNull();
    Object.assign(window, { innerWidth: 1600, innerHeight: 900 });
    window.dispatchEvent(new Event("resize"));
    expect(readout.textContent).toContain(everyday("dev.window-size", { width: 1600, height: 900 }));
  });

  it("is not there when the shell says dev mode is off", async () => {
    const slot = await section(false);
    expect(slot.querySelector(".window-section")).toBeNull();
    expect(slot.textContent).toBe("");
  });

  it("is not there outside a dev build", async () => {
    vi.stubEnv("DEV", false);
    const slot = await section(true);
    expect(slot.querySelector(".window-section")).toBeNull();
    expect(slot.textContent).toBe("");
  });
});
