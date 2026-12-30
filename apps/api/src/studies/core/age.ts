const DAYS_PER_YEAR = 365.25;

const UNITS_PER_YEAR = new Map([
  ["Year", 1],
  ["Month", 12],
  ["Week", DAYS_PER_YEAR / 7],
  ["Day", DAYS_PER_YEAR],
  ["Hour", DAYS_PER_YEAR * 24],
]);

/**
 * Converts an age as ClinicalTrials.gov writes it ("18 Years", "6 Months") to years, not rounded.
 * Null means "the age could not be read", not "there is no limit": a missing limit is an absent
 * field in StudyRecord and never reaches this function. Never treat null as "every age is admitted".
 */
export function ageToYears(text: string): number | null {
  const [, amount, unit = ""] = /^(\d+) (\w+?)s?$/.exec(text.trim()) ?? [];
  const unitsPerYear = UNITS_PER_YEAR.get(unit);
  return unitsPerYear === undefined ? null : Number(amount) / unitsPerYear;
}
