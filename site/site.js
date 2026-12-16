(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const darkMq = matchMedia('(prefers-color-scheme: dark)');
  const wait = ms => new Promise(r => setTimeout(r, ms));

  /* Theme: follows the system until the visitor picks one. */
  const themeBtn = $('#theme');
  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : darkMq.matches;
  const syncTheme = () => themeBtn.setAttribute('aria-label', 'Switch to ' + (isDark() ? 'light' : 'dark') + ' theme');
  themeBtn.onclick = () => {
    root.dataset.theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) {}
    syncTheme();
  };
  darkMq.addEventListener('change', syncTheme);
  syncTheme();

  /* Floating header and the current section in the nav. */
  const top = $('.top');
  const links = $$('nav a');
  const onScroll = () => {
    top.classList.toggle('scrolled', scrollY > 40);
    const atEnd = innerHeight + scrollY >= root.scrollHeight - 4;
    let current = null;
    for (const a of links) {
      const el = $(a.hash);
      if (el && el.getBoundingClientRect().top < 160) current = a;
    }
    if (atEnd) current = links[links.length - 1];
    links.forEach(a => a === current ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* Pointer spotlight: every card in a group lights up relative to the cursor. */
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    for (const group of $$('.bento, .timeline, #projects, .edu-grid, #contact')) {
      const cards = $$('.tile, .card', group);
      let frame = 0, px = 0, py = 0;
      const paint = () => {
        frame = 0;
        for (const c of cards) {
          const r = c.getBoundingClientRect();
          c.style.setProperty('--mx', (px - r.left) + 'px');
          c.style.setProperty('--my', (py - r.top) + 'px');
        }
      };
      group.addEventListener('pointermove', e => {
        px = e.clientX; py = e.clientY;
        if (!frame) frame = requestAnimationFrame(paint);
      });
      group.addEventListener('pointerenter', () => group.classList.add('spot'));
      group.addEventListener('pointerleave', () => group.classList.remove('spot'));
    }
  }

  /* Entrance for content below the fold, and the metric bars. */
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { rootMargin: '0px 0px -8% 0px' });
    $$('.sec-head, .job, .project, .more, .edu-grid > .card, .contact').forEach(el => {
      if (el.getBoundingClientRect().top > innerHeight) el.classList.add('reveal');
      io.observe(el);
    });
    $$('.bars').forEach(el => io.observe(el));
  } else {
    $$('.bars').forEach(el => el.classList.add('in'));
  }

  /* Terminal: replays the real incident output line by line. */
  const term = $('.term');
  const lines = $$('.ln', term);
  const replay = $('#replay');
  let playing = false;
  const play = async () => {
    if (playing) return;
    playing = true;
    replay.disabled = true;
    lines.forEach(l => l.classList.remove('on'));
    term.classList.add('typing');
    await wait(350);
    for (const l of lines) {
      const n = Math.max(1, l.textContent.length);
      const ms = l.classList.contains('gap') ? 0 : l.classList.contains('ev') ? 200 : Math.min(600, n * 9);
      l.style.setProperty('--n', n);
      l.style.setProperty('--d', ms + 'ms');
      l.classList.add('on');
      await wait(ms + (l.classList.contains('ev') ? 320 : 110));
    }
    term.classList.remove('typing');
    lines.forEach(l => l.classList.remove('on'));
    playing = false;
    replay.disabled = false;
  };
  if (!reduced.matches) {
    replay.hidden = false;
    replay.onclick = play;
    play();
  }

  /* Local time in Toronto. */
  const clock = $('#clock');
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Toronto' });
    const tick = () => { clock.textContent = fmt.format(new Date()).replace('a.m.', 'AM').replace('p.m.', 'PM'); };
    tick();
    setInterval(tick, 30000);
  } catch (e) {}

  /* Architecture walkthrough: steps 1-6 while the figure is on screen. */
  const diagram = $('#diagram');
  const trace = $('#trace');
  let step = 0, timer = null, visible = false, paused = false;
  const advance = () => { step = step % 6 + 1; diagram.dataset.step = step; };
  const run = () => {
    clearInterval(timer);
    timer = null;
    if (visible && !paused && !document.hidden) {
      if (!step) advance();
      timer = setInterval(advance, 1700);
    }
    trace.textContent = paused ? 'Play' : 'Pause';
    trace.setAttribute('aria-pressed', String(paused));
  };
  if (!reduced.matches && 'IntersectionObserver' in window) {
    trace.hidden = false;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }, { threshold: 0.35 }).observe(diagram);
    document.addEventListener('visibilitychange', run);
    trace.onclick = () => { paused = !paused; run(); };
  }

  /* Library: 20 simultaneous requests for one copy (illustration). */
  const nodes = Array.from({ length: 20 }, () => $('#cells').appendChild(document.createElement('i')));
  const out = $('#race-out');
  const raceBtn = $('#race');
  const settle = winner => {
    nodes.forEach((n, i) => { n.className = i === winner ? 'win' : 'no'; });
    out.textContent = 'Request ' + (winner + 1) + ' got the copy · 1 loan · 19 unavailable';
  };
  settle(0);
  raceBtn.hidden = false;
  raceBtn.onclick = async () => {
    const winner = Math.floor(Math.random() * 20);
    if (reduced.matches) { settle(winner); return; }
    raceBtn.disabled = true;
    nodes.forEach(n => { n.className = ''; });
    out.textContent = '20 requests in flight…';
    for (const n of nodes) { n.className = 'try'; await wait(18); }
    await wait(350);
    settle(winner);
    raceBtn.disabled = false;
  };

  /* Lightbox for screenshots and the CPU schematic. */
  const dialog = $('#lightbox');
  const form = $('form', dialog);
  if (dialog.showModal) {
    $$('.zoom').forEach(link => link.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      let node;
      if (link.hasAttribute('data-clone')) {
        node = $('svg', link).cloneNode(true);
        $$('[id]', node).forEach(el => el.removeAttribute('id'));
        node.removeAttribute('id');
        node.removeAttribute('aria-labelledby');
        node.setAttribute('aria-label', $('title', link).textContent);
      } else {
        node = document.createElement('img');
        node.src = link.href;
        node.alt = $('img', link).alt;
      }
      dialog.replaceChildren(form, node);
      dialog.showModal();
    }));
    dialog.addEventListener('close', () => dialog.replaceChildren(form));
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  }

  /* Copy email. */
  const copy = $('#copy');
  if (navigator.clipboard) {
    copy.hidden = false;
    copy.onclick = async () => {
      const status = $('.copied');
      try { await navigator.clipboard.writeText($('.email a').textContent); status.textContent = 'Copied'; }
      catch (e) { status.textContent = 'Select the address to copy it'; }
      setTimeout(() => { status.textContent = ''; }, 2500);
    };
  }

  addEventListener('beforeprint', () => $$('.reveal, .bars').forEach(el => el.classList.add('in')));
})();
