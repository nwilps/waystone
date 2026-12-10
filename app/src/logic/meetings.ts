/**
 * The quarterly and yearly meetings (ADR-0010, ADR-0016): when each one can
 * be held, what period it reviews and plans, its steps in order, where an
 * unfinished one reopens (ADR-0014), and how long it took. Pure: no DOM, no
 * data access.
 */
import { addDays, daysBetween, quarterSpan, yearSpan, type Day, type Span } from "../../../src/scoring/days.ts";
import type { Meeting, MeetingSkip, StepReached } from "../data/types.ts";
import { MEETING_DATES, describeCountdown } from "./countdown.ts";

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
 * as its own year's yearly meeting.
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
  const year = Number(today.slice(0, 4));
  const first = Math.min(year - 1, Number(from.slice(0, 4)));
  const slots = meetingSlots(first, year + 1).filter((s) => s.opensOn >= from && !held(s, meetings) && !skipped(s, skips));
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

/** Looking back: the questionnaire first (ADR-0016), then felt scores, then the reveal (ADR-0010). */
const LOOK_BACK = ["felt-overall", "felt-categories", "felt-goals", "reveal", "memories"] as const;
const QUARTERLY_END = ["tasks", "changes", "focus", "close"] as const;
/** The yearly meeting's second day looks forward, like the onboarding's (ADR-0012). */
export const YEARLY_DAY_TWO = ["day-two", "tasks", "changes", "vision", "ten-year", "five-year", "stepping-stones", "focus", "close"] as const;

export function meetingSteps(kind: MeetingKind, questionCount: number): string[] {
  const questions = Array.from({ length: questionCount }, (_, i) => questionStep(i));
  return kind === "quarterly"
    ? ["opening", ...questions, ...LOOK_BACK, ...QUARTERLY_END]
    : ["opening", ...questions, ...LOOK_BACK, "send-off", ...YEARLY_DAY_TWO];
}

export function meetingDayOf(kind: MeetingKind, step: string): 1 | 2 | null {
  if (kind === "quarterly") return null;
  return (YEARLY_DAY_TWO as readonly string[]).includes(step) ? 2 : 1;
}

/**
 * Where an unfinished meeting reopens: the last step reached. A question that
 * no longer exists falls back to the last question; anything else unknown,
 * to the first step.
 */
export function resumeMeeting(steps: readonly string[], reached: readonly StepReached[]): string {
  const last = reached.at(-1)?.step;
  if (last === undefined) return steps[0]!;
  if (steps.includes(last)) return last;
  if (questionIndex(last) !== null) {
    const questions = steps.filter((s) => questionIndex(s) !== null);
    return questions.at(-1) ?? LOOK_BACK[0];
  }
  return steps[0]!;
}

/**
 * How long a meeting took, in whole minutes, from the steps reached: from
 * the first step to the first time `end` was reached. A two-day meeting adds
 * its days, so the night between them doesn't count: day one runs to
 * `dayOneEnd`, day two from `dayTwoStart`.
 */
export function meetingMinutes(
  reached: readonly StepReached[],
  end: string,
  days?: { readonly dayOneEnd: string; readonly dayTwoStart: string },
): number | null {
  const at = (step: string) => reached.find((r) => r.step === step)?.reachedAt;
  const minutes = (from: string | undefined, to: string | undefined) =>
    from && to ? Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60_000)) : null;
  const first = reached[0]?.reachedAt;
  if (!days) return minutes(first, at(end));
  const one = minutes(first, at(days.dayOneEnd));
  const two = minutes(at(days.dayTwoStart), at(end));
  return one === null || two === null ? null : one + two;
}

/** Days until a slot's date, for "in 12 days". */
export const daysUntil = (today: Day, slot: MeetingSlot) => Math.max(0, daysBetween(today, slot.date));

/** The countdown, or the meeting that is open now (ADR-0015). */
export function meetingWords(status: MeetingStatus, today: Day): string {
  if (status.state === "resume") return "Your meeting is waiting where you left it.";
  const { slot } = status;
  if (status.state === "due") return `Your ${slot.label} meeting is ready.`;
  if (status.state === "missed") return `Your ${slot.label} meeting is waiting. Its days have passed, but it can still be held.`;
  const end = slot.kind === "yearly" ? addDays(slot.date, 1) : slot.date;
  return describeCountdown({ kind: slot.kind, start: slot.date, end, daysUntil: daysUntil(today, slot) });
}

