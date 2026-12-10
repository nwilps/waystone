-- A meeting is never silently lost (ADR-0019). One whose days pass without it
-- being started keeps being offered until it is held or the user skips it,
-- saying why. The rules at the top of 0001 hold here too: random text IDs, a
-- device ID on every row that will sync, append-only history, local days.

-- A meeting the user chose not to hold, kept by its kind and period like the
-- meeting row it stands in for. Once skipped it stays skipped: the record is
-- part of the history, as a held meeting's is.
CREATE TABLE meeting_skips (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  kind TEXT NOT NULL CHECK (kind IN ('yearly', 'quarterly')),
  period_start TEXT NOT NULL CHECK (period_start GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  period_end TEXT NOT NULL CHECK (period_end GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  skipped_at TEXT NOT NULL,
  device_id TEXT NOT NULL,
  CHECK (period_start <= period_end),
  UNIQUE (kind, period_start)
) STRICT;

CREATE TRIGGER meeting_skips_no_update BEFORE UPDATE ON meeting_skips BEGIN SELECT RAISE(ABORT, 'A skipped meeting stays skipped.'); END;
CREATE TRIGGER meeting_skips_no_delete BEFORE DELETE ON meeting_skips BEGIN SELECT RAISE(ABORT, 'A skipped meeting stays skipped.'); END;
