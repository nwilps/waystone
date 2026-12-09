// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TITLE_COLUMNS, title } from "../../app/src/ui/title.ts";

// Noah's ASCII title. The copy in the repo must stay byte for byte what he made:
// its backslashes, its "¯", its non-breaking spaces and its CRLF line ends.
const asset = "content/brand/waystone_home_logo.txt";
const source = "/workspace/waystone-assets/waystone_home_logo.txt";
const recordedSha256 = "f3b77ac928d2217017ed70515300392c507b4431128f662c27597b6ddee6d890";

const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

describe("the title's art", () => {
  it("is the file Noah made, byte for byte", () => {
    expect(sha256(asset)).toBe(recordedSha256);
    // Only on a machine that has the original.
    if (existsSync(source)) expect(sha256(asset)).toBe(sha256(source));
  });

  it("renders exactly the file's text, with only the line ends made LF", () => {
    const expected = readFileSync(asset, "utf8").replace(/\r\n/g, "\n");
    const frame = title();
    const art = frame.querySelector("pre");
    expect(art?.textContent).toBe(expected);
    expect(art?.textContent).toContain("\\");
    expect(art?.innerHTML).not.toContain("<");
    expect(TITLE_COLUMNS).toBe(Math.max(...expected.split("\n").map((line) => [...line].length)));
    expect(frame.style.getPropertyValue("--title-columns")).toBe(String(TITLE_COLUMNS));
  });

  it("reads as one word to a screen reader", () => {
    const frame = title();
    expect(frame.getAttribute("role")).toBe("img");
    expect(frame.getAttribute("aria-label")).toBe("Waystone");
    expect(frame.querySelector("pre")?.getAttribute("aria-hidden")).toBe("true");
  });
});
