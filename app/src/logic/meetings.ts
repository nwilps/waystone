/**
 * The quarterly and yearly meetings (ADR-0010, ADR-0016): when each one can
 * be held, what period it reviews and plans, its steps in order, and where
 * an unfinished one reopens (ADR-0014). Pure: no DOM, no
 * data access.
 */
import { addDays, daysBetween, quarterSpan, yearSpan, type Day, type Span } from "../../../src/scoring/days.ts";
import type { Meeting, MeetingSkip, StepReached } from "../data/types.ts";
import { copyFrom } from "./copy.ts";
import { MEETING_DATES, describeCountdown } from "./countdown.ts";
import { firstQuarter, memoryIndex, memoryStep } from "./onboarding.ts";

const t = copyFrom("interface/meetings.txt");

export type MeetingKind = Meeting["kind"];

/** How far either side of its date a meeting can be held. Tunable. */
export const AVAILABILITY = {
  /** A meeting opens this many days before its date ("around Mar 24"). */
  opensDaysBefore: 3,
  /** And stays open this long after it, unless the next one opens first. */
  staysOpenDays: 30,
} as const;

/** One meeting in the calendar: when it can be held, and what it covers. */
export interface MeetingSlot {
  readonly kind: MeetingKind;
  /** "Q1 2027" or "2027". */
  readonly label: string;
  /** The meeting's own date (its first day, for the yearly meeting). */
  readonly date: Day;
  readonly opensOn: Day;
  readonly closesOn: Day;
  /** The period reviewed, as the meeting row records it. */
  readonly periodStart: Day;
  readonly periodEnd: Day;
  /** The days scored, by the Thursday rule. */
  readonly scored: Span;
  /** The quarters whose tasks are reviewed, 'YYYY-Qn'. */
  readonly reviewQuarters: readonly string[];
  /** The quarter planned next: its focus, and where carried tasks go. */
  readonly planQuarter: string;
  /** The day changes made at the meeting take effect. */
  readonly planStart: Day;
}

export function quarterLabel(key: string): string {
  return `${key.slice(5)} ${key.slice(0, 4)}`;
}

export function nextQuarter(key: string): string {
  const year = Number(key.slice(0, 4));
  const quarter = Number(key.slice(6));
  return quarter === 4 ? `${year + 1}-Q1` : `${year}-Q${quarter + 1}`;
}

function quarterStart(key: string): Day {
  return quarterSpan(Number(key.slice(0, 4)), Number(key.slice(6)) as 1 | 2 | 3 | 4).start;
}

/** The meetings of a year, in date order, before their closing days are trimmed. */
function rawSlots(year: number): Omit<MeetingSlot, "closesOn">[] {
  let quarter = 0;
  return MEETING_DATES.map((m) => {
    const date = `${year}-${m.start}`;
    const opensOn = addDays(date, -AVAILABILITY.opensDaysBefore);
    if (m.kind === "quarterly") {
      quarter += 1;
      const key = `${year}-Q${quarter}`;
      const span = quarterSpan(year, quarter as 1 | 2 | 3 | 4);
      const plan = nextQuarter(key);
      return {
        kind: m.kind,
        label: quarterLabel(key),
        date,
        opensOn,
        periodStart: span.start,
        periodEnd: span.end,
        scored: span,
        reviewQuarters: [key],
        planQuarter: plan,
        planStart: quarterStart(plan),
      };
    }
    // The yearly meeting's period is the calendar year, as the onboarding
    // records it, so the onboarding counts as its year's yearly meeting.
    return {
      kind: m.kind,
      label: String(year),
      date,
      opensOn,
      periodStart: `${year}-01-01`,
      periodEnd: `${year}-12-31`,
      scored: yearSpan(year),
      reviewQuarters: [1, 2, 3, 4].map((q) => `${year}-Q${q}`),
      planQuarter: `${year + 1}-Q1`,
      planStart: `${year + 1}-01-01`,
    };
  });
}

/** Every meeting from `first` to `last` year, each closing before the next opens. */
export function meetingSlots(first: number, last: number): MeetingSlot[] {
  const raw: Omit<MeetingSlot, "closesOn">[] = [];
  for (let y = first; y <= last + 1; y++) raw.push(...rawSlots(y));
  return raw
    .map((slot, i) => {
      const lastOpen = addDays(slot.date, AVAILABILITY.staysOpenDays);
      const beforeNext = raw[i + 1] ? addDays(raw[i + 1]!.opensOn, -1) : lastOpen;
      return { ...slot, closesOn: lastOpen < beforeNext ? lastOpen : beforeNext };
    })
    .filter((slot) => Number(slot.date.slice(0, 4)) <= last);
}

export type MeetingStatus =
  /** A meeting was started and not finished. */
  | { readonly state: "resume"; readonly meeting: Meeting }
  /** A meeting whose days passed without it: offered until held or skipped (ADR-0019). */
  | { readonly state: "missed"; readonly slot: MeetingSlot }
  /** A meeting can be held today. */
  | { readonly state: "due"; readonly slot: MeetingSlot }
  /** None is due; the next one, which may be started early when allowed. */
  | { readonly state: "upcoming"; readonly slot: MeetingSlot; readonly earlyAllowed: boolean };

const held = (slot: MeetingSlot, meetings: readonly Meeting[]) =>
  meetings.some((m) => m.kind === slot.kind && m.periodStart === slot.periodStart);
const skipped = (slot: MeetingSlot, skips: readonly Pick<MeetingSkip, "kind" | "periodStart">[]) =>
  skips.some((s) => s.kind === slot.kind && s.periodStart === slot.periodStart);

/**
 * What the dashboard offers today. The onboarding is the first meeting:
 * nothing that opened before it finished is offered afterwards, and it counts
 * as its own year's yearly meeting. Nor is a meeting offered that reviews only
 * quarters before its plan's first (ADR-0039): held early in December, the
 * old year's Q4 meeting has nothing of Waystone's to look back on.
 *
 * A meeting is never silently lost (ADR-0019): one whose days passed without
 * it is offered, oldest first and ahead of the one due now, until it is held
 * or skipped with a reason.
 */
export function meetingStatus(
  today: Day,
  meetings: readonly Meeting[],
  earlyAllowed: boolean,
  skips: readonly Pick<MeetingSkip, "kind" | "periodStart">[] = [],
): MeetingStatus {
  const open = meetings.find((m) => m.finishedAt === null);
  if (open) return { state: "resume", meeting: open };
  const onboarded = meetings.map((m) => m.finishedAt).filter((f): f is string => f !== null).sort()[0];
  const from = onboarded ? onboarded.slice(0, 10) : today;
  const start = firstQuarter(meetings);
  const tracked = (slot: MeetingSlot) => start === null || slot.reviewQuarters.at(-1)! >= start;
  const year = Number(today.slice(0, 4));
  const first = Math.min(year - 1, Number(from.slice(0, 4)));
  // Far enough that one always follows, even if the clock has gone back since the first meeting.
  const last = Math.max(year, start === null ? year : Number(start.slice(0, 4))) + 1;
  const slots = meetingSlots(first, last).filter((s) => s.opensOn >= from && tracked(s) && !held(s, meetings) && !skipped(s, skips));
  const missed = slots.find((s) => s.closesOn < today);
  if (missed) return { state: "missed", slot: missed };
  const due = slots.find((s) => s.opensOn <= today && today <= s.closesOn);
  if (due) return { state: "due", slot: due };
  const next = slots.find((s) => s.opensOn > today)!;
  return { state: "upcoming", slot: next, earlyAllowed };
}

/** The slot a started meeting belongs to. */
export function slotOf(meeting: Pick<Meeting, "kind" | "periodStart">): MeetingSlot | undefined {
  const year = Number(meeting.periodStart.slice(0, 4));
  return meetingSlots(year - 1, year + 1).find((s) => s.kind === meeting.kind && s.periodStart === meeting.periodStart);
}

/**
 * The days scored at a meeting held on `today`: the period, up to the
 * meeting. None when it is held early, before its period has begun.
 */
export function scoredUpTo(slot: MeetingSlot, today: Day): Span | null {
  if (today < slot.scored.start) return null;
  return { start: slot.scored.start, end: today < slot.scored.end ? today : slot.scored.end };
}

// ---------------------------------------------------------------- steps

/** One step per question, so the user comes back to the very question they left. */
export const questionStep = (index: number) => `question:${index}`;

export function questionIndex(step: string): number | null {
  const match = /^question:(\d+)$/.exec(step);
  return match ? Number(match[1]) : null;
}

/**
 * Looking back: the questionnaire first (ADR-0016), with memory prompts
 * between the questions (ADR-0024), then felt scores, a calm screen that
 * sets them, and only then the reveal (ADR-0010, ADR-0023).
 */
const LOOK_BACK = ["felt-overall", "felt-categories", "felt-goals", "commit", "reveal"] as const;
/**
 * After the tasks, a quarterly meeting asks of each goal rated 1 to 10
 * whether its target still fits (ADR-0028): a step only when there is one.
 */
const QUARTERLY_END = ["tasks", "targets", "changes", "focus", "close"] as const;
/** The yearly meeting's second half looks forward, like the onboarding's (ADR-0012). */
export const YEARLY_DAY_TWO = ["day-two", "tasks", "changes", "vision", "ten-year", "five-year", "stones-near", "stones-far", "focus", "close"] as const;

export function meetingSteps(kind: MeetingKind, questionCount: number, spots: readonly number[] = [], ratedGoals = true): string[] {
  const questions = Array.from({ length: questionCount }, (_, i) => [questionStep(i), ...(spots.includes(i) ? [memoryStep(i)] : [])]).flat();
  return kind === "quarterly"
    ? ["opening", ...questions, ...LOOK_BACK, ...QUARTERLY_END.filter((s) => ratedGoals || s !== "targets")]
    : ["opening", ...questions, ...LOOK_BACK, "send-off", ...YEARLY_DAY_TWO];
}

export function meetingDayOf(kind: MeetingKind, step: string): 1 | 2 | null {
  if (kind === "quarterly") return null;
  return (YEARLY_DAY_TWO as readonly string[]).includes(step.split(":")[0]!) ? 2 : 1;
}

/**
 * Where an unfinished meeting reopens: the last step reached. A page of a
 * paged step reopens that step. A question or memory prompt that no longer
 * exists falls back to the last question; a step from before ADR-0024 or
 * ADR-0025 carries on where it now is; anything else unknown, the first step.
 */
export function resumeMeeting(steps: readonly string[], reached: readonly StepReached[]): string {
  const last = reached.at(-1)?.step;
  if (last === undefined) return steps[0]!;
  if (steps.includes(last)) return last;
  const name = last.split(":")[0]!;
  if (name !== last && steps.includes(name)) return name;
  // Memories were a step after the reveal; the step after the reveal carries on.
  if (last === "memories") return steps[steps.indexOf("reveal") + 1] ?? steps[0]!;
  if (last === "stepping-stones") return "stones-near";
  // The targets step, gone since (no goal is rated 1 to 10 now): the step after it.
  if (last === "targets") return steps.includes("changes") ? "changes" : steps[0]!;
  if (questionIndex(last) !== null || memoryIndex(last) !== null) {
    const questions = steps.filter((s) => questionIndex(s) !== null);
    return questions.at(-1) ?? LOOK_BACK[0];
  }
  return steps[0]!;
}

/** Days until a slot's date, for "in 12 days". */
export const daysUntil = (today: Day, slot: MeetingSlot) => Math.max(0, daysBetween(today, slot.date));

/** The countdown, or the meeting that is open now (ADR-0015). */
export function meetingWords(status: MeetingStatus, today: Day): string {
  if (status.state === "resume") return t("common.status-resume");
  const { slot } = status;
  if (status.state === "due") return t("common.status-due", { label: slot.label });
  if (status.state === "missed") return t("common.status-missed", { label: slot.label });
  const end = slot.kind === "yearly" ? addDays(slot.date, 1) : slot.date;
  return describeCountdown({ kind: slot.kind, start: slot.date, end, daysUntil: daysUntil(today, slot) });
}


/**
 * A plan made at a meeting that hasn't begun yet: the day it begins, and
 * whether an older plan still runs until then (`first` when none does: the
 * first meeting, held before its quarter). None once every plan has begun.
 */
export function planAhead(meetings: readonly Meeting[], today: Day): { start: Day; first: boolean } | null {
  // A first meeting held outside December has no slot: its plan began the day it was held.
  const starts = meetings.flatMap((m) => (m.finishedAt === null ? [] : [slotOf(m)?.planStart ?? m.finishedAt.slice(0, 10)]));
  const coming = starts.filter((s) => s > today).sort()[0];
  if (coming === undefined) return null;
  return { start: coming, first: !starts.some((s) => s <= today) };
}
