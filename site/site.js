// Lightbox for screenshots (links still work without JS) and
// start the SRE diagram loop only while it is on screen.
(() => {
  const lb = document.querySelector('.lightbox');
  const lbImg = lb && lb.querySelector('img');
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
})();
