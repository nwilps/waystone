//! Every read and write the webview may make, as plain functions on a
//! connection. `commands.rs` wraps each in a Tauri command; the webview never
//! sends SQL (ADR-0003).
//!
//! The database enforces the history rules with CHECKs and triggers
//! (migrations 0001 and 0002); these functions add what SQL can't express
//! neatly: the style settings, a check-in fitting the goal on its day, the
//! 0–100 felt scale, and the moment and device of every row.

use crate::styles;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::atomic::{AtomicI64, Ordering};

/// Errors are plain sentences, shown to the user as they are.
pub type Result<T> = std::result::Result<T, String>;

fn sql(error: rusqlite::Error) -> String {
    // A trigger's RAISE message is already a plain sentence; pass it through.
    match &error {
        rusqlite::Error::SqliteFailure(_, Some(message))
            if !message.contains("constraint failed") =>
        {
            message.clone()
        }
        _ => format!("That couldn't be saved ({error})."),
    }
}

static LAST_MOMENT: AtomicI64 = AtomicI64::new(0);

/// Now, in UTC ISO 8601 with milliseconds. Each call is later than the last,
/// so the newest row always wins even when two land in one millisecond.
pub fn now(connection: &Connection) -> Result<String> {
    let clock = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    let mut last = LAST_MOMENT.load(Ordering::SeqCst);
    let ms = loop {
        let next = clock.max(last + 1);
        match LAST_MOMENT.compare_exchange(last, next, Ordering::SeqCst, Ordering::SeqCst) {
            Ok(_) => break next,
            Err(seen) => last = seen,
        }
    };
    connection
        .query_row(
            "SELECT strftime('%Y-%m-%dT%H:%M:%fZ', ?1 / 1000.0, 'unixepoch')",
            [ms],
            |row| row.get(0),
        )
        .map_err(sql)
}

pub fn device(connection: &Connection) -> Result<String> {
    connection
        .query_row("SELECT id FROM this_device", [], |row| row.get(0))
        .map_err(sql)
}

/// An empty or blank reason is no reason.
fn reason(text: &Option<String>) -> Option<String> {
    text.as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from)
}

fn is_day(text: &str) -> bool {
    let b = text.as_bytes();
    b.len() == 10
        && b[4] == b'-'
        && b[7] == b'-'
        && b.iter()
            .enumerate()
            .all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
}

fn check_day(text: &str) -> Result<()> {
    if is_day(text) {
        Ok(())
    } else {
        Err(format!("\"{text}\" isn't a date."))
    }
}

// ---------------------------------------------------------------- profile

#[derive(Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub name: Option<String>,
    pub birthday: Option<String>,
    /// The faith and spirituality preference (ADR-0021): "none", "spiritual"
    /// or "faith". None until it is answered.
    pub faith: Option<String>,
    /// With "faith", a tradition's questions on top ("christian"); None for
    /// none in particular.
    pub tradition: Option<String>,
}

const FAITHS: [&str; 3] = ["none", "spiritual", "faith"];

pub fn profile(connection: &Connection) -> Result<Profile> {
    let mut statement = connection
        .prepare(
            "SELECT key, value FROM profile_current WHERE key IN ('name', 'birthday', 'faith', 'tradition')",
        )
        .map_err(sql)?;
    let mut out = Profile::default();
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(sql)?;
    for row in rows {
        let (key, value) = row.map_err(sql)?;
        match key.as_str() {
            "name" => out.name = Some(value),
            "birthday" => out.birthday = Some(value),
            "faith" => out.faith = Some(value),
            _ => out.tradition = Some(value).filter(|t| !t.is_empty()),
        }
    }
    if out.faith.as_deref() != Some("faith") {
        out.tradition = None;
    }
    Ok(out)
}

/// Records the name and birthday; only what changed gets a new entry.
pub fn set_profile(connection: &Connection, name: &str, birthday: &str) -> Result<Profile> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Your name can't be empty.".into());
    }
    check_day(birthday)?;
    let current = profile(connection)?;
    let device = device(connection)?;
    for (key, value, held) in [
        ("name", name, current.name),
        ("birthday", birthday, current.birthday),
    ] {
        if held.as_deref() == Some(value) {
            continue;
        }
        connection
            .execute(
                "INSERT INTO profile_entries (key, value, recorded_at, device_id) VALUES (?1, ?2, ?3, ?4)",
                params![key, value, now(connection)?, device],
            )
            .map_err(sql)?;
    }
    profile(connection)
}

/// Records the faith and spirituality preference (ADR-0021); only what
/// changed gets a new entry. A tradition goes only with "faith"; any other
/// choice clears it.
pub fn set_faith(connection: &Connection, faith: &str, tradition: Option<&str>) -> Result<Profile> {
    if !FAITHS.contains(&faith) {
        return Err(format!(
            "\"{faith}\" isn't a faith preference Waystone knows."
        ));
    }
    let tradition = tradition.map(str::trim).unwrap_or("");
    if faith != "faith" && !tradition.is_empty() {
        return Err("A tradition goes only with including faith and God.".into());
    }
    let tag = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-';
    if !tradition.chars().all(tag) || tradition.starts_with('-') {
        return Err(format!("\"{tradition}\" isn't a tradition Waystone knows."));
    }
    let held = |key: &str| -> Result<Option<String>> {
        connection
            .query_row(
                "SELECT value FROM profile_current WHERE key = ?1",
                [key],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)
    };
    let device = device(connection)?;
    for (key, value) in [("faith", faith), ("tradition", tradition)] {
        let current = held(key)?;
        if current.as_deref() == Some(value) || (current.is_none() && value.is_empty()) {
            continue;
        }
        connection
            .execute(
                "INSERT INTO profile_entries (key, value, recorded_at, device_id) VALUES (?1, ?2, ?3, ?4)",
                params![key, value, now(connection)?, device],
            )
            .map_err(sql)?;
    }
    profile(connection)
}

// ---------------------------------------------------------------- meetings

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Meeting {
    pub id: String,
    pub kind: String,
    pub period_start: String,
    pub period_end: String,
    pub started_at: String,
    pub finished_at: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StepReached {
    pub step: String,
    pub reached_at: String,
}

/// The onboarding: the first yearly meeting (ADR-0012), and every step reached.
#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Onboarding {
    pub meeting: Option<Meeting>,
    pub steps: Vec<StepReached>,
}

fn meeting_row(row: &Row) -> rusqlite::Result<Meeting> {
    Ok(Meeting {
        id: row.get(0)?,
        kind: row.get(1)?,
        period_start: row.get(2)?,
        period_end: row.get(3)?,
        started_at: row.get(4)?,
        finished_at: row.get(5)?,
    })
}

const MEETING_COLUMNS: &str = "id, kind, period_start, period_end, started_at, finished_at";

fn first_yearly(connection: &Connection) -> Result<Option<Meeting>> {
    connection
        .query_row(
            &format!(
                "SELECT {MEETING_COLUMNS} FROM meetings WHERE kind = 'yearly' ORDER BY started_at, id LIMIT 1"
            ),
            [],
            meeting_row,
        )
        .optional()
        .map_err(sql)
}

pub fn onboarding(connection: &Connection) -> Result<Onboarding> {
    let Some(meeting) = first_yearly(connection)? else {
        return Ok(Onboarding {
            meeting: None,
            steps: vec![],
        });
    };
    let mut statement = connection
        .prepare("SELECT step, reached_at FROM meeting_steps WHERE meeting_id = ?1 ORDER BY reached_at, id")
        .map_err(sql)?;
    let steps = statement
        .query_map([&meeting.id], |row| {
            Ok(StepReached {
                step: row.get(0)?,
                reached_at: row.get(1)?,
            })
        })
        .map_err(sql)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(sql)?;
    Ok(Onboarding {
        meeting: Some(meeting),
        steps,
    })
}

/// Starts the onboarding meeting, or returns the one already started.
pub fn begin_onboarding(
    connection: &Connection,
    period_start: &str,
    period_end: &str,
) -> Result<Onboarding> {
    check_day(period_start)?;
    check_day(period_end)?;
    if first_yearly(connection)?.is_none() {
        connection
            .execute(
                "INSERT INTO meetings (kind, period_start, period_end, started_at, device_id)
                 VALUES ('yearly', ?1, ?2, ?3, ?4)",
                params![
                    period_start,
                    period_end,
                    now(connection)?,
                    device(connection)?
                ],
            )
            .map_err(sql)?;
    }
    onboarding(connection)
}

fn open_meeting(connection: &Connection, meeting_id: &str) -> Result<()> {
    let finished: Option<Option<String>> = connection
        .query_row(
            "SELECT finished_at FROM meetings WHERE id = ?1",
            [meeting_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(sql)?;
    match finished {
        None => Err("That meeting doesn't exist.".into()),
        Some(Some(_)) => Err("That meeting is over.".into()),
        Some(None) => Ok(()),
    }
}

/// Records that the user reached a step; the newest is where the meeting reopens.
pub fn reach_step(connection: &Connection, meeting_id: &str, step: &str) -> Result<StepReached> {
    open_meeting(connection, meeting_id)?;
    let reached_at = now(connection)?;
    connection
        .execute(
            "INSERT INTO meeting_steps (meeting_id, step, reached_at, device_id) VALUES (?1, ?2, ?3, ?4)",
            params![meeting_id, step, reached_at, device(connection)?],
        )
        .map_err(sql)?;
    Ok(StepReached {
        step: step.into(),
        reached_at,
    })
}

pub fn finish_meeting(connection: &Connection, meeting_id: &str) -> Result<Meeting> {
    open_meeting(connection, meeting_id)?;
    connection
        .execute(
            "UPDATE meetings SET finished_at = ?2 WHERE id = ?1",
            params![meeting_id, now(connection)?],
        )
        .map_err(sql)?;
    connection
        .query_row(
            &format!("SELECT {MEETING_COLUMNS} FROM meetings WHERE id = ?1"),
            [meeting_id],
            meeting_row,
        )
        .map_err(sql)
}

/// A meeting just finished, and what came of writing its report out.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FinishedMeeting {
    pub meeting: Meeting,
    pub report: crate::reports::ReportWrite,
}

/// Marks a meeting finished and keeps its report, together or not at all
/// (ADR-0002): a meeting can't end without Waystone's copy of its report.
pub fn finish_with_report(
    connection: &mut Connection,
    meeting_id: &str,
    file_name: &str,
    markdown: &str,
) -> Result<(Meeting, ReportCopy)> {
    crate::reports::check_file_name(file_name)?;
    if markdown.trim().is_empty() {
        return Err("The report came out empty, so the meeting stays open.".into());
    }
    let transaction = connection.transaction().map_err(sql)?;
    let meeting = finish_meeting(&transaction, meeting_id)?;
    let kept = keep_report(&transaction, meeting_id, file_name, markdown)?;
    transaction.commit().map_err(sql)?;
    Ok((meeting, kept))
}

// ---------------------------------------------------------------- skipped meetings

/// A meeting the user chose not to hold, and why (ADR-0019).
#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MeetingSkip {
    pub kind: String,
    pub period_start: String,
    pub period_end: String,
    pub reason: String,
    pub skipped_at: String,
}

pub fn meeting_skips(connection: &Connection) -> Result<Vec<MeetingSkip>> {
    let mut statement = connection
        .prepare(
            "SELECT kind, period_start, period_end, reason, skipped_at FROM meeting_skips
             ORDER BY skipped_at, id",
        )
        .map_err(sql)?;
    let rows = statement
        .query_map([], |row| {
            Ok(MeetingSkip {
                kind: row.get(0)?,
                period_start: row.get(1)?,
                period_end: row.get(2)?,
                reason: row.get(3)?,
                skipped_at: row.get(4)?,
            })
        })
        .map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

/// Skips a meeting that hasn't been held, with a reason. A meeting already
/// started can't be skipped: it is finished instead.
pub fn skip_meeting(
    connection: &Connection,
    kind: &str,
    period_start: &str,
    period_end: &str,
    why: &str,
) -> Result<MeetingSkip> {
    if kind != "quarterly" && kind != "yearly" {
        return Err("A meeting is quarterly or yearly.".into());
    }
    check_day(period_start)?;
    check_day(period_end)?;
    let why = reason(&Some(why.to_string())).ok_or("Say why you're skipping it.")?;
    if meetings(connection)?
        .iter()
        .any(|m| m.kind == kind && m.period_start == period_start)
    {
        return Err("That meeting has been started, so it can't be skipped.".into());
    }
    if let Some(skipped) = meeting_skips(connection)?
        .into_iter()
        .find(|s| s.kind == kind && s.period_start == period_start)
    {
        return Ok(skipped);
    }
    connection
        .execute(
            "INSERT INTO meeting_skips (kind, period_start, period_end, reason, skipped_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                kind,
                period_start,
                period_end,
                why,
                now(connection)?,
                device(connection)?
            ],
        )
        .map_err(sql)?;
    meeting_skips(connection)?
        .into_iter()
        .find(|s| s.kind == kind && s.period_start == period_start)
        .ok_or_else(|| "The skip couldn't be saved.".into())
}

// ---------------------------------------------------------------- answers and memories

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Answer {
    pub bucket: String,
    pub prompt: String,
    pub answer: String,
    pub updated_at: String,
}

pub fn answers(connection: &Connection, meeting_id: &str) -> Result<Vec<Answer>> {
    let mut statement = connection
        .prepare("SELECT bucket, prompt, answer, updated_at FROM meeting_answers WHERE meeting_id = ?1 ORDER BY created_at")
        .map_err(sql)?;
    let rows = statement
        .query_map([meeting_id], |row| {
            Ok(Answer {
                bucket: row.get(0)?,
                prompt: row.get(1)?,
                answer: row.get(2)?,
                updated_at: row.get(3)?,
            })
        })
        .map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

/// Saves an answer as it is typed: one row per prompt, rewritten while the meeting is open.
pub fn save_answer(
    connection: &Connection,
    meeting_id: &str,
    bucket: &str,
    prompt: &str,
    answer: &str,
) -> Result<()> {
    open_meeting(connection, meeting_id)?;
    let at = now(connection)?;
    connection
        .execute(
            "INSERT INTO meeting_answers (meeting_id, bucket, prompt, answer, created_at, updated_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)
             ON CONFLICT (meeting_id, prompt) DO UPDATE SET answer = excluded.answer, updated_at = excluded.updated_at",
            params![meeting_id, bucket, prompt, answer, at, device(connection)?],
        )
        .map_err(sql)?;
    Ok(())
}

/// One moment, in one sentence (ADR-0024): from a meeting's memory prompt, or
/// added from the dashboard with no meeting.
#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Memory {
    pub id: String,
    pub meeting_id: Option<String>,
    pub spot_id: Option<String>,
    pub text: String,
    pub year: i64,
    pub on_dashboard: bool,
    /// Retired from Settings (ADR-0038): kept, but no longer shown.
    pub retired: bool,
    pub created_at: String,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewMemory {
    #[serde(default)]
    pub meeting_id: Option<String>,
    #[serde(default)]
    pub spot_id: Option<String>,
    pub text: String,
    /// Defaults to the year under review at a meeting; needed without one.
    #[serde(default)]
    pub year: Option<i64>,
    #[serde(default)]
    pub on_dashboard: Option<bool>,
}

#[cfg(test)]
impl NewMemory {
    /// A memory at a meeting, for tests.
    pub fn at(meeting_id: &str, text: &str) -> Self {
        NewMemory {
            meeting_id: Some(meeting_id.into()),
            text: text.into(),
            ..Default::default()
        }
    }
}

/// A memory is one sentence: 240 characters at most (ADR-0024).
pub const MEMORY_LENGTH: usize = 240;

fn one_line(text: &str) -> Result<String> {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.is_empty() {
        Err("A memory needs a few words.".into())
    } else if line.chars().count() > MEMORY_LENGTH {
        Err("A memory is one sentence: 240 characters at most.".into())
    } else {
        Ok(line)
    }
}

fn check_year(year: i64) -> Result<i64> {
    if (1900..=2999).contains(&year) {
        Ok(year)
    } else {
        Err("That year doesn't look right.".into())
    }
}

const MEMORY_COLUMNS: &str =
    "id, meeting_id, spot_id, text, year, on_dashboard, retired_at IS NOT NULL, created_at";

fn memory_row(row: &Row) -> rusqlite::Result<Memory> {
    Ok(Memory {
        id: row.get(0)?,
        meeting_id: row.get(1)?,
        spot_id: row.get(2)?,
        text: row.get(3)?,
        year: row.get(4)?,
        on_dashboard: row.get(5)?,
        retired: row.get(6)?,
        created_at: row.get(7)?,
    })
}

fn memories_where(connection: &Connection, filter: &str, args: &[&str]) -> Result<Vec<Memory>> {
    let mut statement = connection
        .prepare(&format!("SELECT {MEMORY_COLUMNS} FROM memories {filter}"))
        .map_err(sql)?;
    let rows = statement
        .query_map(rusqlite::params_from_iter(args.iter()), memory_row)
        .map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

fn memory(connection: &Connection, id: &str) -> Result<Memory> {
    memories_where(connection, "WHERE id = ?1", &[id])?
        .pop()
        .ok_or_else(|| "That memory no longer exists.".into())
}

/// A meeting's memories, oldest first.
pub fn memories(connection: &Connection, meeting_id: &str) -> Result<Vec<Memory>> {
    memories_where(
        connection,
        "WHERE meeting_id = ?1 ORDER BY created_at, id",
        &[meeting_id],
    )
}

/// Every memory, from every meeting and the dashboard, newest first.
pub fn all_memories(connection: &Connection) -> Result<Vec<Memory>> {
    memories_where(connection, "ORDER BY created_at DESC, id DESC", &[])
}

/// Adds a memory. At a meeting's memory prompt, a second answer replaces the
/// first: one memory per prompt.
pub fn add_memory(connection: &Connection, input: &NewMemory) -> Result<Memory> {
    let text = one_line(&input.text)?;
    let year = match (&input.meeting_id, input.year) {
        (_, Some(year)) => check_year(year)?,
        (Some(meeting_id), None) => connection
            .query_row(
                "SELECT CAST(substr(period_end, 1, 4) AS INTEGER) FROM meetings WHERE id = ?1",
                [meeting_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)?
            .ok_or_else(|| "That meeting doesn't exist.".to_string())?,
        (None, None) => return Err("Which year does it belong to?".into()),
    };
    if let Some(meeting_id) = &input.meeting_id {
        open_meeting(connection, meeting_id)?;
    } else if input.spot_id.is_some() {
        return Err("A memory prompt belongs to a meeting.".into());
    }
    let on_dashboard = input.on_dashboard.unwrap_or(true);
    let at = now(connection)?;
    if let Some(spot_id) = &input.spot_id {
        let existing: Option<String> = connection
            .query_row(
                "SELECT id FROM memories WHERE spot_id = ?1",
                [spot_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)?;
        if let Some(id) = existing {
            connection
                .execute(
                    "UPDATE memories SET text = ?2, year = ?3, on_dashboard = ?4, updated_at = ?5 WHERE id = ?1",
                    params![id, text, year, on_dashboard, at],
                )
                .map_err(sql)?;
            return memory(connection, &id);
        }
    }
    let id: String = connection
        .query_row(
            "INSERT INTO memories (meeting_id, spot_id, text, year, on_dashboard, created_at, updated_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?7) RETURNING id",
            params![input.meeting_id, input.spot_id, text, year, on_dashboard, at, device(connection)?],
            |row| row.get(0),
        )
        .map_err(sql)?;
    memory(connection, &id)
}

/// A memory's words, and its year when given.
pub fn edit_memory(connection: &Connection, id: &str, text: &str, year: Option<i64>) -> Result<()> {
    let text = one_line(text)?;
    let year = year.map(check_year).transpose()?;
    connection
        .execute(
            "UPDATE memories SET text = ?2, year = coalesce(?3, year), updated_at = ?4 WHERE id = ?1",
            params![id, text, year, now(connection)?],
        )
        .map_err(sql)?;
    Ok(())
}

/// Whether a memory may be the dashboard's memory of the day. Changeable any time.
pub fn set_memory_on_dashboard(connection: &Connection, id: &str, on: bool) -> Result<()> {
    let changed = connection
        .execute(
            "UPDATE memories SET on_dashboard = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, on, now(connection)?],
        )
        .map_err(sql)?;
    if changed == 0 {
        return Err("That memory no longer exists.".into());
    }
    Ok(())
}

/// Retires a memory from Settings (ADR-0038), with why if one is given. It
/// is kept, and the reports already written keep it; it is no longer shown.
pub fn retire_memory(connection: &Connection, id: &str, reason: Option<&str>) -> Result<()> {
    let reason = reason.map(str::trim).filter(|r| !r.is_empty());
    let at = now(connection)?;
    let changed = connection
        .execute(
            "UPDATE memories SET retired_at = ?2, retire_reason = ?3, updated_at = ?2
             WHERE id = ?1 AND retired_at IS NULL",
            params![id, at, reason],
        )
        .map_err(sql)?;
    if changed == 0 {
        return Err("That memory no longer exists.".into());
    }
    Ok(())
}

pub fn remove_memory(connection: &Connection, id: &str) -> Result<()> {
    connection
        .execute("DELETE FROM memories WHERE id = ?1", [id])
        .map_err(sql)?;
    Ok(())
}

/// Where a meeting's memory prompt falls, drawn once when it starts (ADR-0024).
#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MemorySpot {
    pub id: String,
    pub meeting_id: String,
    pub position: i64,
    pub nudge: String,
    pub drawn_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewMemorySpot {
    pub position: i64,
    pub nudge: String,
}

pub fn memory_spots(connection: &Connection, meeting_id: &str) -> Result<Vec<MemorySpot>> {
    let mut statement = connection
        .prepare(
            "SELECT id, meeting_id, position, nudge, drawn_at FROM memory_spots
             WHERE meeting_id = ?1 ORDER BY position",
        )
        .map_err(sql)?;
    let rows = statement
        .query_map([meeting_id], |row| {
            Ok(MemorySpot {
                id: row.get(0)?,
                meeting_id: row.get(1)?,
                position: row.get(2)?,
                nudge: row.get(3)?,
                drawn_at: row.get(4)?,
            })
        })
        .map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

/// Saves a meeting's memory prompts once; later calls return the first ones.
pub fn save_memory_spots(
    connection: &mut Connection,
    meeting_id: &str,
    spots: &[NewMemorySpot],
) -> Result<Vec<MemorySpot>> {
    open_meeting(connection, meeting_id)?;
    let existing = memory_spots(connection, meeting_id)?;
    if !existing.is_empty() {
        return Ok(existing);
    }
    let transaction = connection.transaction().map_err(sql)?;
    let at = now(&transaction)?;
    let device_id = device(&transaction)?;
    for spot in spots {
        transaction
            .execute(
                "INSERT INTO memory_spots (meeting_id, position, nudge, drawn_at, device_id)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![meeting_id, spot.position, spot.nudge.trim(), at, device_id],
            )
            .map_err(sql)?;
    }
    transaction.commit().map_err(sql)?;
    memory_spots(connection, meeting_id)
}

// ---------------------------------------------------------------- felt scores

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FeltScore {
    pub scope: String,
    pub category_id: Option<String>,
    pub goal_id: Option<String>,
    pub score: f64,
    pub note: Option<String>,
    pub entered_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewFeltScore {
    pub meeting_id: String,
    pub scope: String,
    pub category_id: Option<String>,
    pub goal_id: Option<String>,
    pub score: f64,
    pub note: Option<String>,
}

pub fn felt_scores(connection: &Connection, meeting_id: &str) -> Result<Vec<FeltScore>> {
    let mut statement = connection
        .prepare(
            "SELECT scope, category_id, goal_id, score, note, entered_at FROM felt_scores
             WHERE meeting_id = ?1 ORDER BY entered_at",
        )
        .map_err(sql)?;
    let rows = statement
        .query_map([meeting_id], |row| {
            Ok(FeltScore {
                scope: row.get(0)?,
                category_id: row.get(1)?,
                goal_id: row.get(2)?,
                score: row.get(3)?,
                note: row.get(4)?,
                entered_at: row.get(5)?,
            })
        })
        .map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

/// Enters a felt score, 0 to 100 (ADR-0012). Once entered it is set for good
/// (ADR-0010); until then the app keeps it as a draft (ADR-0023).
pub fn enter_felt_score(connection: &Connection, input: &NewFeltScore) -> Result<FeltScore> {
    open_meeting(connection, &input.meeting_id)?;
    if !(0.0..=100.0).contains(&input.score) {
        return Err("A felt score is between 0 and 100.".into());
    }
    let note = reason(&input.note);
    let at = now(connection)?;
    connection
        .execute(
            "INSERT INTO felt_scores (meeting_id, scope, category_id, goal_id, score, note, entered_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![input.meeting_id, input.scope, input.category_id, input.goal_id, input.score, note, at, device(connection)?],
        )
        .map_err(|error| match error {
            rusqlite::Error::SqliteFailure(e, _) if e.extended_code == rusqlite::ffi::SQLITE_CONSTRAINT_UNIQUE => {
                "That score is already set.".to_string()
            }
            other => sql(other),
        })?;
    Ok(FeltScore {
        scope: input.scope.clone(),
        category_id: input.category_id.clone(),
        goal_id: input.goal_id.clone(),
        score: input.score,
        note,
        entered_at: at,
    })
}

/// A felt score to commit, without its meeting (ADR-0023).
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeltToCommit {
    pub scope: String,
    #[serde(default)]
    pub category_id: Option<String>,
    #[serde(default)]
    pub goal_id: Option<String>,
    pub score: f64,
    #[serde(default)]
    pub note: Option<String>,
}

/// Sets a meeting's felt scores for good (ADR-0023): enters each one not set
/// already and clears the meeting's felt drafts, together or not at all.
pub fn commit_felt_scores(
    connection: &mut Connection,
    meeting_id: &str,
    scores: &[FeltToCommit],
) -> Result<Vec<FeltScore>> {
    open_meeting(connection, meeting_id)?;
    let transaction = connection.transaction().map_err(sql)?;
    let existing = felt_scores(&transaction, meeting_id)?;
    for score in scores {
        let set = existing.iter().any(|f| {
            f.scope == score.scope
                && f.category_id == score.category_id
                && f.goal_id == score.goal_id
        });
        if set {
            continue;
        }
        enter_felt_score(
            &transaction,
            &NewFeltScore {
                meeting_id: meeting_id.into(),
                scope: score.scope.clone(),
                category_id: score.category_id.clone(),
                goal_id: score.goal_id.clone(),
                score: score.score,
                note: score.note.clone(),
            },
        )?;
    }
    delete_drafts(&transaction, &format!("felt:{meeting_id}:"))?;
    transaction.commit().map_err(sql)?;
    felt_scores(connection, meeting_id)
}

// ---------------------------------------------------------------- drafts

pub fn draft(connection: &Connection, key: &str) -> Result<Option<String>> {
    connection
        .query_row("SELECT text FROM drafts WHERE key = ?1", [key], |row| {
            row.get(0)
        })
        .optional()
        .map_err(sql)
}

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub key: String,
    pub text: String,
}

/// Every draft whose key starts with `prefix`.
pub fn drafts(connection: &Connection, prefix: &str) -> Result<Vec<Draft>> {
    let mut statement = connection
        .prepare("SELECT key, text FROM drafts WHERE substr(key, 1, length(?1)) = ?1 ORDER BY key")
        .map_err(sql)?;
    let rows = statement
        .query_map([prefix], |row| {
            Ok(Draft {
                key: row.get(0)?,
                text: row.get(1)?,
            })
        })
        .map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

fn delete_drafts(connection: &Connection, prefix: &str) -> Result<()> {
    connection
        .execute(
            "DELETE FROM drafts WHERE substr(key, 1, length(?1)) = ?1",
            [prefix],
        )
        .map_err(sql)?;
    Ok(())
}

/// Keeps text while it is typed. Saving `None` clears the draft.
pub fn save_draft(connection: &Connection, key: &str, text: Option<&str>) -> Result<()> {
    match text {
        Some(text) => connection.execute(
            "INSERT INTO drafts (key, text, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT (key) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at",
            params![key, text, now(connection)?],
        ),
        None => connection.execute("DELETE FROM drafts WHERE key = ?1", [key]),
    }
    .map_err(sql)?;
    Ok(())
}

// ---------------------------------------------------------------- versioned things

/// What every dated version carries (ADR-0005).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VersionStamp {
    pub id: String,
    pub effective_on: String,
    pub retired: bool,
    // Left out when empty, so a version reads as the scoring engine's `Versioned`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meeting_id: Option<String>,
    pub recorded_at: String,
}

/// What every new version is given besides its own fields.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    pub effective_on: String,
    #[serde(default)]
    pub retired: bool,
    pub reason: Option<String>,
    pub meeting_id: Option<String>,
}

impl Change {
    fn check(&self) -> Result<Option<String>> {
        self.check_with(true)
    }

    /// `retiring_needs_reason` false for a Signal: outside a meeting it is
    /// renamed or retired with no reason asked (clean-up round 2, ADR-0036).
    fn check_with(&self, retiring_needs_reason: bool) -> Result<Option<String>> {
        check_day(&self.effective_on)?;
        let reason = reason(&self.reason);
        if reason.is_none() && self.retired && retiring_needs_reason {
            return Err("Say why, so the record shows it.".into());
        }
        if reason.is_none() && self.meeting_id.is_some() {
            return Err("Changes at a meeting need a reason.".into());
        }
        Ok(reason)
    }
}

fn stamp(row: &Row, at: usize) -> rusqlite::Result<VersionStamp> {
    Ok(VersionStamp {
        id: row.get(at)?,
        effective_on: row.get(at + 1)?,
        retired: row.get::<_, i64>(at + 2)? == 1,
        reason: row.get(at + 3)?,
        meeting_id: row.get(at + 4)?,
        recorded_at: row.get(at + 5)?,
    })
}

const STAMP: &str = "id, effective_on, retired, reason, meeting_id, recorded_at";

/// Groups version rows (already ordered by owner) under their owners.
fn group<V>(rows: Vec<(String, String, V)>) -> Vec<(String, String, Vec<V>)> {
    let mut out: Vec<(String, String, Vec<V>)> = vec![];
    for (owner, created_at, version) in rows {
        match out.last_mut() {
            Some((id, _, versions)) if *id == owner => versions.push(version),
            _ => out.push((owner, created_at, vec![version])),
        }
    }
    out
}

/// Creates the identity row when there is none yet, and returns its ID.
fn identity(
    connection: &Connection,
    table: &str,
    id: &Option<String>,
    extra: &[(&str, &str)],
) -> Result<String> {
    if let Some(id) = id {
        let found: Option<String> = connection
            .query_row(
                &format!("SELECT id FROM {table} WHERE id = ?1"),
                [id],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)?;
        return found.ok_or_else(|| "That no longer exists.".to_string());
    }
    let mut columns = vec!["created_at", "device_id"];
    let mut values = vec![now(connection)?, device(connection)?];
    for (column, value) in extra {
        columns.push(column);
        values.push((*value).to_string());
    }
    let marks = (1..=values.len())
        .map(|i| format!("?{i}"))
        .collect::<Vec<_>>()
        .join(", ");
    connection
        .query_row(
            &format!(
                "INSERT INTO {table} ({}) VALUES ({marks}) RETURNING id",
                columns.join(", ")
            ),
            rusqlite::params_from_iter(values.iter()),
            |row| row.get(0),
        )
        .map_err(sql)
}

// Categories

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CategoryVersion {
    #[serde(flatten)]
    pub stamp: VersionStamp,
    pub name: String,
    pub level: String,
    pub tasks_priority: String,
}

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: String,
    pub created_at: String,
    pub versions: Vec<CategoryVersion>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewCategoryVersion {
    /// None creates the category.
    pub category_id: Option<String>,
    pub name: String,
    pub level: String,
    pub tasks_priority: Option<String>,
    #[serde(flatten)]
    pub change: Change,
}

/// The Tasks area's fixed ID (ADR-0038): Waystone's own area for the tasks
/// that belong to none of yours. Made by migration 9, never changed.
pub const TASKS_AREA: &str = "tasks";

/// Puts the Tasks area back if it is missing, exactly as migration 9 made it:
/// after the dev tools empty the database. Does nothing when it is there.
pub fn ensure_tasks_area(connection: &Connection) -> Result<()> {
    connection
        .execute_batch(
            "INSERT OR IGNORE INTO categories (id, created_at, device_id)
             VALUES ('tasks', '1900-01-01T00:00:00.000Z', 'waystone');
             INSERT OR IGNORE INTO category_versions
               (id, category_id, effective_on, name, level, tasks_priority, retired, recorded_at, device_id)
             VALUES ('tasks', 'tasks', '1900-01-01', 'Tasks', 'Light', 'Medium', 0, '1900-01-01T00:00:00.000Z', 'waystone');",
        )
        .map_err(sql)
}

/// Every area, in the order they were made, and the Tasks area last.
pub fn categories(connection: &Connection) -> Result<Vec<Category>> {
    let mut statement = connection
        .prepare(&format!(
            "SELECT c.id, c.created_at, v.name, v.level, v.tasks_priority, {}
             FROM categories c JOIN category_versions v ON v.category_id = c.id
             ORDER BY c.id = 'tasks', c.created_at, c.id, v.effective_on, v.recorded_at, v.id",
            STAMP
                .split(", ")
                .map(|s| format!("v.{s}"))
                .collect::<Vec<_>>()
                .join(", ")
        ))
        .map_err(sql)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                CategoryVersion {
                    name: row.get(2)?,
                    level: row.get(3)?,
                    tasks_priority: row.get(4)?,
                    stamp: stamp(row, 5)?,
                },
            ))
        })
        .map_err(sql)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(sql)?;
    Ok(group(rows)
        .into_iter()
        .map(|(id, created_at, versions)| Category {
            id,
            created_at,
            versions,
        })
        .collect())
}

pub fn save_category_version(
    connection: &mut Connection,
    input: &NewCategoryVersion,
) -> Result<Category> {
    let reason = input.change.check()?;
    let transaction = connection.transaction().map_err(sql)?;
    let id = identity(&transaction, "categories", &input.category_id, &[])?;
    transaction
        .execute(
            "INSERT INTO category_versions
               (category_id, effective_on, name, level, tasks_priority, retired, reason, meeting_id, recorded_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                id,
                input.change.effective_on,
                input.name.trim(),
                input.level,
                input.tasks_priority.as_deref().unwrap_or("Medium"),
                input.change.retired,
                reason,
                input.change.meeting_id,
                now(&transaction)?,
                device(&transaction)?
            ],
        )
        .map_err(sql)?;
    transaction.commit().map_err(sql)?;
    find(categories(connection)?, &id, |c| &c.id)
}

fn find<T>(list: Vec<T>, id: &str, key: impl Fn(&T) -> &String) -> Result<T> {
    list.into_iter()
        .find(|item| key(item) == id)
        .ok_or_else(|| "That couldn't be found.".into())
}

// Goals

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GoalVersion {
    #[serde(flatten)]
    pub stamp: VersionStamp,
    pub category_id: String,
    pub name: String,
    pub priority: String,
    pub elevated: bool,
    pub style: String,
    pub config: Value,
}

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Goal {
    pub id: String,
    pub created_at: String,
    pub versions: Vec<GoalVersion>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewGoalVersion {
    /// None creates the goal.
    pub goal_id: Option<String>,
    pub category_id: String,
    pub name: String,
    pub priority: String,
    #[serde(default)]
    pub elevated: bool,
    pub style: String,
    pub config: Value,
    #[serde(flatten)]
    pub change: Change,
}

pub fn goals(connection: &Connection) -> Result<Vec<Goal>> {
    let mut statement = connection
        .prepare(&format!(
            "SELECT g.id, g.created_at, v.category_id, v.name, v.priority, v.elevated, v.style, v.style_config, {}
             FROM goals g JOIN goal_versions v ON v.goal_id = g.id
             ORDER BY g.created_at, g.id, v.effective_on, v.recorded_at, v.id",
            STAMP.split(", ").map(|s| format!("v.{s}")).collect::<Vec<_>>().join(", ")
        ))
        .map_err(sql)?;
    let rows = statement
        .query_map([], |row| {
            let config: String = row.get(7)?;
            Ok((
                row.get(0)?,
                row.get(1)?,
                GoalVersion {
                    category_id: row.get(2)?,
                    name: row.get(3)?,
                    priority: row.get(4)?,
                    elevated: row.get::<_, i64>(5)? == 1,
                    style: row.get(6)?,
                    config: serde_json::from_str(&config).unwrap_or(Value::Null),
                    stamp: stamp(row, 8)?,
                },
            ))
        })
        .map_err(sql)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(sql)?;
    Ok(group(rows)
        .into_iter()
        .map(|(id, created_at, versions)| Goal {
            id,
            created_at,
            versions,
        })
        .collect())
}

pub fn save_goal_version(connection: &mut Connection, input: &NewGoalVersion) -> Result<Goal> {
    let reason = input.change.check()?;
    styles::check_config(&input.style, &input.config)?;
    let transaction = connection.transaction().map_err(sql)?;
    let id = identity(&transaction, "goals", &input.goal_id, &[])?;
    transaction
        .execute(
            "INSERT INTO goal_versions
               (goal_id, effective_on, category_id, name, priority, elevated, style, style_config,
                retired, reason, meeting_id, recorded_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![
                id,
                input.change.effective_on,
                input.category_id,
                input.name.trim(),
                input.priority,
                input.elevated,
                input.style,
                input.config.to_string(),
                input.change.retired,
                reason,
                input.change.meeting_id,
                now(&transaction)?,
                device(&transaction)?
            ],
        )
        .map_err(sql)?;
    transaction.commit().map_err(sql)?;
    find(goals(connection)?, &id, |g| &g.id)
}

// Signals

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SignalVersion {
    #[serde(flatten)]
    pub stamp: VersionStamp,
    pub name: String,
}

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Signal {
    pub id: String,
    pub created_at: String,
    pub versions: Vec<SignalVersion>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSignalVersion {
    pub signal_id: Option<String>,
    pub name: String,
    #[serde(flatten)]
    pub change: Change,
}

pub fn signals(connection: &Connection) -> Result<Vec<Signal>> {
    let mut statement = connection
        .prepare(&format!(
            "SELECT s.id, s.created_at, v.name, {}
             FROM signals s JOIN signal_versions v ON v.signal_id = s.id
             ORDER BY s.created_at, s.id, v.effective_on, v.recorded_at, v.id",
            STAMP
                .split(", ")
                .map(|s| format!("v.{s}"))
                .collect::<Vec<_>>()
                .join(", ")
        ))
        .map_err(sql)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                SignalVersion {
                    name: row.get(2)?,
                    stamp: stamp(row, 3)?,
                },
            ))
        })
        .map_err(sql)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(sql)?;
    Ok(group(rows)
        .into_iter()
        .map(|(id, created_at, versions)| Signal {
            id,
            created_at,
            versions,
        })
        .collect())
}

pub fn save_signal_version(
    connection: &mut Connection,
    input: &NewSignalVersion,
) -> Result<Signal> {
    let reason = input.change.check_with(false)?;
    let transaction = connection.transaction().map_err(sql)?;
    let id = identity(&transaction, "signals", &input.signal_id, &[])?;
    transaction
        .execute(
            "INSERT INTO signal_versions (signal_id, effective_on, name, retired, reason, meeting_id, recorded_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                id,
                input.change.effective_on,
                input.name.trim(),
                input.change.retired,
                reason,
                input.change.meeting_id,
                now(&transaction)?,
                device(&transaction)?
            ],
        )
        .map_err(sql)?;
    transaction.commit().map_err(sql)?;
    find(signals(connection)?, &id, |s| &s.id)
}

// Trajectory

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrajectoryVersion {
    #[serde(flatten)]
    pub stamp: VersionStamp,
    pub text: String,
    pub position: i64,
}

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TrajectoryItem {
    pub id: String,
    pub kind: String,
    /// A vision or mark's area (ADR-0025); none for the whole-life line.
    pub category_id: Option<String>,
    /// A stepping stone's stage, 'near' or 'far'; none for the others.
    pub stage: Option<String>,
    pub created_at: String,
    pub versions: Vec<TrajectoryVersion>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewTrajectoryVersion {
    /// None creates the item; for the vision and the marks, the existing one is used.
    pub item_id: Option<String>,
    pub kind: String,
    /// A vision or mark's area; fixed once the item is created.
    #[serde(default)]
    pub category_id: Option<String>,
    /// Needed to create a stepping stone; fixed once created.
    #[serde(default)]
    pub stage: Option<String>,
    pub text: String,
    #[serde(default)]
    pub position: i64,
    #[serde(flatten)]
    pub change: Change,
}

pub fn trajectory(connection: &Connection) -> Result<Vec<TrajectoryItem>> {
    let mut statement = connection
        .prepare(&format!(
            "SELECT t.id, t.created_at, t.kind, t.category_id, t.stage, v.text, v.position, {}
             FROM trajectory_items t JOIN trajectory_versions v ON v.item_id = t.id
             ORDER BY t.created_at, t.id, v.effective_on, v.recorded_at, v.id",
            STAMP
                .split(", ")
                .map(|s| format!("v.{s}"))
                .collect::<Vec<_>>()
                .join(", ")
        ))
        .map_err(sql)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get(1)?,
                (
                    (
                        row.get::<_, String>(2)?,
                        row.get::<_, Option<String>>(3)?,
                        row.get::<_, Option<String>>(4)?,
                    ),
                    TrajectoryVersion {
                        text: row.get(5)?,
                        position: row.get(6)?,
                        stamp: stamp(row, 7)?,
                    },
                ),
            ))
        })
        .map_err(sql)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(sql)?;
    Ok(group(rows)
        .into_iter()
        .map(|(id, created_at, versions)| {
            let (kind, category_id, stage) = versions[0].0.clone();
            TrajectoryItem {
                id,
                created_at,
                kind,
                category_id,
                stage,
                versions: versions.into_iter().map(|(_, v)| v).collect(),
            }
        })
        .collect())
}

pub fn save_trajectory_version(
    connection: &mut Connection,
    input: &NewTrajectoryVersion,
) -> Result<TrajectoryItem> {
    let reason = input.change.check()?;
    let transaction = connection.transaction().map_err(sql)?;
    let mut item_id = input.item_id.clone();
    if item_id.is_none() && input.kind != "stepping-stone" {
        item_id = transaction
            .query_row(
                "SELECT id FROM trajectory_items WHERE kind = ?1 AND category_id IS ?2",
                params![input.kind, input.category_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(sql)?;
    }
    if item_id.is_none() && input.kind == "stepping-stone" && input.stage.is_none() {
        return Err("Say which stretch the stepping stone is for.".into());
    }
    let mut extra = vec![("kind", input.kind.as_str())];
    if let Some(category_id) = &input.category_id {
        extra.push(("category_id", category_id));
    }
    if input.kind == "stepping-stone" {
        if let Some(stage) = &input.stage {
            extra.push(("stage", stage));
        }
    }
    let id = identity(&transaction, "trajectory_items", &item_id, &extra)?;
    transaction
        .execute(
            "INSERT INTO trajectory_versions
               (item_id, effective_on, text, position, retired, reason, meeting_id, recorded_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                id,
                input.change.effective_on,
                input.text.trim(),
                input.position,
                input.change.retired,
                reason,
                input.change.meeting_id,
                now(&transaction)?,
                device(&transaction)?
            ],
        )
        .map_err(sql)?;
    transaction.commit().map_err(sql)?;
    find(trajectory(connection)?, &id, |t| &t.id)
}

// Tasks

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TaskVersion {
    pub id: String,
    pub title: String,
    pub category_id: String,
    pub priority: String,
    pub quarter: String,
    pub due_on: Option<String>,
    pub status: String,
    pub done_on: Option<String>,
    pub reason: Option<String>,
    pub meeting_id: Option<String>,
    pub recorded_at: String,
}

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub added_on: String,
    /// Set when the task was part of a meeting's plan (ADR-0011).
    pub planned_at: Option<String>,
    pub created_at: String,
    pub versions: Vec<TaskVersion>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewTaskVersion {
    /// None adds the task, on `added_on`, as part of `planned_at`'s plan if given.
    pub task_id: Option<String>,
    pub added_on: Option<String>,
    pub planned_at: Option<String>,
    pub title: String,
    pub category_id: String,
    pub priority: String,
    pub quarter: String,
    pub due_on: Option<String>,
    pub status: String,
    pub done_on: Option<String>,
    pub reason: Option<String>,
    pub meeting_id: Option<String>,
}

pub fn tasks(connection: &Connection) -> Result<Vec<Task>> {
    let mut statement = connection
        .prepare(
            "SELECT t.id, t.added_on, t.meeting_id, t.created_at,
                    v.id, v.title, v.category_id, v.priority, v.quarter, v.due_on, v.status, v.done_on,
                    v.reason, v.meeting_id, v.recorded_at
             FROM tasks t JOIN task_versions v ON v.task_id = t.id
             ORDER BY t.created_at, t.id, v.recorded_at, v.id",
        )
        .map_err(sql)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                (
                    row.get::<_, String>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, String>(3)?,
                ),
                TaskVersion {
                    id: row.get(4)?,
                    title: row.get(5)?,
                    category_id: row.get(6)?,
                    priority: row.get(7)?,
                    quarter: row.get(8)?,
                    due_on: row.get(9)?,
                    status: row.get(10)?,
                    done_on: row.get(11)?,
                    reason: row.get(12)?,
                    meeting_id: row.get(13)?,
                    recorded_at: row.get(14)?,
                },
            ))
        })
        .map_err(sql)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(sql)?;
    let mut out: Vec<Task> = vec![];
    for (id, (added_on, planned_at, created_at), version) in rows {
        match out.last_mut() {
            Some(task) if task.id == id => task.versions.push(version),
            _ => out.push(Task {
                id,
                added_on,
                planned_at,
                created_at,
                versions: vec![version],
            }),
        }
    }
    Ok(out)
}

pub fn save_task_version(connection: &mut Connection, input: &NewTaskVersion) -> Result<Task> {
    let reason = reason(&input.reason);
    if input.status == "dropped" && reason.is_none() {
        return Err("Say why the task is dropped, so the record shows it.".into());
    }
    if input.meeting_id.is_some() && reason.is_none() {
        return Err("Changes at a meeting need a reason.".into());
    }
    for day in [&input.due_on, &input.done_on, &input.added_on]
        .into_iter()
        .flatten()
    {
        check_day(day)?;
    }
    let transaction = connection.transaction().map_err(sql)?;
    let id = match &input.task_id {
        Some(_) => identity(&transaction, "tasks", &input.task_id, &[])?,
        None => {
            let added_on = input
                .added_on
                .as_deref()
                .ok_or("A new task needs the day it was added.")?;
            let mut extra = vec![("added_on", added_on)];
            if let Some(meeting) = &input.planned_at {
                extra.push(("meeting_id", meeting.as_str()));
            }
            identity(&transaction, "tasks", &None, &extra)?
        }
    };
    transaction
        .execute(
            "INSERT INTO task_versions
               (task_id, title, category_id, priority, quarter, due_on, status, done_on, reason, meeting_id, recorded_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                id,
                input.title.trim(),
                input.category_id,
                input.priority,
                input.quarter,
                input.due_on,
                input.status,
                input.done_on,
                reason,
                input.meeting_id,
                now(&transaction)?,
                device(&transaction)?
            ],
        )
        .map_err(sql)?;
    transaction.commit().map_err(sql)?;
    find(tasks(connection)?, &id, |t| &t.id)
}

// Focus

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Focus {
    pub quarter: String,
    pub category_id: Option<String>,
    pub reason: Option<String>,
    pub recorded_at: String,
}

pub fn focus(connection: &Connection, quarter: &str) -> Result<Option<Focus>> {
    connection
        .query_row(
            "SELECT quarter, category_id, reason, recorded_at FROM focus_choices
             WHERE quarter = ?1 ORDER BY recorded_at DESC, id DESC LIMIT 1",
            [quarter],
            |row| {
                Ok(Focus {
                    quarter: row.get(0)?,
                    category_id: row.get(1)?,
                    reason: row.get(2)?,
                    recorded_at: row.get(3)?,
                })
            },
        )
        .optional()
        .map_err(sql)
}

/// Chooses the quarter's focus; `None` clears it. The newest choice wins.
pub fn choose_focus(
    connection: &Connection,
    quarter: &str,
    category_id: Option<&str>,
    why: &Option<String>,
    meeting_id: Option<&str>,
) -> Result<Focus> {
    connection
        .execute(
            "INSERT INTO focus_choices (quarter, category_id, reason, meeting_id, recorded_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![quarter, category_id, reason(why), meeting_id, now(connection)?, device(connection)?],
        )
        .map_err(sql)?;
    focus(connection, quarter)?.ok_or_else(|| "The focus couldn't be saved.".into())
}

// ---------------------------------------------------------------- the daily log

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CheckIn {
    pub id: String,
    pub goal_id: String,
    pub day: String,
    pub value: Value,
    pub logged_at: String,
}

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SignalRating {
    pub id: String,
    pub signal_id: String,
    pub day: String,
    pub rating: Option<i64>,
    pub logged_at: String,
}

/// Each goal's current entry for each day from `start` to `end`: the newest row wins (ADR-0003).
pub fn check_ins(connection: &Connection, start: &str, end: &str) -> Result<Vec<CheckIn>> {
    let mut statement = connection
        .prepare(
            "SELECT id, goal_id, day, value, logged_at FROM check_ins_current
             WHERE day BETWEEN ?1 AND ?2 ORDER BY day, goal_id",
        )
        .map_err(sql)?;
    let rows = statement
        .query_map([start, end], |row| {
            let value: String = row.get(3)?;
            Ok(CheckIn {
                id: row.get(0)?,
                goal_id: row.get(1)?,
                day: row.get(2)?,
                value: serde_json::from_str(&value).unwrap_or(Value::Null),
                logged_at: row.get(4)?,
            })
        })
        .map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

/// Logs a goal's entry for a day, today or any past day (ADR-0016). Never an
/// edit: a correction is a new row, and the newest wins.
pub fn log_check_in(
    connection: &Connection,
    goal_id: &str,
    day: &str,
    value: &Value,
) -> Result<CheckIn> {
    check_day(day)?;
    let version: Option<(String, i64)> = connection
        .query_row(
            "SELECT style_config, retired FROM goal_versions WHERE goal_id = ?1 AND effective_on <= ?2
             ORDER BY effective_on DESC, recorded_at DESC, id DESC LIMIT 1",
            params![goal_id, day],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(sql)?;
    let config = match version {
        Some((config, 0)) => serde_json::from_str::<Value>(&config).map_err(|e| e.to_string())?,
        _ => return Err("That goal wasn't being tracked on that day.".into()),
    };
    styles::check_value(&config, value)?;
    let logged_at = now(connection)?;
    let id: String = connection
        .query_row(
            "INSERT INTO check_ins (goal_id, day, value, logged_at, device_id) VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id",
            params![goal_id, day, value.to_string(), logged_at, device(connection)?],
            |row| row.get(0),
        )
        .map_err(sql)?;
    Ok(CheckIn {
        id,
        goal_id: goal_id.into(),
        day: day.into(),
        value: value.clone(),
        logged_at,
    })
}

pub fn signal_ratings(
    connection: &Connection,
    start: &str,
    end: &str,
) -> Result<Vec<SignalRating>> {
    let mut statement = connection
        .prepare(
            "SELECT id, signal_id, day, rating, logged_at FROM signal_ratings_current
             WHERE day BETWEEN ?1 AND ?2 ORDER BY day, signal_id",
        )
        .map_err(sql)?;
    let rows = statement
        .query_map([start, end], |row| {
            Ok(SignalRating {
                id: row.get(0)?,
                signal_id: row.get(1)?,
                day: row.get(2)?,
                rating: row.get(3)?,
                logged_at: row.get(4)?,
            })
        })
        .map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

/// Rates a Signal for a day, 1 to 10; `None` clears the day.
pub fn rate_signal(
    connection: &Connection,
    signal_id: &str,
    day: &str,
    rating: Option<i64>,
) -> Result<SignalRating> {
    check_day(day)?;
    if rating.is_some_and(|r| !(1..=10).contains(&r)) {
        return Err("A Signal is rated from 1 to 10.".into());
    }
    let logged_at = now(connection)?;
    let id: String = connection
        .query_row(
            "INSERT INTO signal_ratings (signal_id, day, rating, logged_at, device_id) VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id",
            params![signal_id, day, rating, logged_at, device(connection)?],
            |row| row.get(0),
        )
        .map_err(sql)?;
    Ok(SignalRating {
        id,
        signal_id: signal_id.into(),
        day: day.into(),
        rating,
        logged_at,
    })
}

// ---------------------------------------------------------------- quarterly and yearly meetings

/// A meeting and every step reached in it (ADR-0014).
#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MeetingState {
    pub meeting: Meeting,
    pub steps: Vec<StepReached>,
}

fn steps_of(connection: &Connection, meeting_id: &str) -> Result<Vec<StepReached>> {
    let mut statement = connection
        .prepare("SELECT step, reached_at FROM meeting_steps WHERE meeting_id = ?1 ORDER BY reached_at, id")
        .map_err(sql)?;
    let steps = statement
        .query_map([meeting_id], |row| {
            Ok(StepReached {
                step: row.get(0)?,
                reached_at: row.get(1)?,
            })
        })
        .map_err(sql)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(sql)?;
    Ok(steps)
}

/// Every meeting, oldest first. The first yearly one is the onboarding.
pub fn meetings(connection: &Connection) -> Result<Vec<Meeting>> {
    let mut statement = connection
        .prepare(&format!(
            "SELECT {MEETING_COLUMNS} FROM meetings ORDER BY started_at, id"
        ))
        .map_err(sql)?;
    let rows = statement.query_map([], meeting_row).map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

pub fn meeting(connection: &Connection, meeting_id: &str) -> Result<MeetingState> {
    let meeting = connection
        .query_row(
            &format!("SELECT {MEETING_COLUMNS} FROM meetings WHERE id = ?1"),
            [meeting_id],
            meeting_row,
        )
        .optional()
        .map_err(sql)?
        .ok_or("That meeting doesn't exist.")?;
    Ok(MeetingState {
        steps: steps_of(connection, meeting_id)?,
        meeting,
    })
}

/// Starts a quarterly or yearly meeting for a period, or returns the one
/// already started for it. Only one meeting is open at a time, and a period
/// that has had its meeting doesn't get another (ADR-0002).
pub fn begin_meeting(
    connection: &Connection,
    kind: &str,
    period_start: &str,
    period_end: &str,
) -> Result<MeetingState> {
    if kind != "quarterly" && kind != "yearly" {
        return Err("A meeting is quarterly or yearly.".into());
    }
    check_day(period_start)?;
    check_day(period_end)?;
    let all = meetings(connection)?;
    if let Some(same) = all
        .iter()
        .find(|m| m.kind == kind && m.period_start == period_start)
    {
        if same.finished_at.is_some() {
            return Err("That meeting has already been held.".into());
        }
        return meeting(connection, &same.id);
    }
    if all.iter().any(|m| m.finished_at.is_none()) {
        return Err("Another meeting is still open. Finish it first.".into());
    }
    if meeting_skips(connection)?
        .iter()
        .any(|s| s.kind == kind && s.period_start == period_start)
    {
        return Err("That meeting was skipped.".into());
    }
    let id: String = connection
        .query_row(
            "INSERT INTO meetings (kind, period_start, period_end, started_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id",
            params![
                kind,
                period_start,
                period_end,
                now(connection)?,
                device(connection)?
            ],
            |row| row.get(0),
        )
        .map_err(sql)?;
    meeting(connection, &id)
}

// ---------------------------------------------------------------- the question draw

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DrawnQuestion {
    pub bucket: String,
    pub prompt: String,
}

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct QuestionDraw {
    pub meeting_id: String,
    pub position: i64,
    pub bucket: String,
    pub prompt: String,
    pub drawn_at: String,
}

/// Every question drawn for meetings of a kind, newest meeting first, each
/// meeting's questions in the order asked.
pub fn question_draws(connection: &Connection, kind: &str) -> Result<Vec<QuestionDraw>> {
    let mut statement = connection
        .prepare(
            "SELECT d.meeting_id, d.position, d.bucket, d.prompt, d.drawn_at
             FROM question_draws d JOIN meetings m ON m.id = d.meeting_id
             WHERE m.kind = ?1
             ORDER BY d.drawn_at DESC, d.meeting_id, d.position",
        )
        .map_err(sql)?;
    let rows = statement
        .query_map([kind], |row| {
            Ok(QuestionDraw {
                meeting_id: row.get(0)?,
                position: row.get(1)?,
                bucket: row.get(2)?,
                prompt: row.get(3)?,
                drawn_at: row.get(4)?,
            })
        })
        .map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

fn draws_for(connection: &Connection, meeting_id: &str) -> Result<Vec<QuestionDraw>> {
    let mut statement = connection
        .prepare(
            "SELECT meeting_id, position, bucket, prompt, drawn_at FROM question_draws
             WHERE meeting_id = ?1 ORDER BY position",
        )
        .map_err(sql)?;
    let rows = statement
        .query_map([meeting_id], |row| {
            Ok(QuestionDraw {
                meeting_id: row.get(0)?,
                position: row.get(1)?,
                bucket: row.get(2)?,
                prompt: row.get(3)?,
                drawn_at: row.get(4)?,
            })
        })
        .map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

/// Saves a meeting's draw, once (ADR-0016). A meeting that already has its
/// draw keeps it, and gets it back.
pub fn save_question_draw(
    connection: &mut Connection,
    meeting_id: &str,
    questions: &[DrawnQuestion],
) -> Result<Vec<QuestionDraw>> {
    open_meeting(connection, meeting_id)?;
    let existing = draws_for(connection, meeting_id)?;
    if !existing.is_empty() {
        return Ok(existing);
    }
    let transaction = connection.transaction().map_err(sql)?;
    let at = now(&transaction)?;
    let device = device(&transaction)?;
    for (position, question) in questions.iter().enumerate() {
        transaction
            .execute(
                "INSERT INTO question_draws (meeting_id, position, bucket, prompt, drawn_at, device_id)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![meeting_id, position as i64, question.bucket, question.prompt.trim(), at, device],
            )
            .map_err(sql)?;
    }
    transaction.commit().map_err(sql)?;
    draws_for(connection, meeting_id)
}

// ---------------------------------------------------------------- report copies

/// The app's own untouched copy of a report (ADR-0002).
#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReportCopy {
    pub meeting_id: String,
    pub file_name: String,
    pub markdown: String,
    pub written_at: String,
}

fn report_row(row: &Row) -> rusqlite::Result<ReportCopy> {
    Ok(ReportCopy {
        meeting_id: row.get(0)?,
        file_name: row.get(1)?,
        markdown: row.get(2)?,
        written_at: row.get(3)?,
    })
}

pub fn report_copies(connection: &Connection) -> Result<Vec<ReportCopy>> {
    let mut statement = connection
        .prepare("SELECT meeting_id, file_name, markdown, written_at FROM reports ORDER BY written_at, id")
        .map_err(sql)?;
    let rows = statement.query_map([], report_row).map_err(sql)?;
    rows.collect::<rusqlite::Result<_>>().map_err(sql)
}

pub fn report_copy(connection: &Connection, meeting_id: &str) -> Result<Option<ReportCopy>> {
    connection
        .query_row(
            "SELECT meeting_id, file_name, markdown, written_at FROM reports WHERE meeting_id = ?1",
            [meeting_id],
            report_row,
        )
        .optional()
        .map_err(sql)
}

/// Keeps the report of a finished meeting, once. A meeting's report is never
/// replaced: asked again, this returns the copy already kept.
pub fn keep_report(
    connection: &Connection,
    meeting_id: &str,
    file_name: &str,
    markdown: &str,
) -> Result<ReportCopy> {
    if let Some(kept) = report_copy(connection, meeting_id)? {
        return Ok(kept);
    }
    let finished: Option<Option<String>> = connection
        .query_row(
            "SELECT finished_at FROM meetings WHERE id = ?1",
            [meeting_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(sql)?;
    match finished {
        None => return Err("That meeting doesn't exist.".into()),
        Some(None) => return Err("A report is written when its meeting is over.".into()),
        Some(Some(_)) => {}
    }
    crate::reports::check_file_name(file_name)?;
    connection
        .execute(
            "INSERT INTO reports (meeting_id, file_name, markdown, written_at, device_id)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                meeting_id,
                file_name,
                markdown,
                now(connection)?,
                device(connection)?
            ],
        )
        .map_err(sql)?;
    report_copy(connection, meeting_id)?.ok_or_else(|| "The report couldn't be kept.".into())
}

// ---------------------------------------------------------------- settings

/// Local settings (ADR-0001): they stay on this device and never sync.
#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// Where reports are written; none until the user picks one.
    pub report_folder: Option<String>,
    /// Lets the next meeting start before its days, for trying it out.
    pub early_meetings: bool,
    /// Whether the first check-in has offered Signals yet.
    pub signals_offered: bool,
    /// Light, dark, or following the system's setting: one of `APPEARANCES`.
    pub appearance: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            report_folder: None,
            early_meetings: false,
            signals_offered: false,
            appearance: SYSTEM_APPEARANCE.to_string(),
        }
    }
}

/// What Settings offers for light and dark; the first follows the system.
pub const APPEARANCES: [&str; 3] = [SYSTEM_APPEARANCE, "light", "dark"];
const SYSTEM_APPEARANCE: &str = "system";
const APPEARANCE: &str = "appearance";

const SIGNALS_OFFERED: &str = "signals_offered";
const REPORT_FOLDER: &str = "report_folder";
const EARLY_MEETINGS: &str = "early_meetings";

fn setting(connection: &Connection, key: &str) -> Result<Option<String>> {
    connection
        .query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
            row.get(0)
        })
        .optional()
        .map_err(sql)
}

fn set_setting(connection: &Connection, key: &str, value: Option<&str>) -> Result<()> {
    match value {
        Some(value) => connection.execute(
            "INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            params![key, value, now(connection)?],
        ),
        None => connection.execute("DELETE FROM settings WHERE key = ?1", [key]),
    }
    .map_err(sql)?;
    Ok(())
}

pub fn settings(connection: &Connection) -> Result<Settings> {
    Ok(Settings {
        report_folder: setting(connection, REPORT_FOLDER)?,
        early_meetings: setting(connection, EARLY_MEETINGS)?.as_deref() == Some("1"),
        signals_offered: setting(connection, SIGNALS_OFFERED)?.as_deref() == Some("1"),
        appearance: setting(connection, APPEARANCE)?
            .filter(|value| APPEARANCES.contains(&value.as_str()))
            .unwrap_or_else(|| SYSTEM_APPEARANCE.to_string()),
    })
}

/// Sets the report folder: an existing folder, given as a whole path. `None` forgets it.
pub fn set_report_folder(connection: &Connection, folder: Option<&str>) -> Result<Settings> {
    if let Some(folder) = folder {
        let path = std::path::Path::new(folder);
        if !path.is_absolute() || !path.is_dir() {
            return Err("That folder can't be found.".into());
        }
    }
    set_setting(connection, REPORT_FOLDER, folder)?;
    settings(connection)
}

pub fn set_early_meetings(connection: &Connection, on: bool) -> Result<Settings> {
    set_setting(connection, EARLY_MEETINGS, on.then_some("1"))?;
    settings(connection)
}

/// Sets light, dark or the system's own. Following the system is the default, so it is stored as nothing.
pub fn set_appearance(connection: &Connection, appearance: &str) -> Result<Settings> {
    if !APPEARANCES.contains(&appearance) {
        return Err("Waystone can only be light, dark, or follow the system.".into());
    }
    set_setting(
        connection,
        APPEARANCE,
        (appearance != SYSTEM_APPEARANCE).then_some(appearance),
    )?;
    settings(connection)
}

pub fn set_signals_offered(connection: &Connection, on: bool) -> Result<Settings> {
    set_setting(connection, SIGNALS_OFFERED, on.then_some("1"))?;
    settings(connection)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database;
    use serde_json::json;

    fn fresh() -> Connection {
        let mut connection = Connection::open_in_memory().unwrap();
        database::configure(&connection).unwrap();
        database::migrate(&mut connection).unwrap();
        connection
    }

    fn change(day: &str) -> Change {
        Change {
            effective_on: day.into(),
            retired: false,
            reason: None,
            meeting_id: None,
        }
    }

    fn category(connection: &mut Connection, name: &str) -> Category {
        save_category_version(
            connection,
            &NewCategoryVersion {
                category_id: None,
                name: name.into(),
                level: "Important".into(),
                tasks_priority: None,
                change: change("2026-12-31"),
            },
        )
        .unwrap()
    }

    fn goal(connection: &mut Connection, category_id: &str, config: Value) -> Goal {
        save_goal_version(
            connection,
            &NewGoalVersion {
                goal_id: None,
                category_id: category_id.into(),
                name: "Work out".into(),
                priority: "High".into(),
                elevated: false,
                style: config["style"].as_str().unwrap().into(),
                config,
                change: change("2027-01-01"),
            },
        )
        .unwrap()
    }

    #[test]
    fn keeps_the_newest_name_and_birthday() {
        let connection = fresh();
        assert_eq!(profile(&connection).unwrap(), Profile::default());
        set_profile(&connection, "  Sam ", "1990-04-12").unwrap();
        let changed = set_profile(&connection, "Sam Example", "1990-04-12").unwrap();
        assert_eq!(changed.name.as_deref(), Some("Sam Example"));
        assert_eq!(changed.birthday.as_deref(), Some("1990-04-12"));
        let entries: i64 = connection
            .query_row("SELECT count(*) FROM profile_entries", [], |r| r.get(0))
            .unwrap();
        assert_eq!(entries, 3);
        assert!(set_profile(&connection, " ", "1990-04-12").is_err());
        assert!(set_profile(&connection, "Sam", "12/04/1990").is_err());
    }

    #[test]
    fn keeps_the_faith_preference_and_its_tradition() {
        let connection = fresh();
        let entries = || -> i64 {
            connection
                .query_row("SELECT count(*) FROM profile_entries", [], |r| r.get(0))
                .unwrap()
        };
        let set = set_faith(&connection, "faith", Some("christian")).unwrap();
        assert_eq!(set.faith.as_deref(), Some("faith"));
        assert_eq!(set.tradition.as_deref(), Some("christian"));
        assert_eq!(entries(), 2);
        // The same again records nothing new.
        set_faith(&connection, "faith", Some("christian")).unwrap();
        assert_eq!(entries(), 2);
        // Another choice clears the tradition, by a new entry.
        let spiritual = set_faith(&connection, "spiritual", None).unwrap();
        assert_eq!(spiritual.faith.as_deref(), Some("spiritual"));
        assert_eq!(spiritual.tradition, None);
        assert_eq!(entries(), 4);
        // Leaving it out never needs a tradition entry when none was held.
        let other = fresh();
        set_faith(&other, "none", None).unwrap();
        let held: i64 = other
            .query_row("SELECT count(*) FROM profile_entries", [], |r| r.get(0))
            .unwrap();
        assert_eq!(held, 1);
        // The name and birthday are untouched, and kept beside it.
        set_profile(&connection, "Sam", "1990-04-12").unwrap();
        assert_eq!(
            profile(&connection).unwrap().faith.as_deref(),
            Some("spiritual")
        );
        assert!(set_faith(&connection, "religious", None).is_err());
        assert!(set_faith(&connection, "spiritual", Some("christian")).is_err());
        assert!(set_faith(&connection, "faith", Some("Christian; DROP")).is_err());
        // The database holds the line too (migration 0005).
        let insert = |key: &str, value: &str| {
            connection.execute(
                "INSERT INTO profile_entries (key, value, recorded_at, device_id) VALUES (?1, ?2, 't', 'd')",
                [key, value],
            )
        };
        assert!(insert("faith", "religious").is_err());
        assert!(insert("tradition", "Christian").is_err());
        assert!(insert("tradition", "").is_ok());
    }

    #[test]
    fn starts_the_onboarding_once_and_records_each_step() {
        let connection = fresh();
        assert!(onboarding(&connection).unwrap().meeting.is_none());
        let first = begin_onboarding(&connection, "2025-12-29", "2027-01-03").unwrap();
        let again = begin_onboarding(&connection, "2025-12-29", "2027-01-03").unwrap();
        let meeting = first.meeting.unwrap();
        assert_eq!(again.meeting.unwrap().id, meeting.id);
        reach_step(&connection, &meeting.id, "profile").unwrap();
        reach_step(&connection, &meeting.id, "opening").unwrap();
        let steps = onboarding(&connection).unwrap().steps;
        assert_eq!(
            steps.iter().map(|s| s.step.as_str()).collect::<Vec<_>>(),
            ["profile", "opening"]
        );
        assert!(steps[0].reached_at < steps[1].reached_at);
        finish_meeting(&connection, &meeting.id).unwrap();
        assert!(reach_step(&connection, &meeting.id, "reveal").is_err());
    }

    #[test]
    fn saves_answers_as_typed_and_fixes_them_when_the_meeting_ends() {
        let connection = fresh();
        let meeting = begin_onboarding(&connection, "2025-12-29", "2027-01-03")
            .unwrap()
            .meeting
            .unwrap();
        save_answer(
            &connection,
            &meeting.id,
            "year",
            "What surprised you?",
            "The garden",
        )
        .unwrap();
        save_answer(
            &connection,
            &meeting.id,
            "year",
            "What surprised you?",
            "The garden, mostly",
        )
        .unwrap();
        let saved = answers(&connection, &meeting.id).unwrap();
        assert_eq!(saved.len(), 1);
        assert_eq!(saved[0].answer, "The garden, mostly");

        let memory = add_memory(
            &connection,
            &NewMemory::at(&meeting.id, "  Swimming in\nthe lake "),
        )
        .unwrap();
        assert_eq!(memory.text, "Swimming in the lake");
        edit_memory(&connection, &memory.id, "Swimming in the cold lake", None).unwrap();
        let spare = add_memory(&connection, &NewMemory::at(&meeting.id, "A typo")).unwrap();
        remove_memory(&connection, &spare.id).unwrap();
        assert_eq!(memories(&connection, &meeting.id).unwrap().len(), 1);

        finish_meeting(&connection, &meeting.id).unwrap();
        assert!(save_answer(&connection, &meeting.id, "year", "What surprised you?", "x").is_err());
        // A memory can still be changed from Settings (ADR-0038), never removed.
        assert!(remove_memory(&connection, &memory.id).is_err());
    }

    #[test]
    fn sets_felt_scores_from_0_to_100_for_good() {
        let mut connection = fresh();
        let meeting = begin_onboarding(&connection, "2025-12-29", "2027-01-03")
            .unwrap()
            .meeting
            .unwrap();
        let overall = |score: f64| NewFeltScore {
            meeting_id: meeting.id.clone(),
            scope: "overall".into(),
            category_id: None,
            goal_id: None,
            score,
            note: Some(" ".into()),
        };
        assert!(enter_felt_score(&connection, &overall(101.0)).is_err());
        let entered = enter_felt_score(&connection, &overall(64.0)).unwrap();
        assert_eq!(entered.note, None);
        assert_eq!(
            enter_felt_score(&connection, &overall(80.0)).unwrap_err(),
            "That score is already set."
        );

        let health = category(&mut connection, "Health");
        enter_felt_score(
            &connection,
            &NewFeltScore {
                meeting_id: meeting.id.clone(),
                scope: "category".into(),
                category_id: Some(health.id),
                goal_id: None,
                score: 55.0,
                note: Some("Slept badly in spring".into()),
            },
        )
        .unwrap();
        let scores = felt_scores(&connection, &meeting.id).unwrap();
        assert_eq!(scores.len(), 2);
        assert_eq!(scores[1].note.as_deref(), Some("Slept badly in spring"));
    }

    #[test]
    fn versions_categories_and_asks_why_on_retiring() {
        let mut connection = fresh();
        let health = category(&mut connection, "Health");
        let mut input = NewCategoryVersion {
            category_id: Some(health.id.clone()),
            name: "Health".into(),
            level: "Core".into(),
            tasks_priority: None,
            change: change("2026-12-31"),
        };
        let changed = save_category_version(&mut connection, &input).unwrap();
        assert_eq!(changed.versions.len(), 2);
        assert_eq!(changed.versions[1].level, "Core");

        input.change.retired = true;
        assert!(save_category_version(&mut connection, &input).is_err());
        input.change.reason = Some("Folded into Fitness".into());
        assert!(
            save_category_version(&mut connection, &input)
                .unwrap()
                .versions[2]
                .stamp
                .retired
        );

        input.change = Change {
            meeting_id: Some("m".into()),
            ..change("2027-03-24")
        };
        assert_eq!(
            save_category_version(&mut connection, &input).unwrap_err(),
            "Changes at a meeting need a reason."
        );
    }

    #[test]
    fn checks_goal_settings_and_each_check_in_against_them() {
        let mut connection = fresh();
        let health = category(&mut connection, "Health");
        let bad = NewGoalVersion {
            goal_id: None,
            category_id: health.id.clone(),
            name: "Work out".into(),
            priority: "High".into(),
            elevated: false,
            style: "frequency".into(),
            config: json!({"style": "frequency", "per": "fortnight", "times": 2}),
            change: change("2027-01-01"),
        };
        assert!(save_goal_version(&mut connection, &bad).is_err());
        let workouts = goal(
            &mut connection,
            &health.id,
            json!({"style": "frequency", "per": "week", "times": 4}),
        );

        assert!(log_check_in(
            &connection,
            &workouts.id,
            "2026-12-31",
            &json!({"count": 1})
        )
        .is_err());
        assert!(log_check_in(
            &connection,
            &workouts.id,
            "2027-01-04",
            &json!({"rating": 4})
        )
        .is_err());
        log_check_in(
            &connection,
            &workouts.id,
            "2027-01-04",
            &json!({"count": 0}),
        )
        .unwrap();
        // A correction, and a backfill of an earlier day.
        log_check_in(
            &connection,
            &workouts.id,
            "2027-01-04",
            &json!({"count": 1}),
        )
        .unwrap();
        log_check_in(
            &connection,
            &workouts.id,
            "2027-01-02",
            &json!({"count": 1}),
        )
        .unwrap();
        let logged = check_ins(&connection, "2027-01-01", "2027-01-07").unwrap();
        assert_eq!(
            logged
                .iter()
                .map(|c| (c.day.as_str(), c.value["count"].as_i64()))
                .collect::<Vec<_>>(),
            [("2027-01-02", Some(1)), ("2027-01-04", Some(1))]
        );
        let rows: i64 = connection
            .query_row("SELECT count(*) FROM check_ins", [], |r| r.get(0))
            .unwrap();
        assert_eq!(rows, 3);
    }

    #[test]
    fn rates_signals_and_clears_a_day() {
        let mut connection = fresh();
        let energy = save_signal_version(
            &mut connection,
            &NewSignalVersion {
                signal_id: None,
                name: "Energy".into(),
                change: change("2027-01-01"),
            },
        )
        .unwrap();
        assert!(rate_signal(&connection, &energy.id, "2027-01-04", Some(11)).is_err());
        rate_signal(&connection, &energy.id, "2027-01-04", Some(6)).unwrap();
        rate_signal(&connection, &energy.id, "2027-01-04", None).unwrap();
        let ratings = signal_ratings(&connection, "2027-01-04", "2027-01-04").unwrap();
        assert_eq!(ratings.len(), 1);
        assert_eq!(ratings[0].rating, None);
    }

    #[test]
    fn retires_a_signal_with_no_reason_but_not_at_a_meeting() {
        let mut connection = fresh();
        let mut input = NewSignalVersion {
            signal_id: None,
            name: "Energy".into(),
            change: change("2027-01-01"),
        };
        let energy = save_signal_version(&mut connection, &input).unwrap();
        input.signal_id = Some(energy.id.clone());
        input.change.retired = true;
        let retired = save_signal_version(&mut connection, &input).unwrap();
        assert!(retired.versions[1].stamp.retired);
        assert_eq!(retired.versions[1].stamp.reason, None);

        input.change.meeting_id = Some("m".into());
        assert_eq!(
            save_signal_version(&mut connection, &input).unwrap_err(),
            "Changes at a meeting need a reason."
        );
    }

    #[test]
    fn keeps_one_vision_and_many_stepping_stones() {
        let mut connection = fresh();
        let vision = |text: &str| NewTrajectoryVersion {
            item_id: None,
            kind: "vision".into(),
            category_id: None,
            stage: None,
            text: text.into(),
            position: 0,
            change: change("2026-12-31"),
        };
        let first =
            save_trajectory_version(&mut connection, &vision("A quiet house by the sea")).unwrap();
        let second =
            save_trajectory_version(&mut connection, &vision("A quiet house by a lake")).unwrap();
        assert_eq!(first.id, second.id);
        assert_eq!(second.versions.len(), 2);
        for (i, text) in ["Learn to sail", "Save a deposit"].iter().enumerate() {
            save_trajectory_version(
                &mut connection,
                &NewTrajectoryVersion {
                    kind: "stepping-stone".into(),
                    stage: Some("near".into()),
                    position: i as i64,
                    ..vision(text)
                },
            )
            .unwrap();
        }
        let items = trajectory(&connection).unwrap();
        assert_eq!(
            items.iter().filter(|i| i.kind == "stepping-stone").count(),
            2
        );
    }

    #[test]
    fn adds_tasks_and_records_them_done() {
        let mut connection = fresh();
        let money = category(&mut connection, "Money");
        let mut input = NewTaskVersion {
            task_id: None,
            added_on: Some("2027-01-05".into()),
            planned_at: None,
            title: "File the taxes".into(),
            category_id: money.id.clone(),
            priority: "High".into(),
            quarter: "2027-Q1".into(),
            due_on: None,
            status: "open".into(),
            done_on: None,
            reason: None,
            meeting_id: None,
        };
        let task = save_task_version(&mut connection, &input).unwrap();
        input.task_id = Some(task.id.clone());
        input.status = "done".into();
        input.done_on = Some("2027-02-01".into());
        let done = save_task_version(&mut connection, &input).unwrap();
        assert_eq!(done.versions.len(), 2);
        input.status = "dropped".into();
        input.done_on = None;
        assert!(save_task_version(&mut connection, &input).is_err());
    }

    #[test]
    fn keeps_drafts_and_the_newest_focus() {
        let mut connection = fresh();
        save_draft(&connection, "vision", Some("A quiet")).unwrap();
        save_draft(&connection, "vision", Some("A quiet house")).unwrap();
        assert_eq!(
            draft(&connection, "vision").unwrap().as_deref(),
            Some("A quiet house")
        );
        save_draft(&connection, "vision", None).unwrap();
        assert_eq!(draft(&connection, "vision").unwrap(), None);

        let health = category(&mut connection, "Health");
        choose_focus(&connection, "2027-Q1", Some(&health.id), &None, None).unwrap();
        let cleared = choose_focus(
            &connection,
            "2027-Q1",
            None,
            &Some("Too much at once".into()),
            None,
        )
        .unwrap();
        assert_eq!(cleared.category_id, None);
        assert_eq!(
            focus(&connection, "2027-Q1")
                .unwrap()
                .unwrap()
                .reason
                .as_deref(),
            Some("Too much at once")
        );
    }

    #[test]
    fn opens_one_meeting_per_period_and_one_at_a_time() {
        let connection = fresh();
        let onboarding = begin_onboarding(&connection, "2026-01-01", "2026-12-31")
            .unwrap()
            .meeting
            .unwrap();
        assert!(begin_meeting(&connection, "quarterly", "2026-12-28", "2027-04-04").is_err());
        finish_meeting(&connection, &onboarding.id).unwrap();
        // The onboarding was 2026's yearly meeting.
        assert!(begin_meeting(&connection, "yearly", "2026-01-01", "2026-12-31").is_err());
        let first = begin_meeting(&connection, "quarterly", "2026-12-28", "2027-04-04").unwrap();
        let again = begin_meeting(&connection, "quarterly", "2026-12-28", "2027-04-04").unwrap();
        assert_eq!(first.meeting.id, again.meeting.id);
        assert!(begin_meeting(&connection, "weekly", "2027-04-05", "2027-07-04").is_err());
        reach_step(&connection, &first.meeting.id, "opening").unwrap();
        assert_eq!(
            meeting(&connection, &first.meeting.id).unwrap().steps.len(),
            1
        );
        assert_eq!(meetings(&connection).unwrap().len(), 2);
    }

    #[test]
    fn saves_a_draw_once_and_lists_draws_by_kind() {
        let mut connection = fresh();
        let onboarding = begin_onboarding(&connection, "2026-01-01", "2026-12-31")
            .unwrap()
            .meeting
            .unwrap();
        finish_meeting(&connection, &onboarding.id).unwrap();
        let q = begin_meeting(&connection, "quarterly", "2026-12-28", "2027-04-04")
            .unwrap()
            .meeting;
        let ask = |p: &str| DrawnQuestion {
            bucket: "b".into(),
            prompt: p.into(),
        };
        let saved =
            save_question_draw(&mut connection, &q.id, &[ask("One?"), ask("Two?")]).unwrap();
        assert_eq!(saved.iter().map(|d| d.position).collect::<Vec<_>>(), [0, 1]);
        let kept = save_question_draw(&mut connection, &q.id, &[ask("Three?")]).unwrap();
        assert_eq!(
            kept.iter().map(|d| d.prompt.as_str()).collect::<Vec<_>>(),
            ["One?", "Two?"]
        );
        assert_eq!(question_draws(&connection, "quarterly").unwrap().len(), 2);
        assert!(question_draws(&connection, "yearly").unwrap().is_empty());
        assert!(connection
            .execute("DELETE FROM question_draws", [])
            .is_err());
    }

    #[test]
    fn keeps_a_report_once_for_a_finished_meeting() {
        let connection = fresh();
        let m = begin_onboarding(&connection, "2026-01-01", "2026-12-31")
            .unwrap()
            .meeting
            .unwrap();
        assert!(keep_report(&connection, &m.id, "stone.md", "# One").is_err());
        finish_meeting(&connection, &m.id).unwrap();
        assert!(keep_report(&connection, &m.id, "../stone.md", "# One").is_err());
        keep_report(&connection, &m.id, "stone.md", "# One").unwrap();
        let again = keep_report(&connection, &m.id, "other.md", "# Two").unwrap();
        assert_eq!(
            (again.file_name.as_str(), again.markdown.as_str()),
            ("stone.md", "# One")
        );
        assert_eq!(report_copies(&connection).unwrap().len(), 1);
    }

    #[test]
    fn keeps_local_settings() {
        let connection = fresh();
        assert_eq!(settings(&connection).unwrap(), Settings::default());
        assert!(set_report_folder(&connection, Some("relative/folder")).is_err());
        let folder = std::env::temp_dir();
        let set = set_report_folder(&connection, Some(&folder.to_string_lossy())).unwrap();
        assert_eq!(
            set.report_folder.as_deref(),
            Some(&*folder.to_string_lossy())
        );
        assert!(
            set_early_meetings(&connection, true)
                .unwrap()
                .early_meetings
        );
        assert!(
            !set_early_meetings(&connection, false)
                .unwrap()
                .early_meetings
        );
        assert_eq!(
            set_report_folder(&connection, None).unwrap().report_folder,
            None
        );
    }

    #[test]
    fn keeps_light_or_dark_and_follows_the_system_by_default() {
        let connection = fresh();
        assert_eq!(settings(&connection).unwrap().appearance, "system");
        assert_eq!(set_appearance(&connection, "dark").unwrap().appearance, "dark");
        assert_eq!(settings(&connection).unwrap().appearance, "dark");
        assert_eq!(set_appearance(&connection, "light").unwrap().appearance, "light");
        assert!(set_appearance(&connection, "sepia").is_err());
        assert_eq!(settings(&connection).unwrap().appearance, "light");
        assert_eq!(set_appearance(&connection, "system").unwrap().appearance, "system");
        assert_eq!(setting(&connection, APPEARANCE).unwrap(), None);
    }

    #[test]
    fn finishes_a_meeting_and_keeps_its_report_together_or_not_at_all() {
        let mut connection = fresh();
        let m = begin_onboarding(&connection, "2026-01-01", "2026-12-31")
            .unwrap()
            .meeting
            .unwrap();
        // A report that can't be kept leaves the meeting open, so it can be tried again.
        assert!(finish_with_report(&mut connection, &m.id, "../stone.md", "# One").is_err());
        assert!(finish_with_report(&mut connection, &m.id, "stone.md", "  ").is_err());
        assert!(meeting(&connection, &m.id)
            .unwrap()
            .meeting
            .finished_at
            .is_none());
        assert!(report_copy(&connection, &m.id).unwrap().is_none());
        let (finished, kept) =
            finish_with_report(&mut connection, &m.id, "stone.md", "# One").unwrap();
        assert!(finished.finished_at.is_some());
        assert_eq!(kept.markdown, "# One");
        // Writing to a folder that can't take it still leaves Waystone's copy.
        let blocked = std::env::temp_dir().join(format!("waystone-blocked-{}", std::process::id()));
        std::fs::write(&blocked, "a file, not a folder").unwrap();
        let write = crate::reports::write_out(
            Some(&blocked.to_string_lossy()),
            &kept.file_name,
            &kept.markdown,
        );
        assert!(write.path.is_none() && write.problem.is_some());
        assert!(report_copy(&connection, &m.id).unwrap().is_some());
        std::fs::remove_file(blocked).unwrap();
        // Once over, it stays over.
        assert!(finish_with_report(&mut connection, &m.id, "stone.md", "# Two").is_err());
    }

    #[test]
    fn skips_a_meeting_once_with_a_reason() {
        let connection = fresh();
        assert!(skip_meeting(&connection, "quarterly", "2026-09-28", "2027-01-03", " ").is_err());
        let skipped = skip_meeting(
            &connection,
            "quarterly",
            "2026-09-28",
            "2027-01-03",
            "Away all winter",
        )
        .unwrap();
        assert_eq!(skipped.reason, "Away all winter");
        let again = skip_meeting(
            &connection,
            "quarterly",
            "2026-09-28",
            "2027-01-03",
            "Other",
        )
        .unwrap();
        assert_eq!(again.reason, "Away all winter");
        assert_eq!(meeting_skips(&connection).unwrap().len(), 1);
        assert!(begin_meeting(&connection, "quarterly", "2026-09-28", "2027-01-03").is_err());
        assert!(connection.execute("DELETE FROM meeting_skips", []).is_err());
        // A meeting already started is finished, not skipped.
        begin_meeting(&connection, "quarterly", "2027-01-04", "2027-04-04").unwrap();
        assert!(skip_meeting(&connection, "quarterly", "2027-01-04", "2027-04-04", "No").is_err());
    }

    fn onboarding_meeting(connection: &Connection) -> Meeting {
        begin_onboarding(connection, "2026-01-01", "2026-12-31")
            .unwrap()
            .meeting
            .unwrap()
    }

    #[test]
    fn keeps_memories_with_a_year_from_a_meeting_or_the_dashboard() {
        let connection = fresh();
        let meeting = onboarding_meeting(&connection);
        let at_meeting =
            add_memory(&connection, &NewMemory::at(&meeting.id, "Rain on the tent")).unwrap();
        assert_eq!(at_meeting.year, 2026);
        assert!(at_meeting.on_dashboard);
        assert_eq!(at_meeting.meeting_id.as_deref(), Some(meeting.id.as_str()));

        let loose = NewMemory {
            text: "A long lunch with Ada".into(),
            ..Default::default()
        };
        assert_eq!(
            add_memory(&connection, &loose).unwrap_err(),
            "Which year does it belong to?"
        );
        let dashboard = add_memory(
            &connection,
            &NewMemory {
                year: Some(2027),
                ..loose
            },
        )
        .unwrap();
        assert_eq!(dashboard.meeting_id, None);
        assert_eq!(dashboard.year, 2027);

        let long = "a".repeat(MEMORY_LENGTH + 1);
        assert!(add_memory(&connection, &NewMemory::at(&meeting.id, &long)).is_err());
        assert!(add_memory(
            &connection,
            &NewMemory::at(&meeting.id, &"a".repeat(MEMORY_LENGTH))
        )
        .is_ok());

        // Newest first, across meetings and the dashboard.
        let all = all_memories(&connection).unwrap();
        assert_eq!(all.len(), 3);
        assert_eq!(all[1].id, dashboard.id);

        finish_meeting(&connection, &meeting.id).unwrap();
        // Never deleted once the meeting is over, but changed from Settings (ADR-0038).
        assert!(remove_memory(&connection, &at_meeting.id).is_err());
        edit_memory(&connection, &at_meeting.id, "Rain on the roof", None).unwrap();
        assert_eq!(memories(&connection, &meeting.id).unwrap()[0].text, "Rain on the roof");
        set_memory_on_dashboard(&connection, &at_meeting.id, false).unwrap();
        assert!(!memories(&connection, &meeting.id).unwrap()[0].on_dashboard);
        // A dashboard memory stays editable, year and all.
        edit_memory(
            &connection,
            &dashboard.id,
            "A long lunch with Ada and Lin",
            Some(2026),
        )
        .unwrap();
        let edited = all_memories(&connection)
            .unwrap()
            .into_iter()
            .find(|m| m.id == dashboard.id)
            .unwrap();
        assert_eq!(
            (edited.text.as_str(), edited.year),
            ("A long lunch with Ada and Lin", 2026)
        );
        remove_memory(&connection, &dashboard.id).unwrap();
        assert!(set_memory_on_dashboard(&connection, &dashboard.id, true).is_err());
    }

    #[test]
    fn retires_a_memory_with_or_without_why_and_keeps_it() {
        let connection = fresh();
        let meeting = onboarding_meeting(&connection);
        let kept = add_memory(&connection, &NewMemory::at(&meeting.id, "Rain on the tent")).unwrap();
        assert!(!kept.retired);
        finish_meeting(&connection, &meeting.id).unwrap();
        retire_memory(&connection, &kept.id, Some("  ")).unwrap();
        let after = &all_memories(&connection).unwrap()[0];
        assert!(after.retired);
        assert_eq!(after.text, "Rain on the tent");
        let reason: Option<String> = connection
            .query_row("SELECT retire_reason FROM memories WHERE id = ?1", [&kept.id], |r| r.get(0))
            .unwrap();
        assert_eq!(reason, None);
        // Once is enough; and a memory that isn't there says so.
        assert!(retire_memory(&connection, &kept.id, Some("Twice")).is_err());
        assert!(retire_memory(&connection, "nowhere", None).is_err());
    }

    #[test]
    fn keeps_the_tasks_area_fixed_light_last_and_goal_free() {
        let mut connection = fresh();
        let fitness = category(&mut connection, "Fitness");
        let all = categories(&connection).unwrap();
        assert_eq!(all.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), [fitness.id.as_str(), TASKS_AREA]);
        let tasks = all.last().unwrap();
        assert_eq!((tasks.versions.len(), tasks.versions[0].level.as_str(), tasks.versions[0].stamp.retired), (1, "Light", false));
        // Never renamed, re-levelled or retired.
        for (level, retired) in [("Core", false), ("Light", true)] {
            assert!(save_category_version(
                &mut connection,
                &NewCategoryVersion {
                    category_id: Some(TASKS_AREA.into()),
                    name: "Tasks".into(),
                    level: level.into(),
                    tasks_priority: None,
                    change: Change { reason: Some("Because".into()), retired, ..change("2027-01-01") },
                },
            )
            .is_err());
        }
        // It holds tasks, never goals.
        assert!(save_goal_version(
            &mut connection,
            &NewGoalVersion {
                goal_id: None,
                category_id: TASKS_AREA.into(),
                name: "Read".into(),
                priority: "Low".into(),
                elevated: false,
                style: "frequency".into(),
                config: serde_json::json!({ "style": "frequency", "per": "week", "times": 2 }),
                change: change("2027-01-01"),
            },
        )
        .is_err());
        let task = save_task_version(
            &mut connection,
            &NewTaskVersion {
                task_id: None,
                added_on: Some("2027-01-04".into()),
                planned_at: None,
                title: "Post the letter".into(),
                category_id: TASKS_AREA.into(),
                priority: "Low".into(),
                quarter: "2027-Q1".into(),
                due_on: None,
                status: "open".into(),
                done_on: None,
                reason: None,
                meeting_id: None,
            },
        )
        .unwrap();
        assert_eq!(task.versions[0].category_id, TASKS_AREA);
        // Putting it back when it is there changes nothing.
        ensure_tasks_area(&connection).unwrap();
        assert_eq!(categories(&connection).unwrap().last().unwrap(), tasks);
    }

    #[test]
    fn saves_memory_prompts_once_and_one_memory_each() {
        let mut connection = fresh();
        let meeting = onboarding_meeting(&connection);
        let spots = |list: &[(i64, &str)]| {
            list.iter()
                .map(|(position, nudge)| NewMemorySpot {
                    position: *position,
                    nudge: (*nudge).into(),
                })
                .collect::<Vec<_>>()
        };
        let first = save_memory_spots(
            &mut connection,
            &meeting.id,
            &spots(&[(4, "a small one"), (1, "a hard one")]),
        )
        .unwrap();
        assert_eq!(first.iter().map(|s| s.position).collect::<Vec<_>>(), [1, 4]);
        let again =
            save_memory_spots(&mut connection, &meeting.id, &spots(&[(2, "a funny one")])).unwrap();
        assert_eq!(again, first);

        let at_spot = |text: &str| NewMemory {
            spot_id: Some(first[0].id.clone()),
            ..NewMemory::at(&meeting.id, text)
        };
        let one = add_memory(&connection, &at_spot("The ferry in fog")).unwrap();
        let two = add_memory(&connection, &at_spot("The ferry in thick fog")).unwrap();
        assert_eq!(one.id, two.id);
        assert_eq!(memories(&connection, &meeting.id).unwrap().len(), 1);
        assert_eq!(two.text, "The ferry in thick fog");
        // A prompt belongs to a meeting.
        assert!(add_memory(
            &connection,
            &NewMemory {
                spot_id: Some(first[1].id.clone()),
                year: Some(2026),
                text: "x".into(),
                ..Default::default()
            }
        )
        .is_err());
    }

    #[test]
    fn lists_drafts_by_prefix() {
        let connection = fresh();
        save_draft(&connection, "felt:m1:overall", Some("{\"score\":60}")).unwrap();
        save_draft(&connection, "felt:m10:overall", Some("{\"score\":20}")).unwrap();
        save_draft(&connection, "felt_%:x", Some("odd")).unwrap();
        let found = drafts(&connection, "felt:m1:").unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].key, "felt:m1:overall");
        // No wildcards: an underscore or percent is just itself.
        assert_eq!(drafts(&connection, "felt_%").unwrap().len(), 1);
    }

    #[test]
    fn commits_felt_scores_together_and_clears_their_drafts() {
        let mut connection = fresh();
        let meeting = onboarding_meeting(&connection);
        let health = category(&mut connection, "Health");
        let felt = |scope: &str, category: Option<String>, score: f64| FeltToCommit {
            scope: scope.into(),
            category_id: category,
            goal_id: None,
            score,
            note: None,
        };
        save_draft(
            &connection,
            &format!("felt:{}:overall", meeting.id),
            Some("70"),
        )
        .unwrap();
        save_draft(&connection, "felt:another:overall", Some("40")).unwrap();

        // A bad score commits nothing and keeps the drafts.
        assert!(commit_felt_scores(
            &mut connection,
            &meeting.id,
            &[
                felt("overall", None, 70.0),
                felt("category", Some(health.id.clone()), 140.0)
            ]
        )
        .is_err());
        assert!(felt_scores(&connection, &meeting.id).unwrap().is_empty());
        assert_eq!(drafts(&connection, "felt:").unwrap().len(), 2);

        enter_felt_score(
            &connection,
            &NewFeltScore {
                meeting_id: meeting.id.clone(),
                scope: "overall".into(),
                category_id: None,
                goal_id: None,
                score: 55.0,
                note: None,
            },
        )
        .unwrap();
        let all = commit_felt_scores(
            &mut connection,
            &meeting.id,
            &[
                felt("overall", None, 70.0),
                felt("category", Some(health.id.clone()), 62.0),
            ],
        )
        .unwrap();
        assert_eq!(all.len(), 2);
        // The one already set stays as it was.
        assert_eq!(
            all.iter().find(|f| f.scope == "overall").unwrap().score,
            55.0
        );
        // Only this meeting's felt drafts are cleared.
        let left = drafts(&connection, "felt:").unwrap();
        assert_eq!(
            left.iter().map(|d| d.key.as_str()).collect::<Vec<_>>(),
            ["felt:another:overall"]
        );
        finish_meeting(&connection, &meeting.id).unwrap();
        assert!(commit_felt_scores(&mut connection, &meeting.id, &[]).is_err());
    }

    fn line(
        kind: &str,
        category_id: Option<&str>,
        stage: Option<&str>,
        text: &str,
    ) -> NewTrajectoryVersion {
        NewTrajectoryVersion {
            item_id: None,
            kind: kind.into(),
            category_id: category_id.map(String::from),
            stage: stage.map(String::from),
            text: text.into(),
            position: 0,
            change: change("2026-12-31"),
        }
    }

    #[test]
    fn keeps_a_whole_life_line_and_one_line_per_area_for_each_mark() {
        let mut connection = fresh();
        let health = category(&mut connection, "Health");
        let whole = save_trajectory_version(
            &mut connection,
            &line("five-year", None, None, "Settled and well"),
        )
        .unwrap();
        let area = save_trajectory_version(
            &mut connection,
            &line("five-year", Some(&health.id), None, "Running weekly"),
        )
        .unwrap();
        let area_again = save_trajectory_version(
            &mut connection,
            &line("five-year", Some(&health.id), None, "Running twice a week"),
        )
        .unwrap();
        let whole_again = save_trajectory_version(
            &mut connection,
            &line("five-year", None, None, "Settled, well, near the sea"),
        )
        .unwrap();
        assert_ne!(whole.id, area.id);
        assert_eq!(area.id, area_again.id);
        assert_eq!(whole.id, whole_again.id);
        assert_eq!(area_again.category_id.as_deref(), Some(health.id.as_str()));
        assert_eq!(area_again.versions.len(), 2);
        assert_eq!(whole.category_id, None);
        assert_eq!(whole.stage, None);
    }

    #[test]
    fn keeps_stepping_stones_in_two_stages_three_live_at_most() {
        let mut connection = fresh();
        assert_eq!(
            save_trajectory_version(
                &mut connection,
                &line("stepping-stone", None, None, "Learn to sail")
            )
            .unwrap_err(),
            "Say which stretch the stepping stone is for."
        );
        let near: Vec<TrajectoryItem> = ["Learn to sail", "Save a deposit", "Finish the course"]
            .iter()
            .map(|t| {
                save_trajectory_version(
                    &mut connection,
                    &line("stepping-stone", None, Some("near"), t),
                )
                .unwrap()
            })
            .collect();
        assert_eq!(near[0].stage.as_deref(), Some("near"));
        assert_eq!(
            save_trajectory_version(
                &mut connection,
                &line("stepping-stone", None, Some("near"), "A fourth")
            )
            .unwrap_err(),
            "A stage holds three stepping stones at most."
        );
        // The far stage has its own three.
        save_trajectory_version(
            &mut connection,
            &line("stepping-stone", None, Some("far"), "Buy a boat"),
        )
        .unwrap();
        // A live stone can always be edited.
        save_trajectory_version(
            &mut connection,
            &NewTrajectoryVersion {
                item_id: Some(near[0].id.clone()),
                ..line("stepping-stone", None, None, "Learn to sail well")
            },
        )
        .unwrap();
        // Retiring one frees its place.
        save_trajectory_version(
            &mut connection,
            &NewTrajectoryVersion {
                item_id: Some(near[1].id.clone()),
                change: Change {
                    retired: true,
                    reason: Some("Changed plans".into()),
                    ..change("2026-12-31")
                },
                ..line("stepping-stone", None, None, "Save a deposit")
            },
        )
        .unwrap();
        save_trajectory_version(
            &mut connection,
            &line("stepping-stone", None, Some("near"), "Move house"),
        )
        .unwrap();
    }

    #[test]
    fn remembers_whether_signals_were_offered() {
        let connection = fresh();
        assert!(!settings(&connection).unwrap().signals_offered);
        assert!(
            set_signals_offered(&connection, true)
                .unwrap()
                .signals_offered
        );
        assert!(
            !set_signals_offered(&connection, false)
                .unwrap()
                .signals_offered
        );
    }
}
