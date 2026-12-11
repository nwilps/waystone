/**
 * DEV-TOOLS (ADR-0022): what the dev commands in `src-tauri/src/dev.rs`
 * return. Temporary.
 */
import type { Meeting } from "../data/types.ts";

export interface DevStatus {
  /** A debug build started with `npm run app:dev`. */
  readonly enabled: boolean;
  /** A scratch run has the database: nothing done now is kept. */
  readonly scratch: boolean;
  /** What "Reset the current meeting" would remove, if anything. */
  readonly resetTarget: { readonly meeting: Meeting; readonly onboarding: boolean } | null;
}

export interface DevOutcome {
  readonly said: string;
  /** The copy made first, in the backups folder. */
  readonly backup: string | null;
  readonly rowsRemoved: number;
}
