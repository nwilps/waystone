# A faith and spirituality preference decides the spiritual questions

*Decided 2026-12-09 with Noah. Adds to ADR-0004's content files (quiet tags) and to ADR-0012's
first screen.*

*Changed by ADR-0026: the question has its own screen, after the name and birth date, in new
words.*

**Asked on the first screen, after the name and birthday.** "Some reflections can touch on faith
and spirituality. What would you like?"

- "Leave it out": no spiritual questions.
- "Spiritual, not religious": gratitude, meaning, stillness, meditation.
- "Include faith and God": your relationship with God, prayer, your faith.

Only after "Include faith and God" comes a second question: "Would you like questions from a
particular tradition?", with "Keep it general" and each tradition that has questions. Today that is
"Christian". A tradition is listed only while some question in `content/` carries its tag, so an
empty tradition is never offered. An answer is needed to go on; it can be changed any time in
Settings, and the next questions follow it.

**Gratitude is for everyone.** "Leave it out" removes only the explicitly spiritual and faith
questions. Gratitude questions are never tagged.

**Quiet tags in the content files.** A question can end with `@tag` words, and a `[bucket]` line can
too, tagging every question under it:

```
[stillness] @spiritual
When were you most still this year?

Where did you find meaning this year? @spiritual
```

Untagged means everyone. `@spiritual` goes to "Spiritual, not religious" and "Include faith and
God"; `@faith` to "Include faith and God"; `@faith:christian` (or any `@faith:<tradition>`) to that
tradition, on top of the faith questions. A question with several tags goes to someone only if every
tag allows it, and a tag Waystone doesn't know allows no one. Tags are never shown, and the words a
person reads never hold one. A file with no tags reads exactly as before, so every existing file
keeps working. Each content file's header comment says this.

**Where it applies.** The onboarding's day-one prompts, and each meeting's questionnaire and pool:
the draw picks only from the questions the preference allows, and its avoid-repeats rule works as
before. A draw already saved for a meeting stays as it was.

**Where it is kept.** It is about the user and should travel between devices, so it is kept like the
name and birthday: as entries in `profile_entries` (keys `faith` and `tradition`), newest wins.
Migration 0005 adds triggers that refuse any other value. Until it is answered (an install from
before this question), nothing spiritual is asked.

**The drafts.** A few generic spiritual and faith questions and a small Christian set, all marked
`# DRAFT`, for Noah to rewrite.

## In the code

- `app/src/logic/content.ts`: reads the tags. `app/src/logic/faith.ts`: who gets what
  (`forPreference`), which traditions to offer (`traditionsIn`), the question's words.
- `app/src/screens/questions.ts`: every shipped question, filtered by the preference.
  `app/src/screens/faith-picker.ts`: the question, on the first screen and in Settings.
- `set_faith` in `src-tauri/src/store.rs` and `commands.rs`, `client.setFaith`; `get_profile`
  returns the preference.

## Note, 2026-12-14: the fourth round

The three choices sit side by side in one row; picking "Include faith and God" grows the tradition
question in underneath, smoothly, and another choice folds it away (ADR-0030's fourth-round note).

