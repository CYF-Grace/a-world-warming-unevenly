const charts = [
  ['income-emissions', './part1/individual/index.html', './part1/individual/chart.js'],
  ['country-emissions', './part1/countries/index.html', './part1/countries/chart.js'],
  ['industry-emissions', './part2/industry/index.html', './part2/industry/map.js'],
  ['country-warming', './part2/warming/index.html', './part2/warming/chart.js'],
  ['region-picker', './part3/index.html', './part3/selector.js'],
];

const byId = new Map(charts.map(([id, ...paths]) => [id, paths]));
const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    observer.unobserve(entry.target);
    mount(entry.target);
  }
}, { rootMargin: '650px 0px' });

for (const id of byId.keys()) observer.observe(document.getElementById(id));

for (const chapter of document.querySelectorAll('main > .edition-chapter')) {
  const footer = document.createElement('footer');
  footer.className = 'edition-return';
  const home = document.createElement('a');
  home.href = '#';
  home.textContent = '← Back to home';
  footer.append(home);
  chapter.append(footer);
}

async function mount(target) {
  const [page, module] = byId.get(target.id);
  const source = new URL(page, import.meta.url);
  try {
    const response = await fetch(source);
    if (!response.ok) throw new Error(response.statusText);
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    let content;
    if (target.id === 'region-picker') {
      content = doc.querySelector('.shell');
      content.querySelectorAll(':scope > nav, :scope > header, .reading-guide, .skip').forEach(el => el.remove());
      const picker = content.querySelector('main');
      picker.replaceWith(...picker.childNodes);
      content.querySelectorAll('noscript').forEach(el => el.remove());
      content.classList.add('edition-region-map');
      const geography = doc.getElementById('world-geography');
      content.append(geography);
    } else {
      content = doc.querySelector('main, .container');
      if (content.tagName === 'MAIN') {
        const wrapper = doc.createElement('div');
        wrapper.classList.add('container');
        wrapper.append(...content.childNodes);
        content = wrapper;
      }
      content.querySelector('.eyebrow')?.remove();
      for (const title of content.querySelectorAll('h1, h2, h3')) {
        const heading = doc.createElement(title.tagName === 'H1' ? 'h3' : title.tagName === 'H2' ? 'h4' : 'h5');
        for (const { name, value } of title.attributes) heading.setAttribute(name, value);
        heading.append(...title.childNodes);
        title.replaceWith(heading);
      }
    }
    for (const link of content.querySelectorAll('[href], [src]')) {
      for (const attr of ['href', 'src']) {
        const value = link.getAttribute(attr);
        if (value && !value.startsWith('#')) link.setAttribute(attr, new URL(value, source).href);
      }
    }
    const styles = document.createElement('style');
    styles.textContent = `@scope (#${target.id}) { ${Array.from(doc.querySelectorAll('head style'), el => el.textContent).join('\n')} }`;
    target.prepend(styles);
    target.append(content);
    await import(module);
    target.classList.add('has-figure');
    for (const el of Array.from(target.children)) {
      if (el !== styles && el !== content && !el.matches('.edition-regions')) el.hidden = true;
    }
  } catch (error) {
    console.error('Could not open chapter figure:', error);
  }
}
