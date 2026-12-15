import { describe, expect, it } from "vitest";
import { CONTENT_PATHS } from "../../../app/src/logic/content-files.ts";
import { copyWords } from "../../../app/src/logic/copy.ts";

/*
 * Waystone's words never speak of an area's "weight": its level is Core,
 * Important or Light. One exception, approved by Noah in the fourth round:
 * the Quick overview table's column header.
 */
const ALLOWED = new Set(["interface/onboarding.txt [load.column-weight]"]);

describe("the interface's words", () => {
  it("never say weight or weighs, but for the one column header", () => {
    const found: string[] = [];
    for (const path of CONTENT_PATHS.filter((p) => p.startsWith("interface/"))) {
      for (const [key, line] of copyWords(path)) if (/weigh/i.test(line)) found.push(`${path} [${key}]`);
    }
    expect(found.filter((f) => !ALLOWED.has(f))).toEqual([]);
    for (const allowed of ALLOWED) expect(found).toContain(allowed);
  });
});
