// Lightbox for screenshots (links still work without JS) and
// start the SRE diagram loop only while it is on screen.
(() => {
  // Theme toggle: starts from the system setting, remembers an explicit choice.
  const root = document.documentElement, btn = document.querySelector('.theme');
  const sysDark = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : sysDark.matches;
  const sync = () => {
    const d = isDark();
    if (btn) btn.setAttribute('aria-label', d ? 'Switch to light theme' : 'Switch to dark theme');
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', d ? '#0C0E12' : '#FFFFFF'));
  };
  if (btn) btn.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
    sync();
  });
  sysDark.addEventListener('change', sync);
  sync();

  const lb = document.querySelector('.lightbox');
  const lbImg = lb && lb.appendChild(document.createElement('img'));
  if (lb && lb.showModal) {
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a.zoom');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      lb.querySelector('svg')?.remove();
      if (a.hasAttribute('data-clone')) {
        const svg = a.querySelector('svg').cloneNode(true);
        svg.removeAttribute('id'); svg.removeAttribute('aria-labelledby'); svg.setAttribute('aria-label', svg.querySelector('title')?.textContent || ''); svg.querySelector('title')?.remove();
        lbImg.hidden = true; lb.append(svg);
      } else {
        const img = a.querySelector('img');
        lbImg.hidden = false; lbImg.src = a.href; lbImg.alt = img ? img.alt : '';
      }
      lb.showModal();
    });
    lb.addEventListener('click', (e) => { if (e.target === lb || e.target === lbImg || e.target.closest('svg')) lb.close(); });
  }
  const fig = document.querySelector('.diagram');
  if (fig && 'IntersectionObserver' in window) {
    fig.classList.add('wait');
    new IntersectionObserver(([en]) => fig.classList.toggle('wait', !en.isIntersecting), { threshold: 0.35 }).observe(fig);
  }
  // Printing or saving as PDF: open every case study so it is included.
  addEventListener('beforeprint', () => document.querySelectorAll('details.case').forEach(d => { d.dataset.wasOpen = d.open; d.open = true; }));
  addEventListener('afterprint', () => document.querySelectorAll('details.case').forEach(d => { d.open = d.dataset.wasOpen === 'true'; }));
})();
