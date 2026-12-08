export const FIRST_YEAR = 2026;
export const LAST_YEAR = 2100;
const DEFAULT_YEAR = 2050;

export function readFutureYear(search) {
  const value = new URLSearchParams(search).get('year');
  if (!value?.trim()) return DEFAULT_YEAR;
  const year = Number(value);
  return Number.isFinite(year)
    ? Math.min(LAST_YEAR, Math.max(FIRST_YEAR, Math.round(year)))
    : DEFAULT_YEAR;
}

const form = document.querySelector('[data-future-form]');
if (form) {
  const slider = form.elements.year;
  const label = form.querySelector('#future-year-label');
  const distance = form.querySelector('#future-years-ahead');
  slider.value = readFutureYear(window.location.search);

  function render() {
    const year = Number(slider.value);
    const ahead = year - FIRST_YEAR;
    const elapsed = ahead === 0 ? 'Starting year' : `${ahead} ${ahead === 1 ? 'year' : 'years'} from ${FIRST_YEAR}`;
    label.value = year;
    distance.textContent = elapsed;
    slider.setAttribute('aria-valuetext', `${year}, ${elapsed.toLowerCase()}`);
  }

  slider.addEventListener('input', render);
  render();
}
