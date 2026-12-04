const outlook = document.querySelector('[data-outlook]');
const source = new URL('./experience.html', import.meta.url);

if (outlook) {
  async function load() {
    if (outlook.dataset.loading) return;
    outlook.dataset.loading = 'true';
    try {
      const response = await fetch(source);
      if (!response.ok) throw new Error(response.statusText);
      const template = document.createElement('template');
      template.innerHTML = await response.text();
      outlook.querySelector('.future-body').replaceChildren(template.content);
      if (!window.d3) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = new URL('./d3.min.js', import.meta.url);
          script.onload = resolve;
          script.onerror = reject;
          document.head.append(script);
        });
      }
      await import('./main.js');
    } catch (error) {
      console.error('Could not open the global outlook:', error);
      outlook.querySelector('.future-body').insertAdjacentHTML('afterbegin', '<p role="status">The global outlook could not load. Reload this page to try again.</p>');
    }
  }

  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    load();
  }, { rootMargin: '900px 0px' });
  observer.observe(outlook);
}
