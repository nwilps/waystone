-- The first meeting's plan starts Waystone's history (ADR-0039): nothing
-- planned in it belongs to a quarter before the plan's first. Up to 0.1.4,
-- when January 1st fell on a Friday, Saturday or Sunday (2027 does), its
-- tasks were filed in the quarter that week belongs to by the Thursday rule
-- (ADR-0007): the old year's Q4, which no meeting ever reviews. This puts
-- them in the plan's first quarter, once, when the new version first opens.
--
-- Nothing is edited: each task moved gets one new version (ADR-0005), the
-- same in everything but its quarter and its why. Due dates stay. A task
-- already in the first quarter or a later one is left alone, and so is a
-- dropped one, which counts nowhere and whose last version says when and why
-- it was dropped.

-- The first meeting's id and its plan's first quarter, as `firstQuarter` in
-- app/src/logic/onboarding.ts works it out: the plan begins the day after the
-- period looked back on, and its first quarter is that day's by the Thursday
-- rule or by the calendar, whichever is later. ('weekday 0' is the Sunday
-- ending the day's week; three days before it is the week's Thursday.)
CREATE TEMP TABLE first_plan AS
SELECT id, max(
  strftime('%Y', thursday) || '-Q' || ((CAST(strftime('%m', thursday) AS INTEGER) + 2) / 3),
  strftime('%Y', starts) || '-Q' || ((CAST(strftime('%m', starts) AS INTEGER) + 2) / 3)
) AS quarter
FROM (
  SELECT id, date(period_end, '+1 day') AS starts, date(period_end, '+1 day', 'weekday 0', '-3 days') AS thursday
  FROM meetings WHERE kind = 'yearly' ORDER BY started_at, id LIMIT 1
);

-- Recorded now, or just after the version it follows if this device's clock
-- has since gone back, so the new version is always the newest.
INSERT INTO task_versions (task_id, title, category_id, priority, quarter, due_on, status, done_on, reason, recorded_at, device_id)
SELECT v.task_id, v.title, v.category_id, v.priority, p.quarter, v.due_on, v.status, v.done_on,
       'Planned at the first meeting, so it counts in the first quarter.',
       max(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', v.recorded_at, '+1 second')),
       (SELECT id FROM this_device)
FROM first_plan p
JOIN tasks t ON t.meeting_id = p.id
JOIN task_versions v ON v.task_id = t.id
WHERE v.quarter < p.quarter
  AND v.status <> 'dropped'
  AND NOT EXISTS (
    SELECT 1 FROM task_versions n
    WHERE n.task_id = v.task_id
      AND (n.recorded_at > v.recorded_at OR (n.recorded_at = v.recorded_at AND n.id > v.id))
  );

-- The focus chosen there, the same: a first meeting held on one of those
-- January days filed it in the old year's Q4 too. Left alone if the first
-- quarter already has one.
INSERT INTO focus_choices (quarter, category_id, reason, meeting_id, recorded_at, device_id)
SELECT p.quarter, f.category_id, f.reason, f.meeting_id,
       max(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', f.recorded_at, '+1 second')),
       (SELECT id FROM this_device)
FROM first_plan p
JOIN focus_choices f ON f.meeting_id = p.id
WHERE f.quarter < p.quarter
  AND NOT EXISTS (SELECT 1 FROM focus_choices n WHERE n.quarter = p.quarter)
ORDER BY f.recorded_at DESC, f.id DESC
LIMIT 1;

DROP TABLE first_plan;
