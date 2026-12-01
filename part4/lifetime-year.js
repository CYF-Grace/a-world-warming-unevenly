const FIRST_PROJECTION_YEAR = 2015;
const LAST_PROJECTION_YEAR = 2100;
const DEFAULT_BIRTH = 2004;
const DEFAULT_AGE = 66;

function clampInteger(value, lower, upper, fallback) {
  const number = value == null || value === '' ? NaN : Number(value);
  return Number.isFinite(number) ? Math.max(lower, Math.min(upper, Math.round(number))) : fallback;
}

export function lifetimeYear(birthValue, ageValue) {
  const birth = clampInteger(birthValue, 1920, 2026, DEFAULT_BIRTH);
  const minAge = Math.max(0, FIRST_PROJECTION_YEAR - birth);
  const maxAge = LAST_PROJECTION_YEAR - birth;
  const age = clampInteger(ageValue, minAge, maxAge, Math.max(minAge, DEFAULT_AGE));
  return { birth, age, minAge, maxAge, year: birth + age };
}

export function readLifetimeYear(search) {
  const query = new URLSearchParams(search);
  return lifetimeYear(query.get('birth'), query.get('age'));
}
