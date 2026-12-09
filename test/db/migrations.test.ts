import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";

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

function migrate(db: DatabaseSync): number {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL) STRICT;`);
  let current = Number(
    (db.prepare("SELECT coalesce(max(version), 0) AS v FROM schema_migrations").get() as { v: number }).v,
  );
  for (const m of migrations) {
    if (m.version <= current) continue;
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

  it("create every table the decisions need", () => {
    const tables = (db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all() as { name: string }[]).map(
      (row) => row.name,
    );
    expect(tables).toEqual(
      expect.arrayContaining([
        "this_device", "settings", "meetings", "categories", "category_versions", "goals", "goal_versions",
        "check_ins", "signals", "signal_versions", "signal_ratings", "tasks", "task_versions", "focus_choices",
        "felt_scores", "reports",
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
