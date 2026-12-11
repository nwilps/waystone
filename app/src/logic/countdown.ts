/**
 * The countdown to the next meeting on the dashboard (ADR-0015). Quarterly
 * meetings fall around March 24, June 23, September 23 and December 24; the
 * yearly meeting takes December 30 and 31.
 */
import { daysBetween, type Day } from "../../../src/scoring/days.ts";
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/everyday.txt");

export interface MeetingDate {
  readonly kind: "quarterly" | "yearly";
  readonly start: Day;
  readonly end: Day;
}

/** Month-day of each meeting in a year, in order. */
export const MEETING_DATES: readonly { kind: MeetingDate["kind"]; start: string; end: string }[] = [
  { kind: "quarterly", start: "03-24", end: "03-24" },
  { kind: "quarterly", start: "06-23", end: "06-23" },
  { kind: "quarterly", start: "09-23", end: "09-23" },
  { kind: "quarterly", start: "12-24", end: "12-24" },
  { kind: "yearly", start: "12-30", end: "12-31" },
];

export interface Countdown extends MeetingDate {
  /** 0 while the meeting's days are under way. */
  readonly daysUntil: number;
}

/** The meeting under way today, or the next one. */
export function nextMeeting(today: Day): Countdown {
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    for (const m of MEETING_DATES) {
      const start = `${y}-${m.start}`;
      const end = `${y}-${m.end}`;
      if (end >= today) return { kind: m.kind, start, end, daysUntil: Math.max(0, daysBetween(today, start)) };
    }
  }
  throw new Error("unreachable: every year has meetings");
}

const months = () => [
  t("countdown.january"), t("countdown.february"), t("countdown.march"), t("countdown.april"), t("countdown.may"), t("countdown.june"),
  t("countdown.july"), t("countdown.august"), t("countdown.september"), t("countdown.october"), t("countdown.november"), t("countdown.december"),
];

/** "24 March", "30–31 December". */
export function formatMeetingDays(meeting: MeetingDate): string {
  const month = months()[Number(meeting.start.slice(5, 7)) - 1]!;
  const first = Number(meeting.start.slice(8));
  const last = Number(meeting.end.slice(8));
  return first === last ? t("countdown.one-day", { day: first, month }) : t("countdown.day-range", { first, last, month });
}

/** "Quarterly meeting in 12 days, on 24 March." */
export function describeCountdown(countdown: Countdown): string {
  const what = countdown.kind === "yearly" ? t("countdown.yearly") : t("countdown.quarterly");
  const when = formatMeetingDays(countdown);
  if (countdown.daysUntil === 0) return t("countdown.today", { what });
  if (countdown.daysUntil === 1) return t("countdown.tomorrow", { what, when });
  return t("countdown.days", { what, days: countdown.daysUntil, when });
}
