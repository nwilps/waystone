//! The tracking styles' settings and daily values, checked before they are
//! stored (ADR-0005: "the app checks the style name and its JSON settings").
//!
//! These mirror `StyleConfig` and `CheckInValue` in `src/scoring/types.ts`.
//! Tasks (ADR-0011) are their own tables, not a goal style, so they are not here.

use serde_json::Value;

const FREQUENCY_PERIODS: &[&str] = &["day", "week", "month", "quarter"];
const LIMIT_PERIODS: &[&str] = &["day", "week", "month", "quarter"];
/// A concrete goal set as sessions a week (every goal before ADR-0028's note of 2026-12-14).
const TARGET_PERIODS: &[&str] = &["session", "week", "month", "year"];
/// A concrete goal's sessions, or its total, from 2026-12-14 (ADR-0028).
const CONCRETE_PERIODS: &[&str] = &["day", "week", "month", "quarter"];
const CADENCES: &[&str] = &["daily", "weekly", "monthly"];

fn number(value: &Value, key: &str) -> Option<f64> {
    value.get(key)?.as_f64().filter(|n| n.is_finite())
}

fn one_of(value: &Value, key: &str, allowed: &[&str]) -> bool {
    value
        .get(key)
        .and_then(Value::as_str)
        .is_some_and(|s| allowed.contains(&s))
}

fn is_rating(n: f64) -> bool {
    (1.0..=10.0).contains(&n) && n.fract() == 0.0
}

/// Checks a goal's style and settings. The settings carry the style's name too,
/// as the scoring engine reads them.
pub fn check_config(style: &str, config: &Value) -> Result<(), String> {
    if config.get("style").and_then(Value::as_str) != Some(style) {
        return Err("The goal's settings don't match its tracking style.".into());
    }
    let positive = |key: &str| number(config, key).is_some_and(|n| n > 0.0);
    let ok = match style {
        "frequency" => one_of(config, "per", FREQUENCY_PERIODS) && positive("times"),
        "negative-frequency" => {
            one_of(config, "per", LIMIT_PERIODS)
                && number(config, "limit").is_some_and(|n| n >= 0.0)
        }
        "qualitative" => {
            let sessions = number(config, "sessionsPerWeek").is_some_and(|n| n > 0.0 && n <= 7.0);
            match config.get("kind").and_then(Value::as_str) {
                Some("vague") => sessions,
                Some("concrete") => {
                    let target = config.get("target").unwrap_or(&Value::Null);
                    let amount = number(target, "amount").is_some_and(|n| n > 0.0);
                    // Three shapes (ADR-0028): sessions a week, as before; an amount
                    // per session with sessions per period; or a total for a period.
                    match (config.get("sessionsPerWeek"), config.get("sessions")) {
                        (Some(_), None) => {
                            sessions && amount && one_of(target, "per", TARGET_PERIODS)
                        }
                        (None, Some(per)) => {
                            amount
                                && one_of(target, "per", &["session"])
                                && number(per, "count").is_some_and(|n| n > 0.0)
                                && one_of(per, "per", CONCRETE_PERIODS)
                                && per.get("label").map_or(true, Value::is_string)
                        }
                        (None, None) => amount && one_of(target, "per", CONCRETE_PERIODS),
                        (Some(_), Some(_)) => false,
                    }
                }
                _ => false,
            }
        }
        // The starting rating (ADR-0028) is optional: goals set before it have none.
        "rating" => {
            one_of(config, "cadence", CADENCES)
                && number(config, "target").is_some_and(is_rating)
                && config
                    .get("start")
                    .map_or(true, |s| s.as_f64().is_some_and(is_rating))
        }
        _ => {
            return Err(format!(
                "Waystone has no tracking style called \"{style}\"."
            ))
        }
    };
    if ok {
        Ok(())
    } else {
        Err("Those settings don't fit the tracking style.".into())
    }
}

/// Checks a day's check-in against the goal's settings on that day. `null`
/// clears the day back to unknown and always fits.
pub fn check_value(config: &Value, value: &Value) -> Result<(), String> {
    if value.is_null() {
        return Ok(());
    }
    let whole = |key: &str| number(value, key).is_some_and(|n| n >= 0.0 && n.fract() == 0.0);
    let ok = match config.get("style").and_then(Value::as_str) {
        Some("frequency") | Some("negative-frequency") => whole("count"),
        Some("qualitative") => match config.get("kind").and_then(Value::as_str) {
            Some("concrete") => number(value, "amount").is_some_and(|n| n >= 0.0),
            _ => {
                value.get("done").is_some_and(Value::is_boolean)
                    && value
                        .get("rating")
                        .map_or(true, |r| r.as_f64().is_some_and(is_rating))
            }
        },
        Some("rating") => number(value, "rating").is_some_and(is_rating),
        _ => false,
    };
    if ok {
        Ok(())
    } else {
        Err("That entry doesn't fit how this goal is tracked.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn accepts_each_style_with_its_settings() {
        let good = [
            (
                "frequency",
                json!({"style": "frequency", "per": "week", "times": 4}),
            ),
            (
                "negative-frequency",
                json!({"style": "negative-frequency", "per": "quarter", "limit": 0}),
            ),
            (
                "qualitative",
                json!({"style": "qualitative", "kind": "concrete", "target": {"amount": 500, "per": "session"}, "sessionsPerWeek": 4, "unit": "words"}),
            ),
            (
                "qualitative",
                json!({"style": "qualitative", "kind": "vague", "sessionsPerWeek": 3}),
            ),
            (
                "rating",
                json!({"style": "rating", "cadence": "weekly", "target": 7}),
            ),
        ];
        for (style, config) in good {
            assert_eq!(check_config(style, &config), Ok(()), "{config}");
        }
    }

    #[test]
    fn accepts_the_onboarding_shapes_of_2026_12_14() {
        let good = [
            json!({"style": "frequency", "per": "quarter", "times": 10}),
            json!({"style": "rating", "cadence": "monthly", "target": 8, "start": 6}),
        ];
        for config in good {
            let style = config["style"].as_str().unwrap().to_string();
            assert_eq!(check_config(&style, &config), Ok(()), "{config}");
        }
        let concrete = [
            json!({"style": "qualitative", "kind": "concrete", "target": {"amount": 5, "per": "session"}, "sessions": {"count": 6, "per": "month", "label": "runs"}, "unit": "miles"}),
            json!({"style": "qualitative", "kind": "concrete", "target": {"amount": 500, "per": "session"}, "sessions": {"count": 4, "per": "week"}}),
            json!({"style": "qualitative", "kind": "concrete", "target": {"amount": 100, "per": "day"}, "unit": "pushups"}),
            json!({"style": "qualitative", "kind": "concrete", "target": {"amount": 500, "per": "quarter"}}),
        ];
        for config in concrete {
            assert_eq!(check_config("qualitative", &config), Ok(()), "{config}");
        }
        let bad = [
            // Sessions per period need a target per session, and a total needs a period.
            json!({"style": "qualitative", "kind": "concrete", "target": {"amount": 5, "per": "month"}, "sessions": {"count": 6, "per": "month"}}),
            json!({"style": "qualitative", "kind": "concrete", "target": {"amount": 5, "per": "session"}}),
            json!({"style": "qualitative", "kind": "concrete", "target": {"amount": 5, "per": "year"}}),
            json!({"style": "qualitative", "kind": "concrete", "target": {"amount": 5, "per": "session"}, "sessions": {"count": 0, "per": "week"}}),
            json!({"style": "qualitative", "kind": "concrete", "target": {"amount": 5, "per": "session"}, "sessions": {"count": 2, "per": "fortnight"}}),
            // Not both ways at once.
            json!({"style": "qualitative", "kind": "concrete", "target": {"amount": 5, "per": "session"}, "sessionsPerWeek": 3, "sessions": {"count": 2, "per": "week"}}),
        ];
        for config in bad {
            assert!(check_config("qualitative", &config).is_err(), "{config}");
        }
        assert!(check_config("rating", &json!({"style": "rating", "cadence": "yearly", "target": 8})).is_err());
    }

    #[test]
    fn keeps_a_rating_goals_starting_rating_and_needs_none() {
        let with = json!({"style": "rating", "cadence": "daily", "target": 6, "start": 4});
        assert_eq!(check_config("rating", &with), Ok(()));
        // Goals set before the starting rating (ADR-0028) have none, and stay valid.
        let without = json!({"style": "rating", "cadence": "daily", "target": 8});
        assert_eq!(check_config("rating", &without), Ok(()));
        for bad in [json!(0), json!(11), json!(4.5), json!("four")] {
            let config = json!({"style": "rating", "cadence": "daily", "target": 6, "start": bad});
            assert!(check_config("rating", &config).is_err(), "{config}");
        }
    }

    #[test]
    fn refuses_unknown_styles_and_bad_settings() {
        assert!(check_config("vibes", &json!({"style": "vibes"})).is_err());
        assert!(check_config(
            "rating",
            &json!({"style": "frequency", "per": "week", "times": 4})
        )
        .is_err());
        assert!(check_config(
            "frequency",
            &json!({"style": "frequency", "per": "fortnight", "times": 4})
        )
        .is_err());
        assert!(check_config(
            "frequency",
            &json!({"style": "frequency", "per": "week", "times": 0})
        )
        .is_err());
        assert!(check_config(
            "rating",
            &json!({"style": "rating", "cadence": "daily", "target": 11})
        )
        .is_err());
        assert!(check_config(
            "qualitative",
            &json!({"style": "qualitative", "kind": "vague", "sessionsPerWeek": 8})
        )
        .is_err());
    }

    #[test]
    fn checks_a_day_against_the_goal_settings() {
        let weekly = json!({"style": "frequency", "per": "week", "times": 4});
        assert!(check_value(&weekly, &json!({"count": 1})).is_ok());
        assert!(check_value(&weekly, &json!({"count": 1.5})).is_err());
        assert!(check_value(&weekly, &json!({"rating": 5})).is_err());
        assert!(check_value(&weekly, &Value::Null).is_ok());

        let vague = json!({"style": "qualitative", "kind": "vague", "sessionsPerWeek": 3});
        assert!(check_value(&vague, &json!({"done": true, "rating": 8})).is_ok());
        assert!(check_value(&vague, &json!({"done": false})).is_ok());
        assert!(check_value(&vague, &json!({"done": true, "rating": 0})).is_err());

        let rated = json!({"style": "rating", "cadence": "daily", "target": 7});
        assert!(check_value(&rated, &json!({"rating": 7})).is_ok());
        assert!(check_value(&rated, &json!({"rating": 12})).is_err());
    }
}
