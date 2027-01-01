import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { firstQuarter } from "../../app/src/logic/onboarding.ts";

// The same SQL files the Rust shell applies (`src-tauri/src/database.rs`), run
// here against an in-memory SQLite. `migrate` mirrors the Rust runner: each
// migration once, in its own transaction, recorded with its number.
const dir = "src-tauri/migrations";
const migrations = readdirSync(dir)
  .filter((name) => /^\d{4}_.+\.sql$/.test(name))
  .sort()
  .map((name) => ({
    version: Number(name.slice(0, 4)),
    name: name.slice(5, -4),
    sql: readFileSync(join(dir, name), "utf8"),
  }));

function migrate(db: DatabaseSync, upTo = Infinity): number {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL) STRICT;`);
  let current = Number(
    (db.prepare("SELECT coalesce(max(version), 0) AS v FROM schema_migrations").get() as { v: number }).v,
  );
  for (const m of migrations) {
    if (m.version <= current || m.version > upTo) continue;
    db.exec("BEGIN");
    try {
      db.exec(m.sql);
      db.prepare("INSERT INTO schema_migrations VALUES (?, ?, 't')").run(m.version, m.name);
      db.exec(`PRAGMA user_version = ${m.version}`);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    current = m.version;
  }
  return current;
}

let db: DatabaseSync;
const T = "2027-01-04T08:00:00.000Z";

function seedGoal(): void {
  db.exec(`
    INSERT INTO categories (id, created_at, device_id) VALUES ('fitness', '${T}', 'laptop');
    INSERT INTO category_versions (category_id, effective_on, name, level, recorded_at, device_id)
    VALUES ('fitness', '2027-01-04', 'Fitness', 'Core', '${T}', 'laptop');
    INSERT INTO goals (id, created_at, device_id) VALUES ('workouts', '${T}', 'laptop');
    INSERT INTO goal_versions (goal_id, effective_on, category_id, name, style, style_config, recorded_at, device_id)
    VALUES ('workouts', '2027-01-04', 'fitness', 'Work out', 'frequency', '{"per":"week","times":4}', '${T}', 'laptop');
  `);
}

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  migrate(db);
});

describe("migrations", () => {
  it("are numbered 1, 2, 3… with no gaps", () => {
    expect(migrations.map((m) => m.version)).toEqual(migrations.map((_, i) => i + 1));
  });

  it("bring an empty database to the newest version, and running again changes nothing", () => {
    const newest = migrations.at(-1)!.version;
    expect((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version).toBe(newest);
    expect(migrate(db)).toBe(newest);
    expect(db.prepare("SELECT count(*) AS n FROM schema_migrations").get()).toEqual({ n: newest });
  });

  it("leave a fresh install empty but for its device ID and the Tasks area: no example or dev data", () => {
    const tables = (db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((t) => t.name);
    expect(tables.length).toBeGreaterThan(10);
    const seeded: Record<string, number> = { this_device: 1, schema_migrations: migrations.length, categories: 1, category_versions: 1 };
    for (const table of tables) {
      const { n } = db.prepare(`SELECT count(*) AS n FROM "${table}"`).get() as { n: number };
      expect(n, table).toBe(seeded[table] ?? 0);
    }
  });

  it("create every table the decisions need", () => {
    const tables = (db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all() as { name: string }[]).map(
      (row) => row.name,
    );
    expect(tables).toEqual(
      expect.arrayContaining([
        "this_device", "settings", "meetings", "categories", "category_versions", "goals", "goal_versions",
        "check_ins", "signals", "signal_versions", "signal_ratings", "tasks", "task_versions", "focus_choices",
        "felt_scores", "reports", "profile_entries", "meeting_steps", "meeting_answers", "memories",
        "trajectory_items", "trajectory_versions", "drafts", "question_draws", "meeting_skips", "memory_spots",
      ]),
    );
  });

  it("give the database one random device ID", () => {
    const rows = db.prepare("SELECT id FROM this_device").all() as { id: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("check-ins (ADR-0003)", () => {
  beforeEach(seedGoal);

  const log = (id: string, day: string, value: string, at: string) =>
    db
      .prepare("INSERT INTO check_ins (id, goal_id, day, value, logged_at, device_id) VALUES (?, 'workouts', ?, ?, ?, 'laptop')")
      .run(id, day, value, at);

  it("are never edited or deleted", () => {
    log("a", "2027-01-04", '{"count":1}', T);
    expect(() => db.exec(`UPDATE check_ins SET value = '{"count":0}'`)).toThrow(/never edited/);
    expect(() => db.exec("DELETE FROM check_ins")).toThrow(/never deleted/);
  });

  it("are corrected by a newer row, and the newest for each day wins", () => {
    log("a", "2027-01-04", '{"count":0}', "2027-01-04T20:00:00.000Z");
    log("b", "2027-01-04", '{"count":1}', "2027-01-05T07:00:00.000Z");
    log("c", "2027-01-05", '{"count":1}', "2027-01-05T20:00:00.000Z");
    const current = db.prepare("SELECT id FROM check_ins_current ORDER BY day").all();
    expect(current).toEqual([{ id: "b" }, { id: "c" }]);
    expect(db.prepare("SELECT count(*) AS n FROM check_ins").get()).toEqual({ n: 3 });
  });

  it("refuse a value that isn't JSON or a day that isn't a date", () => {
    expect(() => log("a", "2027-01-04", "one", T)).toThrow();
    expect(() => log("b", "Jan 4", '{"count":1}', T)).toThrow();
  });

  it("refuse a goal that doesn't exist", () => {
    expect(() =>
      db.exec(`INSERT INTO check_ins (goal_id, day, value, logged_at, device_id) VALUES ('nope', '2027-01-04', '1', '${T}', 'd')`),
    ).toThrow(/FOREIGN KEY/);
  });

  it("get a random ID when the app gives none", () => {
    db.exec(`INSERT INTO check_ins (goal_id, day, value, logged_at, device_id) VALUES ('workouts', '2027-01-04', '1', '${T}', 'd')`);
    expect((db.prepare("SELECT id FROM check_ins").get() as { id: string }).id).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("history (ADR-0005)", () => {
  beforeEach(seedGoal);

  it("keeps old versions as they were", () => {
    expect(() => db.exec("UPDATE goal_versions SET name = 'Run'")).toThrow(/kept as they were/);
    expect(() => db.exec("DELETE FROM category_versions")).toThrow(/kept as they were/);
    expect(() => db.exec("DELETE FROM goals")).toThrow(/never deleted/);
  });

  it("asks a reason to retire, and a reason for any change at a meeting", () => {
    const retire = (reason: string | null) =>
      db
        .prepare(
          `INSERT INTO goal_versions (goal_id, effective_on, category_id, name, style, style_config, retired, reason, recorded_at, device_id)
           VALUES ('workouts', '2027-02-12', 'fitness', 'Work out', 'frequency', '{}', 1, ?, ?, 'laptop')`,
        )
        .run(reason, T);
    expect(() => retire(null)).toThrow(/CHECK/);
    expect(() => retire("Swapped for running")).not.toThrow();

    db.exec(`INSERT INTO meetings (id, kind, period_start, period_end, started_at, device_id)
             VALUES ('q1', 'quarterly', '2027-01-04', '2027-04-04', '${T}', 'laptop')`);
    expect(() =>
      db.exec(`INSERT INTO category_versions (category_id, effective_on, name, level, meeting_id, recorded_at, device_id)
               VALUES ('fitness', '2027-04-05', 'Fitness', 'Light', 'q1', '${T}', 'laptop')`),
    ).toThrow(/CHECK/);
  });

  it("refuses unknown levels and priorities", () => {
    expect(() =>
      db.exec(`INSERT INTO category_versions (category_id, effective_on, name, level, recorded_at, device_id)
               VALUES ('fitness', '2027-01-05', 'Fitness', 'Urgent', '${T}', 'laptop')`),
    ).toThrow(/CHECK/);
  });
});

describe("meetings, felt scores and reports (ADR-0002, ADR-0010)", () => {
  beforeEach(() => {
    seedGoal();
    db.exec(`INSERT INTO meetings (id, kind, period_start, period_end, started_at, device_id)
             VALUES ('q1', 'quarterly', '2027-01-04', '2027-04-04', '${T}', 'laptop')`);
  });

  it("finish a meeting once, then never change it", () => {
    db.exec(`UPDATE meetings SET finished_at = '${T}'`);
    expect(() => db.exec(`UPDATE meetings SET finished_at = '2027-05-01T00:00:00.000Z'`)).toThrow(/only changes once/);
    expect(() => db.exec("DELETE FROM meetings")).toThrow(/never deleted/);
  });

  it("lock a felt score once entered, and take one per thing per meeting", () => {
    const felt = (scope: string, category: string | null, goal: string | null) =>
      db
        .prepare(
          `INSERT INTO felt_scores (meeting_id, scope, category_id, goal_id, score, entered_at, device_id)
           VALUES ('q1', ?, ?, ?, 70, ?, 'laptop')`,
        )
        .run(scope, category, goal, T);
    felt("overall", null, null);
    felt("category", "fitness", null);
    felt("goal", null, "workouts");
    expect(() => felt("overall", null, null)).toThrow(/UNIQUE/);
    expect(() => felt("goal", "fitness", "workouts")).toThrow(/CHECK/);
    expect(() => db.exec("UPDATE felt_scores SET score = 90")).toThrow(/lock/);
    expect(() => db.exec("DELETE FROM felt_scores")).toThrow(/lock/);
  });

  it("keep one untouched report copy per meeting", () => {
    const report = () =>
      db.exec(`INSERT INTO reports (meeting_id, file_name, markdown, written_at, device_id)
               VALUES ('q1', '2027-Q1.md', '# Q1', '${T}', 'laptop')`);
    report();
    expect(report).toThrow(/UNIQUE/);
    expect(() => db.exec("UPDATE reports SET markdown = ''")).toThrow(/never changed/);
  });
});

describe("tasks and signals (ADR-0009, ADR-0011)", () => {
  beforeEach(seedGoal);

  it("record a done task only with the day it was done, and a dropped one only with a reason", () => {
    db.exec(`INSERT INTO tasks (id, added_on, created_at, device_id) VALUES ('taxes', '2027-01-04', '${T}', 'laptop')`);
    const version = (status: string, doneOn: string | null, reason: string | null) =>
      db
        .prepare(
          `INSERT INTO task_versions (task_id, title, category_id, quarter, status, done_on, reason, recorded_at, device_id)
           VALUES ('taxes', 'File the taxes', 'fitness', '2027-Q1', ?, ?, ?, ?, 'laptop')`,
        )
        .run(status, doneOn, reason, T);
    expect(() => version("done", null, null)).toThrow(/CHECK/);
    expect(() => version("dropped", null, null)).toThrow(/CHECK/);
    expect(() => version("done", "2027-02-01", null)).not.toThrow();
  });

  it("rate signals 1 to 10, newest per day wins", () => {
    db.exec(`INSERT INTO signals (id, created_at, device_id) VALUES ('energy', '${T}', 'laptop')`);
    const rate = (id: string, rating: number | null, at: string) =>
      db
        .prepare("INSERT INTO signal_ratings (id, signal_id, day, rating, logged_at, device_id) VALUES (?, 'energy', '2027-01-04', ?, ?, 'laptop')")
        .run(id, rating, at);
    expect(() => rate("x", 11, T)).toThrow(/CHECK/);
    rate("a", 6, "2027-01-04T08:00:00.000Z");
    rate("b", 8, "2027-01-04T21:00:00.000Z");
    expect(db.prepare("SELECT rating FROM signal_ratings_current").all()).toEqual([{ rating: 8 }]);
  });
});

describe("a Signal retired with no reason (migration 8, ADR-0036)", () => {
  const version = (id: string, retired: number, reason: string | null, meetingId: string | null = null) =>
    db
      .prepare(
        `INSERT INTO signal_versions (id, signal_id, effective_on, name, retired, reason, meeting_id, recorded_at, device_id)
         VALUES (?, 'energy', '2027-01-04', 'Energy', ?, ?, ?, '${T}', 'laptop')`,
      )
      .run(id, retired, reason, meetingId);

  it("keeps every version from before, as it was", () => {
    db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON");
    migrate(db, 7);
    db.exec(`INSERT INTO signals (id, created_at, device_id) VALUES ('energy', '${T}', 'laptop')`);
    version("before", 0, null);
    version("stopped", 1, "Example reason");
    expect(() => version("quiet", 1, null)).toThrow(/CHECK/);
    migrate(db);
    expect(db.prepare("SELECT id, retired, reason FROM signal_versions ORDER BY id").all()).toEqual([
      { id: "before", retired: 0, reason: null },
      { id: "stopped", retired: 1, reason: "Example reason" },
    ]);
  });

  it("lets one be retired with no reason, but not at a meeting, and still never edits a version", () => {
    db.exec(`INSERT INTO signals (id, created_at, device_id) VALUES ('energy', '${T}', 'laptop')`);
    expect(() => version("quiet", 1, null)).not.toThrow();
    expect(() => version("meeting", 0, null, "m")).toThrow(/CHECK/);
    expect(() => db.exec("UPDATE signal_versions SET name = 'Other'")).toThrow(/kept as they were/);
    expect(() => db.exec("DELETE FROM signal_versions")).toThrow(/kept as they were/);
  });
});

describe("onboarding and the dashboard (migration 2)", () => {
  beforeEach(() => {
    db.exec(`INSERT INTO meetings (id, kind, period_start, period_end, started_at, device_id)
             VALUES ('y1', 'yearly', '2025-12-29', '2027-01-03', '${T}', 'laptop')`);
  });

  it("keep the name and birthday as entries, newest wins", () => {
    const entry = (id: string, key: string, value: string, at: string) =>
      db.prepare("INSERT INTO profile_entries (id, key, value, recorded_at, device_id) VALUES (?, ?, ?, ?, 'laptop')").run(id, key, value, at);
    entry("a", "name", "Sam", "2026-12-30T08:00:00.000Z");
    entry("b", "name", "Sam Example", "2026-12-30T09:00:00.000Z");
    entry("c", "birthday", "1990-04-12", "2026-12-30T08:00:00.000Z");
    expect(db.prepare("SELECT key, value FROM profile_current ORDER BY key").all()).toEqual([
      { key: "birthday", value: "1990-04-12" },
      { key: "name", value: "Sam Example" },
    ]);
    expect(() => entry("d", "birthday", "12 April", T)).toThrow(/CHECK/);
    expect(() => entry("e", "name", "  ", T)).toThrow(/CHECK/);
    expect(() => db.exec("UPDATE profile_entries SET value = 'x'")).toThrow(/new entry/);
  });

  it("record each step reached, and never change them", () => {
    db.exec(`INSERT INTO meeting_steps (meeting_id, step, reached_at, device_id) VALUES ('y1', 'profile', '${T}', 'laptop')`);
    expect(() => db.exec("DELETE FROM meeting_steps")).toThrow(/as they happened/);
  });

  it("let answers and memories change while the meeting is open, and fix the answers once it ends", () => {
    db.exec(`INSERT INTO meeting_answers (meeting_id, bucket, prompt, answer, created_at, updated_at, device_id)
             VALUES ('y1', 'year', 'What surprised you?', 'The garden', '${T}', '${T}', 'laptop')`);
    db.exec(`INSERT INTO memories (id, meeting_id, text, year, created_at, updated_at, device_id)
             VALUES ('m1', 'y1', 'Swimming in the lake', 2026, '${T}', '${T}', 'laptop'),
                    ('m2', 'y1', 'A typo', 2026, '${T}', '${T}', 'laptop')`);
    db.exec("UPDATE meeting_answers SET answer = 'The garden, mostly'");
    db.exec("DELETE FROM memories WHERE id = 'm2'");
    expect(() => db.exec("DELETE FROM meeting_answers")).toThrow(/never deleted/);
    expect(() =>
      db.exec(`INSERT INTO meeting_answers (meeting_id, bucket, prompt, answer, created_at, updated_at, device_id)
               VALUES ('y1', 'year', 'What surprised you?', 'Again', '${T}', '${T}', 'laptop')`),
    ).toThrow(/UNIQUE/);
    expect(() =>
      db.exec(`INSERT INTO memories (meeting_id, text, year, created_at, updated_at, device_id)
               VALUES ('y1', 'Two' || char(10) || 'lines', 2026, '${T}', '${T}', 'laptop')`),
    ).toThrow(/CHECK/);

    db.exec(`UPDATE meetings SET finished_at = '${T}'`);
    expect(() => db.exec("UPDATE meeting_answers SET answer = 'later'")).toThrow(/over/);
    // A memory is changed from Settings since migration 9 (ADR-0038), but never removed.
    expect(() => db.exec("DELETE FROM memories")).toThrow(/over/);
  });

  it("keep a felt score's note with it, locked", () => {
    db.exec(`INSERT INTO felt_scores (meeting_id, scope, score, note, entered_at, device_id)
             VALUES ('y1', 'overall', 64, 'A slow spring', '${T}', 'laptop')`);
    expect(db.prepare("SELECT note FROM felt_scores").get()).toEqual({ note: "A slow spring" });
    expect(() => db.exec("UPDATE felt_scores SET note = NULL")).toThrow(/lock/);
  });

  it("keep one vision, any number of stepping stones, and every dated change", () => {
    const item = (id: string, kind: string) =>
      db
        .prepare("INSERT INTO trajectory_items (id, kind, stage, created_at, device_id) VALUES (?, ?, ?, ?, 'laptop')")
        .run(id, kind, kind === "stepping-stone" ? "near" : null, T);
    item("v", "vision");
    item("s1", "stepping-stone");
    item("s2", "stepping-stone");
    expect(() => item("v2", "vision")).toThrow(/UNIQUE/);
    expect(() => item("x", "someday")).toThrow(/CHECK/);

    const version = (itemId: string, text: string, retired: number, reason: string | null, meeting: string | null) =>
      db
        .prepare(
          `INSERT INTO trajectory_versions (item_id, effective_on, text, retired, reason, meeting_id, recorded_at, device_id)
           VALUES (?, '2026-12-31', ?, ?, ?, ?, ?, 'laptop')`,
        )
        .run(itemId, text, retired, reason, meeting, T);
    version("v", "A quiet house by the sea", 0, null, null);
    expect(() => version("s1", "Learn to sail", 1, null, null)).toThrow(/CHECK/);
    expect(() => version("v", "A house by a lake", 0, null, "y1")).toThrow(/CHECK/);
    version("v", "A house by a lake", 0, "Moved inland", "y1");
    expect(() => db.exec("UPDATE trajectory_versions SET text = 'x'")).toThrow(/kept as they were/);
    expect(() => db.exec("DELETE FROM trajectory_items")).toThrow(/never deleted/);
  });

  it("keep drafts as plain editable text", () => {
    db.exec(`INSERT INTO drafts (key, text, updated_at) VALUES ('vision', 'A quiet', '${T}')`);
    db.exec("UPDATE drafts SET text = 'A quiet house'");
    db.exec("DELETE FROM drafts");
    expect(db.prepare("SELECT count(*) AS n FROM drafts").get()).toEqual({ n: 0 });
  });

  it("keep each meeting's question draw as it was made, and one meeting per period", () => {
    const meeting = (id: string, kind: string, start: string) =>
      db
        .prepare(
          `INSERT INTO meetings (id, kind, period_start, period_end, started_at, device_id)
           VALUES (?, ?, ?, '2027-04-04', ?, 'laptop')`,
        )
        .run(id, kind, start, T);
    meeting("dq1", "quarterly", "2026-12-28");
    expect(() => meeting("dq1b", "quarterly", "2026-12-28")).toThrow(/UNIQUE/);
    meeting("dy1", "yearly", "2026-12-28");
    const draw = (position: number, prompt: string) =>
      db
        .prepare(
          `INSERT INTO question_draws (meeting_id, position, bucket, prompt, drawn_at, device_id)
           VALUES ('dq1', ?, 'b', ?, ?, 'laptop')`,
        )
        .run(position, prompt, T);
    draw(0, "What surprised you?");
    expect(() => draw(1, "What surprised you?")).toThrow(/UNIQUE/);
    expect(() => draw(0, "Another?")).toThrow(/UNIQUE/);
    expect(() => db.exec("UPDATE question_draws SET prompt = 'x'")).toThrow(/kept as it was made/);
    expect(() => db.exec("DELETE FROM question_draws")).toThrow(/kept as it was made/);
  });
});

describe("the faith preference (migration 5, ADR-0021)", () => {
  const entry = (key: string, value: string, at = T) =>
    db.prepare("INSERT INTO profile_entries (key, value, recorded_at, device_id) VALUES (?, ?, ?, 'laptop')").run(key, value, at);

  it("keeps the preference and its tradition as profile entries, newest wins", () => {
    entry("faith", "spiritual", "2027-01-01T00:00:00.000Z");
    entry("faith", "faith", "2027-02-01T00:00:00.000Z");
    entry("tradition", "christian", "2027-02-01T00:00:00.000Z");
    entry("tradition", "", "2027-03-01T00:00:00.000Z");
    const current = db.prepare("SELECT key, value FROM profile_current WHERE key IN ('faith', 'tradition') ORDER BY key").all();
    expect(current).toEqual([{ key: "faith", value: "faith" }, { key: "tradition", value: "" }]);
  });

  it("refuses a preference or tradition Waystone doesn't know, and leaves other keys alone", () => {
    expect(() => entry("faith", "religious")).toThrow(/faith preference/);
    expect(() => entry("faith", "")).toThrow(/faith preference/);
    expect(() => entry("tradition", "Christian")).toThrow(/tradition/);
    expect(() => entry("tradition", "-christian")).toThrow(/tradition/);
    expect(() => entry("tradition", "faith:christian")).toThrow(/tradition/);
    expect(() => entry("tradition", "other-way")).not.toThrow();
    expect(() => entry("name", "Sam")).not.toThrow();
  });
});

describe("the Tasks area and memories in Settings (migration 9, ADR-0038)", () => {
  const task = (id: string, category: string) => {
    db.exec(`INSERT INTO tasks (id, added_on, created_at, device_id) VALUES ('${id}', '2027-01-04', '${T}', 'laptop')`);
    db.exec(`INSERT INTO task_versions (task_id, title, category_id, quarter, recorded_at, device_id) VALUES ('${id}', 'Post the letter', '${category}', '2027-Q1', '${T}', 'laptop')`);
  };

  it("make the same Tasks area on every device: Light, before any real data", () => {
    expect(db.prepare("SELECT id, created_at, device_id FROM categories").all()).toEqual([{ id: "tasks", created_at: "1900-01-01T00:00:00.000Z", device_id: "waystone" }]);
    expect(db.prepare("SELECT id, effective_on, level, retired, recorded_at, device_id FROM category_versions").all()).toEqual([
      { id: "tasks", effective_on: "1900-01-01", level: "Light", retired: 0, recorded_at: "1900-01-01T00:00:00.000Z", device_id: "waystone" },
    ]);
  });

  it("never change it, and give it tasks only: no goal, felt score, focus or trajectory", () => {
    const version = (level: string, retired: number) =>
      db.exec(`INSERT INTO category_versions (category_id, effective_on, name, level, retired, reason, recorded_at, device_id) VALUES ('tasks', '2027-01-04', 'Tasks', '${level}', ${retired}, 'Because', '${T}', 'laptop')`);
    expect(() => version("Core", 0)).toThrow(/never changes/);
    expect(() => version("Light", 1)).toThrow(/never changes/);
    db.exec(`INSERT INTO goals (id, created_at, device_id) VALUES ('g', '${T}', 'laptop')`);
    expect(() =>
      db.exec(`INSERT INTO goal_versions (goal_id, effective_on, category_id, name, style, style_config, recorded_at, device_id) VALUES ('g', '2027-01-04', 'tasks', 'Read', 'frequency', '{}', '${T}', 'laptop')`),
    ).toThrow(/tasks only/);
    db.exec(`INSERT INTO meetings (id, kind, period_start, period_end, started_at, device_id) VALUES ('q1', 'quarterly', '2027-01-01', '2027-03-31', '${T}', 'laptop')`);
    expect(() => db.exec(`INSERT INTO felt_scores (meeting_id, scope, category_id, score, entered_at, device_id) VALUES ('q1', 'category', 'tasks', 50, '${T}', 'laptop')`)).toThrow(/no felt score/);
    expect(() => db.exec(`INSERT INTO focus_choices (quarter, category_id, reason, recorded_at, device_id) VALUES ('2027-Q2', 'tasks', 'Because', '${T}', 'laptop')`)).toThrow(/focus/);
    expect(() => db.exec(`INSERT INTO trajectory_items (kind, category_id, created_at, device_id) VALUES ('vision', 'tasks', '${T}', 'laptop')`)).toThrow(/trajectory/);
    task("t1", "tasks");
    expect(db.prepare("SELECT category_id FROM task_versions").all()).toEqual([{ category_id: "tasks" }]);
  });

  it("keep a retired memory, with or without why, and let every memory back into the memory of the day", () => {
    const old = new DatabaseSync(":memory:");
    old.exec("PRAGMA foreign_keys = ON");
    migrate(old, 8);
    old.exec(`INSERT INTO memories (id, text, year, on_dashboard, created_at, updated_at, device_id) VALUES ('m1', 'Rain on the tent', 2026, 0, '${T}', '${T}', 'laptop')`);
    migrate(old);
    expect(old.prepare("SELECT id, on_dashboard, retired_at, retire_reason FROM memories").all()).toEqual([{ id: "m1", on_dashboard: 1, retired_at: null, retire_reason: null }]);
    old.exec(`UPDATE memories SET retired_at = '${T}', retire_reason = NULL WHERE id = 'm1'`);
    expect(old.prepare("SELECT count(*) AS n FROM memories").get()).toEqual({ n: 1 });
  });
});

describe("memories and the trajectory by area (migrations 6 and 7, ADR-0024, ADR-0025)", () => {
  const meeting = (target: DatabaseSync, finished: string | null = null) =>
    target.exec(`INSERT INTO meetings (id, kind, period_start, period_end, started_at, finished_at, device_id)
                 VALUES ('y1', 'yearly', '2026-01-01', '2026-12-31', '${T}', ${finished ? `'${finished}'` : "NULL"}, 'laptop')`);

  it("keep every memory through the rebuild, with its meeting's year, and the old stones as near ones", () => {
    const old = new DatabaseSync(":memory:");
    old.exec("PRAGMA foreign_keys = ON");
    migrate(old, 5);
    meeting(old);
    old.exec(`INSERT INTO memories (id, meeting_id, text, created_at, updated_at, device_id)
              VALUES ('m1', 'y1', 'Rain on the tent', '${T}', '${T}', 'laptop'),
                     ('m2', 'y1', '${"long ".repeat(60).trim()}', '${T}', '${T}', 'laptop')`);
    old.exec(`INSERT INTO trajectory_items (id, kind, created_at, device_id)
              VALUES ('v', 'vision', '${T}', 'laptop'), ${[1, 2, 3, 4].map((i) => `('s${i}', 'stepping-stone', '${T}', 'laptop')`).join(", ")}`);
    old.exec(`INSERT INTO trajectory_versions (item_id, effective_on, text, recorded_at, device_id)
              VALUES ${[1, 2, 3, 4].map((i) => `('s${i}', '2026-12-31', 'Stone ${i}', '${T}', 'laptop')`).join(", ")}`);
    migrate(old);
    expect(old.prepare("SELECT id, meeting_id, year, on_dashboard, spot_id FROM memories ORDER BY id").all()).toEqual([
      { id: "m1", meeting_id: "y1", year: 2026, on_dashboard: 1, spot_id: null },
      { id: "m2", meeting_id: "y1", year: 2026, on_dashboard: 1, spot_id: null },
    ]);
    // A memory longer than 240 characters, from before the rule, stays as it was.
    expect((old.prepare("SELECT length(text) AS n FROM memories WHERE id = 'm2'").get() as { n: number }).n).toBeGreaterThan(240);
    expect(old.prepare("SELECT id, stage FROM trajectory_items ORDER BY id").all()).toEqual([
      { id: "s1", stage: "near" },
      { id: "s2", stage: "near" },
      { id: "s3", stage: "near" },
      { id: "s4", stage: "near" },
      { id: "v", stage: null },
    ]);
    // Four live near stones from before the rule: each can still be edited.
    old.exec(`INSERT INTO trajectory_versions (item_id, effective_on, text, recorded_at, device_id)
              VALUES ('s4', '2026-12-31', 'Stone four', '2026-12-31T10:00:00.000Z', 'laptop')`);
    expect(() => old.exec("UPDATE trajectory_items SET stage = 'far'")).toThrow(/never edited/);
  });

  it("let a memory come from the dashboard, one sentence long, and fix a meeting's once it ends", () => {
    meeting(db);
    const add = (id: string, meetingId: string | null, text: string, spot: string | null = null) =>
      db
        .prepare("INSERT INTO memories (id, meeting_id, spot_id, text, year, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, 2026, ?, ?, 'laptop')")
        .run(id, meetingId, spot, text, T, T);
    db.exec(`INSERT INTO memory_spots (id, meeting_id, position, nudge, drawn_at, device_id) VALUES ('p1', 'y1', 2, 'a small one', '${T}', 'laptop')`);
    expect(() => db.exec("DELETE FROM memory_spots")).toThrow(/as it was drawn/);
    expect(() =>
      db.exec(`INSERT INTO memory_spots (meeting_id, position, nudge, drawn_at, device_id) VALUES ('y1', 2, 'again', '${T}', 'laptop')`),
    ).toThrow(/UNIQUE/);
    add("d1", null, "A long lunch with Ada");
    add("m1", "y1", "Rain on the tent", "p1");
    expect(() => add("m2", "y1", "Rain again", "p1")).toThrow(/UNIQUE/);
    expect(() => add("x", null, "No meeting, but a prompt", "p1")).toThrow(/CHECK|UNIQUE/);
    expect(() => add("x", null, "a".repeat(241))).toThrow(/240 characters/);
    expect(() => db.exec("UPDATE memories SET text = '" + "a".repeat(241) + "' WHERE id = 'd1'")).toThrow(/240 characters/);
    expect(() => db.exec("UPDATE memories SET year = 1850 WHERE id = 'd1'")).toThrow(/CHECK/);
    expect(() => db.exec("UPDATE memories SET meeting_id = 'y1' WHERE id = 'd1'")).toThrow(/came from/);

    db.exec(`UPDATE meetings SET finished_at = '${T}'`);
    // Never deleted once the meeting is over; changed from Settings since migration 9 (ADR-0038).
    expect(() => db.exec("DELETE FROM memories WHERE id = 'm1'")).toThrow(/over/);
    db.exec("UPDATE memories SET on_dashboard = 0 WHERE id = 'm1'");
    db.exec("UPDATE memories SET text = 'A long lunch with Ada and Lin', year = 2025 WHERE id = 'd1'");
    db.exec("DELETE FROM memories WHERE id = 'd1'");
    expect(db.prepare("SELECT id, on_dashboard FROM memories").all()).toEqual([{ id: "m1", on_dashboard: 0 }]);
  });

  it("keep one whole-life line and one line per area for each mark, and three live stones a stage", () => {
    seedGoal();
    const item = (id: string, kind: string, category: string | null, stage: string | null) =>
      db
        .prepare("INSERT INTO trajectory_items (id, kind, category_id, stage, created_at, device_id) VALUES (?, ?, ?, ?, ?, 'laptop')")
        .run(id, kind, category, stage, T);
    item("f", "five-year", null, null);
    item("f-fit", "five-year", "fitness", null);
    expect(() => item("f2", "five-year", null, null)).toThrow(/UNIQUE/);
    expect(() => item("f-fit2", "five-year", "fitness", null)).toThrow(/UNIQUE/);
    expect(() => item("f-x", "five-year", "nowhere", null)).toThrow(/FOREIGN KEY/);
    expect(() => item("s0", "stepping-stone", null, null)).toThrow(/needs one/);
    expect(() => item("v0", "vision", null, "near")).toThrow(/needs one/);
    expect(() => item("s0", "stepping-stone", null, "middle")).toThrow(/CHECK/);

    let at = 0;
    const version = (itemId: string, retired = 0) =>
      db
        .prepare(
          `INSERT INTO trajectory_versions (item_id, effective_on, text, retired, reason, recorded_at, device_id)
           VALUES (?, '2026-12-31', 'A stone', ?, ?, ?, 'laptop')`,
        )
        .run(itemId, retired, retired ? "Changed plans" : null, `2026-12-31T10:00:0${at++}.000Z`);
    for (const id of ["n1", "n2", "n3", "n4", "far1"]) item(id, "stepping-stone", null, id.startsWith("far") ? "far" : "near");
    version("n1");
    version("n2");
    version("n3");
    expect(() => version("n4")).toThrow(/three stepping stones at most/);
    version("far1");
    version("n1"); // an edit to a live stone
    version("n2", 1); // retired: its place is free
    version("n4");
    expect(() => version("n2")).toThrow(/three stepping stones at most/);
  });
});

describe("the first meeting's tasks in the plan's first quarter (migration 10, ADR-0039)", () => {
  const AT = "2026-12-30T10:00:00.000Z";
  let old: DatabaseSync;

  /** A database as 0.1.4 left it, with a first meeting that looked back on the given days. */
  const before = (periodStart: string, periodEnd: string, at = AT) => {
    old = new DatabaseSync(":memory:");
    old.exec("PRAGMA foreign_keys = ON");
    migrate(old, 9);
    old.exec(`
      INSERT INTO meetings (id, kind, period_start, period_end, started_at, device_id) VALUES ('first', 'yearly', '${periodStart}', '${periodEnd}', '${at}', 'laptop');
      INSERT INTO categories (id, created_at, device_id) VALUES ('home', '${at}', 'laptop');
      INSERT INTO category_versions (category_id, effective_on, name, recorded_at, device_id) VALUES ('home', '${periodStart}', 'Home', '${at}', 'laptop');
    `);
  };
  const task = (id: string, quarter: string, over: { meeting?: string | null; due?: string; status?: string; done?: string; reason?: string; at?: string } = {}) => {
    const { meeting = "first", due = null, status = "open", done = null, reason = null, at = AT } = over;
    old.prepare("INSERT OR IGNORE INTO tasks (id, added_on, meeting_id, created_at, device_id) VALUES (?, '2026-12-30', ?, ?, 'laptop')").run(id, meeting, at);
    old.prepare("INSERT INTO task_versions (id, task_id, title, category_id, priority, quarter, due_on, status, done_on, reason, recorded_at, device_id) VALUES (?, ?, ?, 'home', 'High', ?, ?, ?, ?, ?, ?, 'laptop')")
      .run(`${id}-${quarter}-${at}`, id, `Task ${id}`, quarter, due, status, done, reason, at);
  };
  const focus = (quarter: string, category: string | null, at = AT) =>
    old.prepare("INSERT INTO focus_choices (quarter, category_id, meeting_id, recorded_at, device_id) VALUES (?, ?, 'first', ?, 'laptop')").run(quarter, category, at);
  const versions = (id: string) =>
    old.prepare("SELECT title, category_id, priority, quarter, due_on, status, done_on, reason, meeting_id, device_id FROM task_versions WHERE task_id = ? ORDER BY recorded_at, id").all(id) as Record<string, unknown>[];
  const quarters = (id: string) => versions(id).map((v) => v.quarter);
  const everything = () => JSON.stringify([old.prepare("SELECT * FROM task_versions ORDER BY id").all(), old.prepare("SELECT * FROM focus_choices ORDER BY id").all()]);
  const repair = () => old.exec(migrations.find((m) => m.version === 10)!.sql);

  it("moves them with one new version, the same in all but its quarter and why, and keeps the old one", () => {
    before("2026-01-01", "2026-12-31");
    task("undated", "2026-Q4");
    task("dated", "2026-Q4", { due: "2027-01-02" });
    task("done", "2026-Q4", { status: "done", done: "2026-12-31" });
    migrate(old);
    const device = (old.prepare("SELECT id FROM this_device").get() as { id: string }).id;
    for (const id of ["undated", "dated", "done"]) {
      const [was, now, ...more] = versions(id);
      expect(more).toEqual([]);
      expect(was!.quarter).toBe("2026-Q4");
      expect(now).toEqual({ ...was, quarter: "2027-Q1", reason: expect.stringMatching(/\S/), device_id: device });
    }
    expect(versions("dated").at(-1)!.due_on).toBe("2027-01-02");
    expect(versions("done").at(-1)).toMatchObject({ status: "done", done_on: "2026-12-31" });
  });

  it("leaves alone every other task: later quarters, dropped ones, and ones added outside the first meeting", () => {
    before("2026-01-01", "2026-12-31");
    task("first-quarter", "2027-Q1");
    task("later", "2027-Q2", { due: "2027-05-15" });
    task("dropped", "2026-Q4", { status: "dropped", reason: "Not needed" });
    task("dashboard", "2026-Q4", { meeting: null });
    // Filed wrongly at first, and since carried forward: only its newest version counts.
    task("carried", "2026-Q4");
    task("carried", "2027-Q2", { at: "2027-03-24T10:00:00.000Z" });
    const was = everything();
    migrate(old);
    expect(everything()).toBe(was);
  });

  it("changes nothing when January 1st is in the new year's own first week", () => {
    // January 1st, 2026 is a Thursday: 0.1.4 filed these rightly.
    before("2025-01-01", "2025-12-31", "2025-12-30T10:00:00.000Z");
    task("undated", "2026-Q1", { at: "2025-12-30T10:00:00.000Z" });
    const was = everything();
    migrate(old);
    expect(everything()).toBe(was);
  });

  it("changes nothing the second time, or with no first meeting", () => {
    before("2026-01-01", "2026-12-31");
    task("undated", "2026-Q4");
    migrate(old);
    const once = everything();
    repair();
    expect(everything()).toBe(once);
    expect(() => repair()).not.toThrow();
  });

  it("keeps the new version newest even if the clock has gone back", () => {
    before("2026-01-01", "2026-12-31");
    task("undated", "2026-Q4", { at: "2999-01-01T00:00:00.000Z" });
    migrate(old);
    expect(quarters("undated")).toEqual(["2026-Q4", "2027-Q1"]);
    repair();
    expect(quarters("undated")).toHaveLength(2);
  });

  it("moves the focus of a first meeting held on January 2nd, the newest choice, unless the quarter has one", () => {
    const chosen = () => old.prepare("SELECT quarter, category_id FROM focus_choices ORDER BY recorded_at, id").all();
    before("2026-01-02", "2027-01-01", "2027-01-02T10:00:00.000Z");
    focus("2026-Q4", null, "2027-01-02T10:00:00.000Z");
    focus("2026-Q4", "home", "2027-01-02T10:01:00.000Z");
    migrate(old);
    expect(chosen()).toEqual([{ quarter: "2026-Q4", category_id: null }, { quarter: "2026-Q4", category_id: "home" }, { quarter: "2027-Q1", category_id: "home" }]);
    repair();
    expect(chosen()).toHaveLength(3);
    before("2026-01-02", "2027-01-01", "2027-01-02T10:00:00.000Z");
    focus("2026-Q4", "home", "2027-01-02T10:00:00.000Z");
    focus("2027-Q1", null, "2027-01-02T10:01:00.000Z");
    migrate(old);
    expect(chosen()).toHaveLength(2);
  });

  it("works out the first quarter exactly as the app does", () => {
    for (const end of ["2025-12-31", "2026-12-31", "2027-12-31", "2028-12-31", "2033-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-05-09", "2026-06-29", "2027-06-30", "2027-09-30", "2027-10-03", "2028-02-28"]) {
      before("2020-01-01", end);
      task("old", "2000-Q1");
      migrate(old);
      expect(quarters("old").at(-1), end).toBe(firstQuarter([{ kind: "yearly", periodEnd: end, startedAt: AT }]));
    }
  });
});
