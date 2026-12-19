/**
 * What the data commands send and take. They mirror the serde structs in
 * `src-tauri/src/store.rs` (camelCase on the wire). Versions match the
 * scoring engine's shapes, so they can be scored as they are.
 */
import type { Day } from "../../../src/scoring/days.ts";
import type { CheckInValue, Level, Priority, StyleConfig } from "../../../src/scoring/types.ts";
import type { Appearance } from "../logic/theme.ts";

export type { CheckInValue, Day, Level, Priority, StyleConfig };

export interface Profile {
  readonly name: string | null;
  readonly birthday: Day | null;
  /** The faith and spirituality preference (ADR-0021); null until answered. */
  readonly faith: Faith | null;
  /** With "faith": a tradition's questions on top ("christian"), or null for general. */
  readonly tradition: string | null;
}

/** None, spiritual but not religious, or faith and God (ADR-0021). */
export type Faith = "none" | "spiritual" | "faith";

export interface FaithPreference {
  readonly faith: Faith;
  readonly tradition: string | null;
}

export interface Meeting {
  readonly id: string;
  readonly kind: "yearly" | "quarterly";
  readonly periodStart: Day;
  readonly periodEnd: Day;
  readonly startedAt: string;
  readonly finishedAt: string | null;
}

export interface StepReached {
  readonly step: string;
  readonly reachedAt: string;
}

export interface Onboarding {
  readonly meeting: Meeting | null;
  readonly steps: readonly StepReached[];
}

export interface Answer {
  readonly bucket: string;
  readonly prompt: string;
  readonly answer: string;
  readonly updatedAt: string;
}

/**
 * One moment, in one sentence (ADR-0024). A meeting's memories come from its
 * memory prompts; one added from the dashboard has no meeting. Every memory
 * carries the year it belongs to.
 */
export interface Memory {
  readonly id: string;
  /** Null for a memory added from the dashboard. */
  readonly meetingId: string | null;
  /** The memory prompt it answered, if any. */
  readonly spotId: string | null;
  readonly text: string;
  readonly year: number;
  /** False when it is hidden from the memory of the day, in Settings ▸ Memories (ADR-0038). */
  readonly onDashboard: boolean;
  /** Retired in Settings ▸ Memories (ADR-0038): kept, but no longer shown. */
  readonly retired: boolean;
  readonly createdAt: string;
}

export interface NewMemory {
  readonly meetingId?: string | null;
  readonly spotId?: string | null;
  readonly text: string;
  /** Defaults to the year under review at a meeting; needed without one. */
  readonly year?: number | null;
  readonly onDashboard?: boolean;
}

/** Where a meeting's memory prompt falls, drawn once when it starts (ADR-0024). */
export interface MemorySpot {
  readonly id: string;
  readonly meetingId: string;
  /** After which question or reflection, counting from 0. */
  readonly position: number;
  /** The kind of memory it nudges toward ("a small one"). */
  readonly nudge: string;
  readonly drawnAt: string;
}

export interface NewMemorySpot {
  readonly position: number;
  readonly nudge: string;
}

/** A draft kept while something is still being decided (ADR-0014). */
export interface Draft {
  readonly key: string;
  readonly text: string;
}

export type FeltScope = "overall" | "category" | "goal";

export interface FeltScore {
  readonly scope: FeltScope;
  readonly categoryId: string | null;
  readonly goalId: string | null;
  readonly score: number;
  readonly note: string | null;
  readonly enteredAt: string;
}

/** A felt score to commit: the scope and what it is for, with its score (ADR-0023). */
export interface FeltToCommit {
  readonly scope: FeltScope;
  readonly categoryId?: string | null;
  readonly goalId?: string | null;
  readonly score: number;
  readonly note?: string | null;
}

export interface NewFeltScore {
  readonly meetingId: string;
  readonly scope: FeltScope;
  readonly categoryId?: string | null;
  readonly goalId?: string | null;
  readonly score: number;
  readonly note?: string | null;
}

/** Common to every dated version (ADR-0005). */
export interface VersionStamp {
  readonly id: string;
  readonly effectiveOn: Day;
  readonly retired: boolean;
  readonly reason?: string;
  readonly meetingId?: string;
  readonly recordedAt: string;
}

/** What a new version says about itself: when it takes effect, and why. */
export interface Change {
  readonly effectiveOn: Day;
  readonly retired?: boolean;
  readonly reason?: string | null;
  readonly meetingId?: string | null;
}

export interface CategoryVersion extends VersionStamp {
  readonly name: string;
  readonly level: Level;
  readonly tasksPriority: Priority;
}

export interface Category {
  readonly id: string;
  readonly createdAt: string;
  readonly versions: readonly CategoryVersion[];
}

export interface NewCategoryVersion extends Change {
  /** Null creates the category. */
  readonly categoryId: string | null;
  readonly name: string;
  readonly level: Level;
  readonly tasksPriority?: Priority;
}

export type GoalStyle = StyleConfig["style"];

export interface GoalVersion extends VersionStamp {
  readonly categoryId: string;
  readonly name: string;
  readonly priority: Priority;
  readonly elevated: boolean;
  readonly style: GoalStyle;
  readonly config: StyleConfig;
}

export interface Goal {
  readonly id: string;
  readonly createdAt: string;
  readonly versions: readonly GoalVersion[];
}

export interface NewGoalVersion extends Change {
  /** Null creates the goal. */
  readonly goalId: string | null;
  readonly categoryId: string;
  readonly name: string;
  readonly priority: Priority;
  readonly elevated?: boolean;
  readonly style: GoalStyle;
  readonly config: StyleConfig;
}

export interface SignalVersion extends VersionStamp {
  readonly name: string;
}

export interface Signal {
  readonly id: string;
  readonly createdAt: string;
  readonly versions: readonly SignalVersion[];
}

export interface NewSignalVersion extends Change {
  readonly signalId: string | null;
  readonly name: string;
}

export type TrajectoryKind = "vision" | "ten-year" | "five-year" | "stepping-stone";

export interface TrajectoryVersion extends VersionStamp {
  readonly text: string;
  readonly position: number;
}

/** A stepping stone's stage (ADR-0025): now to five years, or five to ten. */
export type StoneStage = "near" | "far";

export interface TrajectoryItem {
  readonly id: string;
  readonly kind: TrajectoryKind;
  /** A vision or mark's area line (ADR-0025); null for the whole-life one. */
  readonly categoryId: string | null;
  /** A stepping stone's stage; null for the vision and the marks. */
  readonly stage: StoneStage | null;
  readonly createdAt: string;
  readonly versions: readonly TrajectoryVersion[];
}

export interface NewTrajectoryVersion extends Change {
  /** Null creates a stepping stone, or finds the one vision or mark of its kind and area. */
  readonly itemId: string | null;
  readonly kind: TrajectoryKind;
  /** A vision or mark's area; none for the whole-life line. Fixed once created. */
  readonly categoryId?: string | null;
  /** Needed to create a stepping stone; fixed once created. At most three live stones a stage. */
  readonly stage?: StoneStage | null;
  readonly text: string;
  readonly position?: number;
}

export type TaskStatus = "open" | "done" | "dropped";

export interface TaskVersion {
  readonly id: string;
  readonly title: string;
  readonly categoryId: string;
  readonly priority: Priority;
  /** 'YYYY-Qn' */
  readonly quarter: string;
  readonly dueOn: Day | null;
  readonly status: TaskStatus;
  readonly doneOn: Day | null;
  readonly reason: string | null;
  readonly meetingId: string | null;
  readonly recordedAt: string;
}

export interface Task {
  readonly id: string;
  readonly addedOn: Day;
  /** The meeting whose plan the task was part of (ADR-0011). */
  readonly plannedAt: string | null;
  readonly createdAt: string;
  readonly versions: readonly TaskVersion[];
}

export interface NewTaskVersion {
  /** Null adds the task. */
  readonly taskId: string | null;
  readonly addedOn?: Day | null;
  readonly plannedAt?: string | null;
  readonly title: string;
  readonly categoryId: string;
  readonly priority: Priority;
  readonly quarter: string;
  readonly dueOn?: Day | null;
  readonly status: TaskStatus;
  readonly doneOn?: Day | null;
  readonly reason?: string | null;
  readonly meetingId?: string | null;
}

export interface Focus {
  readonly quarter: string;
  readonly categoryId: string | null;
  readonly reason: string | null;
  readonly recordedAt: string;
}

/** A goal's current entry for a day: the newest row (ADR-0003). */
export interface CheckIn {
  readonly id: string;
  readonly goalId: string;
  readonly day: Day;
  readonly value: CheckInValue;
  readonly loggedAt: string;
}

export interface SignalRating {
  readonly id: string;
  readonly signalId: string;
  readonly day: Day;
  readonly rating: number | null;
  readonly loggedAt: string;
}

export interface Backup {
  readonly fileName: string;
  readonly kind: "daily" | "before-update" | "before-restore";
  readonly madeAt: string | null;
}

/** Where an update stands (`src-tauri/src/updates.rs`, ADR-0034). */
export interface UpdateStatus {
  /** This copy's version. */
  readonly current: string;
  readonly state: "unchecked" | "checking" | "up-to-date" | "available" | "downloading" | "ready" | "installing" | "failed";
  /** The newer version, once a check has found one. */
  readonly version?: string;
  /** How much of it has arrived, while downloading, when the server says how big it is. */
  readonly percent?: number;
  /** Which step failed, when `state` is "failed". "backup": the data couldn't be copied aside, so nothing was installed. */
  readonly failed?: "check" | "download" | "backup" | "install";
  /** Whether this copy can replace itself: not a `.deb`, and not a build that was never bundled. */
  readonly installable: boolean;
}

export interface MeetingState {
  readonly meeting: Meeting;
  readonly steps: readonly StepReached[];
}

/** A question as drawn from a pool (ADR-0004): its bucket is never shown. */
export interface DrawnQuestion {
  readonly bucket: string;
  readonly prompt: string;
}

export interface QuestionDraw extends DrawnQuestion {
  readonly meetingId: string;
  readonly position: number;
  readonly drawnAt: string;
}

/** Local settings: they stay on this device. */
export interface Settings {
  readonly reportFolder: string | null;
  /** Lets the next meeting start before its days, for trying it out. */
  readonly earlyMeetings: boolean;
  /** Whether the first check-in has offered Signals yet (they are no longer set up at the onboarding). */
  readonly signalsOffered: boolean;
  /** Light, dark, or following the system's setting (docs/design/visual-pass.md). */
  readonly appearance: Appearance;
}

/** Waystone's own copy of a report (ADR-0002). */
export interface ReportCopy {
  readonly meetingId: string;
  readonly fileName: string;
  readonly markdown: string;
  readonly writtenAt: string;
}

/** What came of writing a report out: the file, or why not. Neither means no folder is set. */
export interface ReportWrite {
  readonly fileName: string;
  readonly path: string | null;
  readonly problem: string | null;
}

/** A meeting just finished, and what came of writing its report out. */
export interface FinishedMeeting {
  readonly meeting: Meeting;
  readonly report: ReportWrite;
}

/** A meeting the user chose not to hold, and why (ADR-0019). */
export interface MeetingSkip {
  readonly kind: Meeting["kind"];
  readonly periodStart: Day;
  readonly periodEnd: Day;
  readonly reason: string;
  readonly skippedAt: string;
}
