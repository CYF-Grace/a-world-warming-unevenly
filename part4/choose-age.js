import { lifetimeYear, readLifetimeYear } from './lifetime-year.js';

const d3 = window.d3;
const birth = d3.select('#birth');
const age = d3.select('#age');

function display(selection) {
  age.attr('min', selection.minAge).attr('max', selection.maxAge).property('value', selection.age);
  age.attr('aria-valuetext', `Age ${selection.age} · ${selection.year}`);
  d3.select('#age-label').text(selection.age);
  d3.select('#year').text(selection.year);
}

const initial = readLifetimeYear(window.location.search);
birth.property('value', initial.birth);
display(initial);

function update() {
  if (birth.node().validity.valid) display(lifetimeYear(birth.property('value'), age.property('value')));
}

birth.on('input', update);
age.on('input', update);
<<<<<<< HEAD
=======

form.on('submit', event => {
  event.preventDefault();
  const from = new URLSearchParams(window.location.search).get('from');
  const destination = new URL(regionalPages.get(from) ?? './index.html', window.location.href);
  const selection = lifetimeYear(birth.property('value'), age.property('value'));
  destination.searchParams.set('birth', selection.birth);
  destination.searchParams.set('age', selection.age);
  destination.hash = 'outlook';
  window.location.assign(destination);
});
>>>>>>> parent of 6cb8f87 (choose_age)
