// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { Client } from "../../app/src/data/client.ts";
import type { Meeting, NewTaskVersion } from "../../app/src/data/types.ts";
import { copyFrom } from "../../app/src/logic/copy.ts";
import { addTaskDialog } from "../../app/src/screens/add-task.ts";

// Add task on the dashboard, right after the first meeting (ADR-0039), against a stand-in for the shell.
const shared = copyFrom("interface/shared.txt");
const tick = () => new Promise((r) => setTimeout(r, 0));
// jsdom has no modal dialogs of its own.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };

const first: Meeting = { id: "m", kind: "yearly", periodStart: "2026-01-01", periodEnd: "2026-12-31", startedAt: "2026-12-30T09:00:00.000Z", finishedAt: "2026-12-30T11:00:00.000Z" };

async function added(today: string): Promise<NewTaskVersion> {
  const saved: NewTaskVersion[] = [];
  const client = { listMeetings: async () => [first], saveTaskVersion: async (input: NewTaskVersion) => void saved.push(input) } as unknown as Client;
  addTaskDialog(client, today, () => undefined);
  document.querySelector<HTMLInputElement>(`.task-form input[aria-label="${shared("goal-form.name")}"]`)!.value = "Post the parcel";
  document.querySelector<HTMLFormElement>(".task-form")!.requestSubmit();
  await tick();
  expect(saved).toHaveLength(1);
  return saved[0]!;
}

afterEach(() => document.body.replaceChildren());

describe("a task added from the dashboard", () => {
  it("is never filed before the first meeting's plan", async () => {
    for (const today of ["2026-12-31", "2027-01-01", "2027-01-03", "2027-01-04"]) {
      expect((await added(today)).quarter, today).toBe("2027-Q1");
      document.body.replaceChildren();
    }
  });

  it("is filed by the Thursday rule after that", async () => {
    expect((await added("2027-03-29")).quarter).toBe("2027-Q2");
  });
});
