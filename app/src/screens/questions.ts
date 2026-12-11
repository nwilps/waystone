/**
 * Every question that ships with the app (ADR-0004), read once: the
 * onboarding's day-one prompts and each meeting's questionnaire and pool.
 * Who is asked what is decided by the faith preference (ADR-0021), and the
 * traditions offered are the ones these files hold questions for.
 */
import promptsText from "../../../content/onboarding/day-one-prompts.txt?raw";
import quarterlyPool from "../../../content/meetings/quarterly-pool.txt?raw";
import quarterlyQuestionnaire from "../../../content/meetings/quarterly-questionnaire.txt?raw";
import yearlyPool from "../../../content/meetings/yearly-pool.txt?raw";
import yearlyQuestionnaire from "../../../content/meetings/yearly-questionnaire.txt?raw";
import type { Meeting, Profile } from "../data/types.ts";
import nudgesText from "../../../content/memory-nudges.txt?raw";
import { fieldsOf, parsePrompts, parseSections, type Prompt } from "../logic/content.ts";
import { forPreference, preferenceOf, traditionsIn, type FaithPreference } from "../logic/faith.ts";

const ONBOARDING = parsePrompts(promptsText);
const MEETINGS: Readonly<Record<Meeting["kind"], { questionnaire: Prompt[]; pool: Prompt[] }>> = {
  quarterly: { questionnaire: parsePrompts(quarterlyQuestionnaire), pool: parsePrompts(quarterlyPool) },
  yearly: { questionnaire: parsePrompts(yearlyQuestionnaire), pool: parsePrompts(yearlyPool) },
};

/** The traditions with questions somewhere in the content; only these are offered. */
export const TRADITIONS = traditionsIn([ONBOARDING, ...Object.values(MEETINGS).flatMap((m) => [m.questionnaire, m.pool])].flat());

/** The preference a profile holds, made whole. */
export const preferenceIn = (profile: Profile): FaithPreference => preferenceOf(profile.faith, profile.tradition, TRADITIONS);

/** Day one's prompts for this person, in order. */
export const onboardingPrompts = (preference: FaithPreference) => forPreference(ONBOARDING, preference);

/** A meeting type's questionnaire and pool for this person. */
export const meetingQuestions = (kind: Meeting["kind"], preference: FaithPreference) => ({
  questionnaire: forPreference(MEETINGS[kind].questionnaire, preference),
  pool: forPreference(MEETINGS[kind].pool, preference),
});

/** The kinds of memory a memory prompt can nudge toward (ADR-0024). */
export const NUDGES: readonly string[] = parseSections(nudgesText).flatMap((s) => s.lines);

/** A drawn question as the content has it now, follow-ups included; as it was saved, if the content lost it. */
export function asInContent(kind: Meeting["kind"], bucket: string, text: string): Prompt {
  const found = [...MEETINGS[kind].pool, ...MEETINGS[kind].questionnaire].find((p) => p.text === text);
  return found ?? { bucket, text, tags: [], followUps: [], draw: null };
}

/**
 * Every field the content asks, in the order the files hold them: the
 * report puts each answer in this order, so a follow-up sits with its
 * question (ADR-0026).
 */
export const FIELD_ORDER: readonly string[] = [ONBOARDING, ...Object.values(MEETINGS).flatMap((m) => [m.questionnaire, m.pool])].flat().flatMap((p) => (p.draw === null ? fieldsOf(p) : [p.text, ...p.followUps.map((f) => f.text)]));
