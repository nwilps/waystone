-- The Tasks area, and memories looked after in Settings (ADR-0038).
--
-- The Tasks area holds the one-offs that belong to no area of your own: a
-- task added from the dashboard lands there. It is Waystone's own, not
-- yours, so it is never shown as an area, never renamed, re-levelled or
-- retired, and never holds a goal, a felt score or the focus. It is Light,
-- for good.
--
-- Unlike every other row, its ID is fixed ('tasks') and so is everything
-- else about it, the device included: every device makes exactly the same
-- two rows, so syncing them is a no-op (ADR-0003). Its moments are long
-- before any real data, so it stood at every reveal ever taken (`asOf`) and
-- a reset of the newest meeting never removes it.
INSERT INTO categories (id, created_at, device_id)
VALUES ('tasks', '1900-01-01T00:00:00.000Z', 'waystone');
INSERT INTO category_versions (id, category_id, effective_on, name, level, tasks_priority, retired, recorded_at, device_id)
VALUES ('tasks', 'tasks', '1900-01-01', 'Tasks', 'Light', 'Medium', 0, '1900-01-01T00:00:00.000Z', 'waystone');

CREATE TRIGGER tasks_area_fixed BEFORE INSERT ON category_versions
WHEN NEW.category_id = 'tasks' AND NEW.id <> 'tasks'
BEGIN SELECT RAISE(ABORT, 'The Tasks area is Waystone''s own and never changes.'); END;

CREATE TRIGGER tasks_area_no_goals BEFORE INSERT ON goal_versions
WHEN NEW.category_id = 'tasks'
BEGIN SELECT RAISE(ABORT, 'The Tasks area holds tasks only.'); END;

CREATE TRIGGER tasks_area_no_felt_score BEFORE INSERT ON felt_scores
WHEN NEW.category_id = 'tasks'
BEGIN SELECT RAISE(ABORT, 'The Tasks area has no felt score.'); END;

CREATE TRIGGER tasks_area_no_focus BEFORE INSERT ON focus_choices
WHEN NEW.category_id = 'tasks'
BEGIN SELECT RAISE(ABORT, 'The Tasks area can''t be the focus.'); END;

CREATE TRIGGER tasks_area_no_trajectory BEFORE INSERT ON trajectory_items
WHEN NEW.category_id = 'tasks'
BEGIN SELECT RAISE(ABORT, 'The Tasks area has no trajectory.'); END;

-- Memories in Settings: each can be changed, kept out of the memory of the
-- day (`on_dashboard`, kept since 0006) and retired, with why if you like.
-- A retired memory stays in the database and in the reports already
-- written; it is only no longer shown.
ALTER TABLE memories ADD COLUMN retired_at TEXT;
ALTER TABLE memories ADD COLUMN retire_reason TEXT;

-- The flag is read again, from Settings. Since 2026-12-14 every memory could
-- be the memory of the day and an older flag was let go, so each starts in
-- the rotation, as it has been.
UPDATE memories SET on_dashboard = 1 WHERE on_dashboard = 0;

-- A meeting's memories could not be changed once it was over; now each can
-- be, from Settings, like one added from the dashboard. The report written
-- at the meeting keeps the words as they were (ADR-0002). Where a memory
-- came from still never changes, and none is ever deleted once its meeting
-- is over: it is retired instead.
DROP TRIGGER memories_fixed_update;
