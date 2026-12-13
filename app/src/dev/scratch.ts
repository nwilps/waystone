/**
 * DEV-TOOLS (ADR-0022): "Jump here" from the flow map, and the scratch run it
 * opens. Temporary.
 *
 * The shell swaps the database for an in-memory copy (or an empty one, when
 * the onboarding is already finished), so the real screens run unchanged and
 * nothing reaches the real data or a second file. The jump itself is the
 * app's own resume (ADR-0014): the step is recorded as reached in the scratch
 * copy, and the meeting opens where it was "left".
 */
import { X } from "lucide";
import type { Client } from "../data/client.ts";
import type { Meeting } from "../data/types.ts";
import { meetingSlots } from "../logic/meetings.ts";
import { onboardingYears } from "../logic/onboarding.ts";
import { currentDay } from "../logic/today.ts";
import { button, h, note } from "../ui/dom.ts";
import { renderMeeting, startMeeting } from "../screens/meeting.ts";
import { renderOnboarding } from "../screens/onboarding.ts";
import { EXAMPLE, exampleSpotRows, type FlowStep, type Preview } from "./flow-map.ts";
import { DRAW } from "../logic/draw.ts";
import { meetingQuestions, onboardingPrompts } from "../screens/questions.ts";

/** An invented birthday for a scratch run that has none. */
const EXAMPLE_BIRTHDAY = "1990-04-12";

/** Closes every open dialog but the one holding `keep`. */
export function closeOthers(keep?: HTMLElement): void {
  for (const open of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) if (!keep || !open.contains(keep)) open.close();
}

/** The line across the top while a scratch run is open, with the way out. */
export function scratchBanner(on: boolean, client: Client, restart: () => void): void {
  document.querySelector(".dev-scratch")?.remove();
  if (!on) return;
  const problem = note();
  const banner = h(
    "div",
    { class: "dev-scratch", role: "status" },
    h("span", {}, "Scratch run: a copy in memory. Nothing done here is kept."),
    button("Leave the scratch run", async () => {
      try {
        await client.devEndScratch();
        banner.remove();
        closeOthers();
        restart();
      } catch (error) {
        problem.say(String(error));
      }
    }, { icon: X, className: "button quiet" }),
    problem.element,
  );
  document.body.prepend(banner);
}

/**
 * Why a jump can't happen, in a plain sentence, or null if it can. Asked of
 * the real data, before any scratch run starts.
 */
export function refusal(step: FlowStep, preview: Preview, meetings: readonly Meeting[]): string | null {
  if (preview === "every") return "Pick one person's questions first: every question at once isn't anyone's meeting.";
  if (step.kind === "onboarding") return null;
  const first = meetings.find((m) => m.kind === "yearly");
  if (!first?.finishedAt) return `The ${step.kind} meeting comes after the first meeting, and there isn't a finished one yet. Walk the onboarding first, or jump into one of its steps.`;
  const open = meetings.find((m) => m.finishedAt === null);
  if (open && open.kind !== step.kind) return `Your ${open.kind} meeting is still open. Jump into one of its steps, or reset it from the Dev menu first.`;
  return null;
}

/**
 * Opens `step` in a scratch run. Returns a sentence saying why not, or null
 * once the step is on screen. `onDone` runs when the meeting is left.
 */
export async function jumpHere(root: HTMLElement, client: Client, step: FlowStep, preview: Preview, onDone: () => void): Promise<string | null> {
  const meetings = await client.listMeetings();
  const refused = refusal(step, preview, meetings);
  if (refused || preview === "every") return refused;
  const onboarded = !!meetings.find((m) => m.kind === "yearly")?.finishedAt;
  // The onboarding again, once it is finished, starts from a fresh install.
  await client.devBeginScratch(!(step.kind === "onboarding" && onboarded));
  try {
    // The steps follow the faith preference, so the scratch copy takes the previewed one.
    const profile = await client.getProfile();
    if (!profile.name || !profile.birthday) await client.setProfile(EXAMPLE.name, EXAMPLE_BIRTHDAY);
    await client.setFaith(preview.faith, preview.tradition);
    let meeting: Meeting;
    // The memory prompts fall where the map shows them, so a jump to one lands on it.
    const placeSpots = async (id: string, questions: number) => {
      if ((await client.listMemorySpots(id)).length === 0) await client.saveMemorySpots(id, exampleSpotRows(questions));
    };
    if (step.kind === "onboarding") {
      let state = await client.getOnboarding();
      if (!state.meeting) {
        const years = onboardingYears(currentDay());
        state = await client.beginOnboarding(years.periodStart, years.periodEnd);
      }
      meeting = state.meeting!;
      await placeSpots(meeting.id, onboardingPrompts(preview).length);
    } else {
      const open = (await client.listMeetings()).find((m) => m.finishedAt === null);
      if (open) meeting = open;
      else {
        const slot = await nextSlot(client, step.kind);
        meeting = (await client.beginMeeting(slot.kind, slot.periodStart, slot.periodEnd)).meeting;
        await placeSpots(meeting.id, meetingQuestions(step.kind, preview).questionnaire.length + DRAW.count[step.kind]);
        meeting = (await startMeeting(client, slot)).meeting;
      }
    }
    await client.reachStep(meeting.id, step.step);
    scratchBanner(true, client, onDone);
    if (step.kind === "onboarding") await renderOnboarding(root, client, onDone);
    else await renderMeeting(root, client, meeting, onDone);
    return null;
  } catch (error) {
    await client.devEndScratch().catch(() => undefined);
    scratchBanner(false, client, onDone);
    return `That step couldn't be opened: ${String(error)}`;
  }
}

/** The first meeting of this kind not yet held or skipped, from this year on. */
async function nextSlot(client: Client, kind: Meeting["kind"]) {
  const [meetings, skips] = await Promise.all([client.listMeetings(), client.listMeetingSkips()]);
  const today = currentDay();
  const year = Number(today.slice(0, 4));
  const free = meetingSlots(year - 1, year + 2).filter(
    (s) => s.kind === kind && !meetings.some((m) => m.kind === kind && m.periodStart === s.periodStart) && !skips.some((k) => k.kind === kind && k.periodStart === s.periodStart),
  );
  const slot = free.find((s) => s.closesOn >= today) ?? free.at(-1);
  if (!slot) throw new Error(`No ${kind} meeting is free to start.`);
  return slot;
}
