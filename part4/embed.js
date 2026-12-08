const outlook = document.querySelector('[data-outlook]');
const fragments = ['experience.html', 'outlook-details.html'];

if (outlook) {
  async function load() {
    if (outlook.dataset.loading) return;
    outlook.dataset.loading = 'true';
    try {
      const content = await Promise.all(fragments.map(async name => {
        const response = await fetch(new URL(name + '?v=part3-india-restore-3', import.meta.url));
        if (!response.ok) throw new Error(`${name}: ${response.statusText}`);
        const template = document.createElement('template');
        template.innerHTML = await response.text();
        return template.content;
      }));
      outlook.querySelector('.future-body').replaceChildren(...content);
      if (!window.d3) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = new URL('./d3.min.js', import.meta.url);
          script.onload = resolve;
          script.onerror = reject;
          document.head.append(script);
        });
      }
      await import('./regional-outlook.js?v=part3-india-restore-3');
    } catch (error) {
      console.error('Could not open the global outlook:', error);
      outlook.querySelector('.future-body').insertAdjacentHTML('afterbegin', '<p role="status">The global outlook could not load. Reload this page to try again.</p>');
    }
  }

  async function loadEnding() {
    const url = new URL('./ending.html?v=project-video-1', import.meta.url);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(response.statusText);
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      const ending = doc.querySelector('#take-action');
      const video = doc.querySelector('#project-video');
      if (!ending || !video) throw new Error('The closing page is incomplete.');
      ending.querySelector('.action-return').setAttribute('href', '#outlook');
      outlook.querySelector(':scope > footer').before(ending, video);
    } catch (error) {
      console.error('Could not load the ending:', error);
      outlook.querySelector(':scope > footer').insertAdjacentHTML('afterbegin', `<a href="${url.href}">Continue to the closing page</a>`);
    }
  }

  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    load();
    loadEnding();
  }, { rootMargin: '900px 0px' });
  observer.observe(outlook);
}
