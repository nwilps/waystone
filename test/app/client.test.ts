import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createClient } from "../../app/src/data/client.ts";

// The page's commands and the shell's must be the same list: a command
// missing on either side fails only at run time.
describe("the data client", () => {
  it("calls exactly the commands the shell registers", () => {
    const shell = [...readFileSync("src-tauri/src/lib.rs", "utf8").matchAll(/(?:commands|dev|dev_wording|updates)::(\w+),/g)].map((m) => m[1]).sort();
    const page = [...readFileSync("app/src/data/client.ts", "utf8").matchAll(/invoke<[^>]*>\("(\w+)"/g)].map((m) => m[1]).sort();
    expect(page).toEqual(shell);
  });

  it("passes arguments in camelCase, structs as `input`", async () => {
    const calls: [string, unknown][] = [];
    const client = createClient(async <R,>(command: string, args?: Record<string, unknown>) => {
      calls.push([command, args]);
      return undefined as R;
    });
    await client.logCheckIn("g", "2027-01-04", { count: 1 });
    await client.saveGoalVersion({
      goalId: null, categoryId: "c", name: "Run", priority: "High", style: "frequency",
      config: { style: "frequency", per: "week", times: 3 }, effectiveOn: "2027-01-01",
    });
    expect(calls[0]).toEqual(["log_check_in", { goalId: "g", day: "2027-01-04", value: { count: 1 } }]);
    expect(calls[1]![0]).toBe("save_goal_version");
    expect(calls[1]![1]).toHaveProperty("input.categoryId", "c");
  });
});
