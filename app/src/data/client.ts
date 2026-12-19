/**
 * The page's only way to the data: one typed function per Tauri command in
 * `src-tauri/src/commands.rs`. There is no way to send SQL (ADR-0003).
 *
 * Tauri turns the Rust arguments' snake_case into camelCase here; structs
 * passed as `input` are camelCase already.
 */
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import type * as T from "./types.ts";
import { copyFrom } from "../logic/copy.ts";
import type { Appearance } from "../logic/theme.ts";
import { ownAreas } from "../logic/tasks-area.ts";
import { isPreviewing } from "../logic/today.ts";
import type { DevOutcome, DevStatus } from "../dev/types.ts"; // DEV-TOOLS (ADR-0022): temporary.

export type Invoke = <R>(command: string, args?: Record<string, unknown>) => Promise<R>;

/**
 * DEV-TOOLS (ADR-0029): set by Edit words, in a dev build only, while it is
 * on: takes its invisible marks off everything sent to the shell, so no mark
 * is ever saved. Always null in a build for real use.
 */
export const devSend: { clean: (<V>(value: V) => V) | null } = { clean: null };

const t = copyFrom("interface/everyday.txt");

/** Commands that only read, or open a folder: the only ones sent while a date is previewed. */
const READS_TOO = new Set(["dev_status", "dev_read_content", "open_data_folder"]);
export const onlyReads = (command: string) => command.startsWith("get_") || command.startsWith("list_") || READS_TOO.has(command);

/** A write refused while a date is previewed (ADR-0031): it never reached the shell. */
export class PreviewRefusal extends Error {}

export function createClient(send: Invoke = tauriInvoke) {
  const invoke: Invoke = (command, args) => {
    // Preview a date (ADR-0031, dev mode only): nothing done on a previewed day is kept.
    // Anything not known to only read is refused, a new command included.
    if (import.meta.env.DEV && isPreviewing() && !onlyReads(command)) return Promise.reject(new PreviewRefusal(t("dev.preview-not-kept")));
    return send(command, import.meta.env.DEV && devSend.clean && args ? devSend.clean(args) : args);
  };
  const allCategories = () => invoke<T.Category[]>("list_categories");
  return {
    getProfile: () => invoke<T.Profile>("get_profile"),
    setProfile: (name: string, birthday: T.Day) => invoke<T.Profile>("set_profile", { name, birthday }),
    /** The faith and spirituality preference (ADR-0021); `tradition` only with "faith". */
    setFaith: (faith: T.Faith, tradition: string | null) => invoke<T.Profile>("set_faith", { faith, tradition }),

    getOnboarding: () => invoke<T.Onboarding>("get_onboarding"),
    beginOnboarding: (periodStart: T.Day, periodEnd: T.Day) =>
      invoke<T.Onboarding>("begin_onboarding", { periodStart, periodEnd }),
    reachStep: (meetingId: string, step: string) => invoke<T.StepReached>("reach_step", { meetingId, step }),
    finishMeeting: (meetingId: string) => invoke<T.Meeting>("finish_meeting", { meetingId }),
    /** Marks a meeting finished and keeps its report together (ADR-0002), then writes the file. */
    finishMeetingWithReport: (meetingId: string, fileName: string, markdown: string) =>
      invoke<T.FinishedMeeting>("finish_meeting_with_report", { meetingId, fileName, markdown }),

    listAnswers: (meetingId: string) => invoke<T.Answer[]>("list_answers", { meetingId }),
    saveAnswer: (meetingId: string, bucket: string, prompt: string, answer: string) =>
      invoke<void>("save_answer", { meetingId, bucket, prompt, answer }),

    listMemories: (meetingId: string) => invoke<T.Memory[]>("list_memories", { meetingId }),
    /** Every memory, from every meeting and the dashboard, newest first (ADR-0024). */
    listAllMemories: () => invoke<T.Memory[]>("list_all_memories"),
    addMemory: (input: T.NewMemory) => invoke<T.Memory>("add_memory", { input }),
    /** A memory's words, and its year when given. Fixed once its meeting is over. */
    editMemory: (id: string, text: string, year?: number | null) => invoke<void>("edit_memory", { id, text, year: year ?? null }),
    /** Whether the memory may be the dashboard's memory of the day; changeable any time. */
    setMemoryOnDashboard: (id: string, on: boolean) => invoke<void>("set_memory_on_dashboard", { id, on }),
    /** Retires a memory from Settings (ADR-0038): kept, no longer shown. Why is optional. */
    retireMemory: (id: string, reason: string | null) => invoke<void>("retire_memory", { id, reason }),
    removeMemory: (id: string) => invoke<void>("remove_memory", { id }),
    listMemorySpots: (meetingId: string) => invoke<T.MemorySpot[]>("list_memory_spots", { meetingId }),
    /** Saves a meeting's memory prompts once; later calls return the first ones. */
    saveMemorySpots: (meetingId: string, spots: readonly T.NewMemorySpot[]) =>
      invoke<T.MemorySpot[]>("save_memory_spots", { meetingId, spots }),

    listFeltScores: (meetingId: string) => invoke<T.FeltScore[]>("list_felt_scores", { meetingId }),
    enterFeltScore: (input: T.NewFeltScore) => invoke<T.FeltScore>("enter_felt_score", { input }),
    /**
     * Sets felt scores for good (ADR-0023): enters each one not already set
     * and clears the meeting's felt drafts (`felt:<meetingId>:…`), together
     * or not at all. Returns every felt score of the meeting.
     */
    commitFeltScores: (meetingId: string, scores: readonly T.FeltToCommit[]) =>
      invoke<T.FeltScore[]>("commit_felt_scores", { meetingId, scores }),

    getDraft: (key: string) => invoke<string | null>("get_draft", { key }),
    saveDraft: (key: string, text: string | null) => invoke<void>("save_draft", { key, text }),
    /** Every draft whose key starts with `prefix`. */
    listDrafts: (prefix: string) => invoke<T.Draft[]>("list_drafts", { prefix }),

    /** Your areas: never the Tasks area (ADR-0038). */
    listCategories: async () => ownAreas((await allCategories()) ?? []),
    /** Your areas and the Tasks area, last: for scoring, the tasks, and editing one. */
    listAllCategories: allCategories,
    saveCategoryVersion: (input: T.NewCategoryVersion) => invoke<T.Category>("save_category_version", { input }),
    listGoals: () => invoke<T.Goal[]>("list_goals"),
    saveGoalVersion: (input: T.NewGoalVersion) => invoke<T.Goal>("save_goal_version", { input }),
    listSignals: () => invoke<T.Signal[]>("list_signals"),
    saveSignalVersion: (input: T.NewSignalVersion) => invoke<T.Signal>("save_signal_version", { input }),
    listTrajectory: () => invoke<T.TrajectoryItem[]>("list_trajectory"),
    saveTrajectoryVersion: (input: T.NewTrajectoryVersion) =>
      invoke<T.TrajectoryItem>("save_trajectory_version", { input }),
    listTasks: () => invoke<T.Task[]>("list_tasks"),
    saveTaskVersion: (input: T.NewTaskVersion) => invoke<T.Task>("save_task_version", { input }),
    getFocus: (quarter: string) => invoke<T.Focus | null>("get_focus", { quarter }),
    chooseFocus: (quarter: string, categoryId: string | null, reason?: string | null, meetingId?: string | null) =>
      invoke<T.Focus>("choose_focus", { quarter, categoryId, reason: reason ?? null, meetingId: meetingId ?? null }),

    listCheckIns: (start: T.Day, end: T.Day) => invoke<T.CheckIn[]>("list_check_ins", { start, end }),
    logCheckIn: (goalId: string, day: T.Day, value: T.CheckInValue) =>
      invoke<T.CheckIn>("log_check_in", { goalId, day, value }),
    listSignalRatings: (start: T.Day, end: T.Day) => invoke<T.SignalRating[]>("list_signal_ratings", { start, end }),
    rateSignal: (signalId: string, day: T.Day, rating: number | null) =>
      invoke<T.SignalRating>("rate_signal", { signalId, day, rating }),

    listBackups: () => invoke<T.Backup[]>("list_backups"),
    /** Why the automatic backup failed when Waystone opened, or null. */
    getBackupProblem: () => invoke<string | null>("get_backup_problem"),
    restoreBackup: (fileName: string) => invoke<void>("restore_backup", { fileName }),
    /** Asks where to save, then zips everything there. Null when cancelled. */
    backUp: (today: T.Day) => invoke<string | null>("back_up", { today }),
    openDataFolder: () => invoke<void>("open_data_folder"),

    listMeetings: () => invoke<T.Meeting[]>("list_meetings"),
    getMeeting: (meetingId: string) => invoke<T.MeetingState>("get_meeting", { meetingId }),
    beginMeeting: (kind: T.Meeting["kind"], periodStart: T.Day, periodEnd: T.Day) =>
      invoke<T.MeetingState>("begin_meeting", { kind, periodStart, periodEnd }),
    listMeetingSkips: () => invoke<T.MeetingSkip[]>("list_meeting_skips"),
    skipMeeting: (kind: T.Meeting["kind"], periodStart: T.Day, periodEnd: T.Day, reason: string) =>
      invoke<T.MeetingSkip>("skip_meeting", { kind, periodStart, periodEnd, reason }),
    listQuestionDraws: (kind: T.Meeting["kind"]) => invoke<T.QuestionDraw[]>("list_question_draws", { kind }),
    saveQuestionDraw: (meetingId: string, questions: readonly T.DrawnQuestion[]) =>
      invoke<T.QuestionDraw[]>("save_question_draw", { meetingId, questions }),

    getSettings: () => invoke<T.Settings>("get_settings"),
    setReportFolder: (folder: string | null) => invoke<T.Settings>("set_report_folder", { folder }),
    chooseReportFolder: () => invoke<T.Settings>("choose_report_folder"),
    setEarlyMeetings: (on: boolean) => invoke<T.Settings>("set_early_meetings", { on }),
    setAppearance: (appearance: Appearance) => invoke<T.Settings>("set_appearance", { appearance }),
    setSignalsOffered: (on: boolean) => invoke<T.Settings>("set_signals_offered", { on }),

    listReports: () => invoke<T.ReportCopy[]>("list_reports"),
    saveReport: (meetingId: string, fileName: string, markdown: string) =>
      invoke<T.ReportWrite>("save_report", { meetingId, fileName, markdown }),
    writeReportAgain: (meetingId: string) => invoke<T.ReportWrite>("write_report_again", { meetingId }),

    // Updates (ADR-0034): only `getUpdateStatus` runs without a click, and it never goes online.
    getUpdateStatus: () => invoke<T.UpdateStatus>("get_update_status"),
    updateCheck: () => invoke<T.UpdateStatus>("update_check"),
    updateDownload: () => invoke<T.UpdateStatus>("update_download"),
    /** Backs the data up, then installs and restarts. Does not come back when it works. */
    updateInstall: () => invoke<void>("update_install"),

    // DEV-TOOLS (ADR-0022): temporary; remove with app/src/dev/. Every one
    // but devStatus refuses unless Waystone runs with npm run app:dev.
    devStatus: () => invoke<DevStatus>("dev_status"),
    devResetCurrentMeeting: () => invoke<DevOutcome>("dev_reset_current_meeting"),
    devWipeEverything: () => invoke<DevOutcome>("dev_wipe_everything"),
    devBeginScratch: (copy: boolean) => invoke<void>("dev_begin_scratch", { copy }),
    devEndScratch: () => invoke<void>("dev_end_scratch"),
    /** Asks where to save, never over a file. Null when cancelled. */
    devSaveFlowMap: (markdown: string) => invoke<string | null>("dev_save_flow_map", { markdown }),
    // DEV-TOOLS (ADR-0027): the wording editor, only inside the repo's content/ folder.
    devReadContent: (path: string) => invoke<string>("dev_read_content", { path }),
    /** Writes all or none: refused if any file no longer holds what it is `expected` to. */
    devWriteContent: (files: readonly { path: string; text: string; expected: string }[]) => invoke<void>("dev_write_content", { files }),
  };
}

export type Client = ReturnType<typeof createClient>;
