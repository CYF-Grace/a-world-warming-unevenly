function searchText(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function setupCitySearch(root, cities, selectCity) {
  const input = root.select('#city-search-input').node();
  const results = root.select('#city-search-results');
  const empty = root.select('#city-search-empty').node();
  const entries = [...cities].sort((a, b) => a.name.localeCompare(b.name))
    .map(city => ({city, searchable: searchText(city.name + ' ' + city.country)}));
  let selected = null;
  let matches = [];
  let activeIndex = -1;

  function highlight() {
    results.selectAll('[role=option]').attr('aria-selected', (_, index) => index === activeIndex);
    if (activeIndex < 0) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    const option = results.node().children[activeIndex];
    input.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({block: 'nearest'});
  }

  function close() {
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    results.property('hidden', true);
    empty.hidden = true;
  }

  function choose(city) {
    input.value = city.name;
    close();
    selectCity(city);
  }

  function show() {
    const tokens = searchText(input.value).split(' ').filter(Boolean);
    matches = entries.filter(entry => tokens.every(token => entry.searchable.includes(token)));
    activeIndex = -1;
    const options = results.selectAll('[role=option]').data(matches, entry => entry.city.id).join(enter => {
      const row = enter.append('li').attr('role', 'option').attr('id', entry => 'city-option-' + entry.city.id);
      row.append('strong');
      row.append('span');
      return row;
    }).on('pointerdown', event => event.preventDefault())
      .on('click', (_, entry) => choose(entry.city));
    options.select('strong').text(entry => entry.city.name);
    options.select('span').text(entry => entry.city.country);
    results.property('hidden', !matches.length);
    empty.hidden = Boolean(matches.length);
    input.setAttribute('aria-expanded', String(Boolean(matches.length)));
    highlight();
  }

  input.addEventListener('focus', () => {
    if (input.value === selected?.name) input.select();
    show();
  });
  input.addEventListener('input', show);
  input.addEventListener('blur', () => {
    close();
    input.value = selected?.name ?? '';
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape' && (!results.property('hidden') || !empty.hidden)) {
      event.preventDefault();
      event.stopPropagation();
      close();
      input.value = selected?.name ?? '';
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.property('hidden')) show();
      if (!matches.length) return;
      if (event.key === 'ArrowDown') activeIndex = Math.min(activeIndex + 1, matches.length - 1);
      else activeIndex = activeIndex < 0 ? matches.length - 1 : Math.max(0, activeIndex - 1);
      highlight();
    } else if (event.key === 'Enter' && !results.property('hidden')) {
      event.preventDefault();
      const exact = matches.find(entry => searchText(entry.city.name) === searchText(input.value));
      const match = matches[activeIndex] ?? exact ?? (matches.length === 1 ? matches[0] : null);
      if (match) choose(match.city);
    }
  });

  return city => {
    if (selected === city) return;
    selected = city;
    input.value = city?.name ?? '';
    close();
  };
}
