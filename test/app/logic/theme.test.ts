import { describe, expect, it } from "vitest";
import { APPEARANCES, appearanceOf, themeFor } from "../../../app/src/logic/theme.ts";

describe("light and dark (docs/design/visual-pass.md)", () => {
  it("offers System, Light and Dark, System first", () => {
    expect(APPEARANCES).toEqual(["system", "light", "dark"]);
  });

  it("follows the system unless Light or Dark is picked", () => {
    expect(themeFor("system", false)).toBe("light");
    expect(themeFor("system", true)).toBe("dark");
    expect(themeFor("light", true)).toBe("light");
    expect(themeFor("dark", false)).toBe("dark");
  });

  it("reads anything unknown or missing as System", () => {
    expect(appearanceOf("dark")).toBe("dark");
    expect(appearanceOf(undefined)).toBe("system");
    expect(appearanceOf(null)).toBe("system");
    expect(appearanceOf("sepia")).toBe("system");
  });
});
