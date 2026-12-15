(() => {
  const $ = selector => document.querySelector(selector);
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function syncTheme() {
    const dark = root.dataset.theme === 'dark';
    $('#theme').setAttribute('aria-label','Switch to '+(dark?'light':'dark')+' theme');
    $('meta[name="theme-color"]').content = dark?'#080b10':'#f8fafb';
  }
  $('#theme').onclick = () => {
    root.dataset.theme = root.dataset.theme === 'dark'?'light':'dark';
    try { localStorage.setItem('theme',root.dataset.theme); } catch {}
    syncTheme();
  };
  syncTheme();

  const menu = $('#menu');
  function showMenu(open) {
    $('nav').classList.toggle('open',open);
    menu.setAttribute('aria-expanded',String(open));
  }
  menu.onclick = () => {
    const opening = !$('nav').classList.contains('open');
    showMenu(opening);
    if (opening) $('nav a').focus();
  };
  document.addEventListener('click',e => {
    if (!menu.contains(e.target)) showMenu(false);
  });
  document.addEventListener('keydown',e => {
    if (e.key === 'Escape' && $('nav').classList.contains('open')) {
      showMenu(false);
      menu.focus();
    }
  });
  const links = [...document.querySelectorAll('nav a')];
  function highlight() {
    const bottom = window.innerHeight+scrollY >= root.scrollHeight-2;
    const active = bottom ? links.at(-1) : links.filter(a => $(a.hash).getBoundingClientRect().top < 125).pop();
    links.forEach(a => a.classList.toggle('active',a===active));
  }
  window.addEventListener('scroll',highlight,{passive:true});
  highlight();

  const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
  const replay = $('#replay');
  if (!reduced.matches) replay.hidden = false;
  reduced.addEventListener('change',() => replay.hidden = reduced.matches);
  replay.onclick = async () => {
    const events = [...document.querySelectorAll('.incident li')];
    replay.disabled = true;
    events.forEach(li => li.classList.add('pending'));
    for (const event of events) {
      await wait(700);
      event.classList.remove('pending');
    }
    replay.disabled = false;
  };

  const requests = Array.from({length:20},() => $('#requests').appendChild(document.createElement('i')));
  function finish(winner) {
    requests.forEach((node,i) => {
      node.classList.toggle('win',i===winner);
      node.textContent = i===winner?'✓':'×';
    });
    $('#result').textContent = 'Request '+(winner+1)+' won · 1 loan · 19 unavailable';
  }
  finish(0);
  $('#race').hidden = false;
  $('#race').onclick = async () => {
    $('#race').disabled = true;
    requests.forEach(node => { node.textContent = ''; node.className = ''; });
    $('#result').textContent = 'Checking availability…';
    if (!reduced.matches) await wait(550);
    finish(Math.floor(Math.random()*20));
    $('#race').disabled = false;
  };

  const diagram = $('.diagram');
  const trace = $('#trace');
  trace.hidden = false;
  trace.onclick = () => {
    const playing = diagram.classList.toggle('playing');
    trace.textContent = playing ? 'Stop walkthrough' : 'Play walkthrough';
  };
  diagram.addEventListener('animationend', event => {
    if (event.animationName === 'k-step6') {
      diagram.classList.remove('playing');
      trace.textContent = 'Play walkthrough';
    }
  });

  // Without JavaScript all screenshots stay visible as ordinary links.
  for (const gallery of document.querySelectorAll('.gallery')) {
    const figures = [...gallery.querySelectorAll('figure')];
    const controls = document.createElement('div');
    controls.className = 'gallery-controls';
    const buttons = figures.map((figure, index) => {
      const button = document.createElement('button');
      button.className = 'btn';
      button.textContent = figure.dataset.view;
      button.onclick = () => select(index);
      return controls.appendChild(button);
    });
    function select(current) {
      figures.forEach((figure, index) => {
        figure.hidden = current !== index;
        buttons[index].setAttribute('aria-pressed', String(index === current));
      });
    }
    controls.appendChild(document.createElement('small')).textContent = 'Select image to enlarge';
    gallery.prepend(controls);
    select(0);
  }

  const dialog = $('dialog');
  for (const link of document.querySelectorAll('.zoom')) {
    link.onclick = e => {
      if (e.ctrlKey || e.metaKey || !dialog.showModal) return;
      e.preventDefault();
      const image = link.querySelector('img').cloneNode();
      image.loading = 'eager';
      image.removeAttribute('width');
      image.removeAttribute('height');
      dialog.append(image);
      dialog.showModal();
    };
  }
  dialog.onclose = () => dialog.querySelector('img')?.remove();
  dialog.onclick = e => { if (e.target===dialog) dialog.close(); };
  if (navigator.clipboard) {
    $('#copy').hidden = false;
    $('#copy').onclick = async () => {
      const status = $('.email small');
      try {
        await navigator.clipboard.writeText($('.email a').textContent);
        status.textContent = 'Copied';
      } catch { status.textContent = 'Select the address to copy it'; }
      setTimeout(() => status.textContent='',2500);
    };
  }
})();
