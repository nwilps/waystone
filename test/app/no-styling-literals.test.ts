import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Every styling value lives in tokens.css (as in Write-ist). A colour or a size
// written straight into a component's stylesheet is a theme that can't be swapped.
const styleDir = "app/src/style";
const sheets = readdirSync(styleDir).filter((name) => name.endsWith(".css") && name !== "tokens.css");

describe("stylesheets outside tokens.css", () => {
  it.each(sheets)("%s holds no colour or size literal", (name) => {
    const css = readFileSync(join(styleDir, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b\d+(\.\d+)?(px|rem|em|pt)\b/);
    expect(css).not.toMatch(/\brgba?\(|\bhsla?\(/);
  });
});
