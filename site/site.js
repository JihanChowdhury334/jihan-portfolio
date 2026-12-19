const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const html = document.documentElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const home = !!$("#about");
const mailLink = $('a[href^="mailto:"]');
const contact = mailLink ? mailLink.getAttribute("href").slice(7) : "";

/* ---------- toast ---------- */
let toastTimer;
function toast(msg) {
  const t = $(".toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

/* ---------- theme ---------- */
const system = matchMedia("(prefers-color-scheme: dark)");
function isDark() {
  const t = html.dataset.theme;
  return t ? t === "dark" : system.matches;
}
function syncTheme() {
  const dark = isDark();
  html.classList.toggle("is-dark", dark);
  for (const b of $$("[data-theme-toggle]"))
    b.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
  for (const m of $$('meta[name="theme-color"]')) m.content = dark ? "#08090c" : "#f7f8fa";
}
function setTheme(t) {
  html.dataset.theme = t;
  try {
    localStorage.setItem("theme", t);
  } catch {}
  syncTheme();
}
function toggleTheme() {
  setTheme(isDark() ? "light" : "dark");
}
for (const b of $$("[data-theme-toggle]")) {
  b.hidden = false;
  b.addEventListener("click", toggleTheme);
}
system.addEventListener("change", syncTheme);
syncTheme();

/* ---------- header state ---------- */
const onScroll = () => html.classList.toggle("scrolled", scrollY > 8);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

/* ---------- pointer glow ---------- */
if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
  let raf = 0,
    ev;
  addEventListener(
    "pointermove",
    (e) => {
      ev = e;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        html.style.setProperty("--px", ev.clientX + "px");
        html.style.setProperty("--py", ev.clientY + "px");
        const card = ev.target.closest?.(".spot");
        if (card) {
          const r = card.getBoundingClientRect();
          card.style.setProperty("--mx", ev.clientX - r.left + "px");
          card.style.setProperty("--my", ev.clientY - r.top + "px");
        }
      });
    },
    { passive: true },
  );
}

/* ---------- section nav ---------- */
const tocLinks = $$(".toc a");
if (tocLinks.length && "IntersectionObserver" in window) {
  const map = new Map(tocLinks.map((a) => [a.hash.slice(1), a]));
  const visible = new Set();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id);
      const current = [...map.keys()].find((id) => visible.has(id));
      for (const [id, a] of map) {
        if (id === current) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      }
    },
    { rootMargin: "-35% 0px -55% 0px" },
  );
  for (const id of map.keys()) {
    const s = document.getElementById(id);
    if (s) io.observe(s);
  }
}

/* ---------- reveal + bars ---------- */
if ("IntersectionObserver" in window) {
  const els = reduced ? [] : $$(".stat, .card, .skills, .sub-h, .doc section > *");
  const bars = $$(".bars, .regress");
  els.forEach((el) => el.classList.add("rv"));
  bars.forEach((el) => el.classList.add("armed"));
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("in");
        io.unobserve(e.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
  );
  [...els, ...bars].forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0) el.classList.add("in");
    else io.observe(el);
  });
  addEventListener("beforeprint", () => [...els, ...bars].forEach((el) => el.classList.add("in")));
}

/* ---------- recorded run replay ---------- */
function setupRun(term) {
  const lines = $$(".run li", term);
  const pill = $("[data-pill]", term);
  const clock = $("[data-clock]", term);
  const btn = $("[data-replay]", term);
  const label = btn.lastChild;
  const SPEED = 4;
  let timers = [],
    raf = 0,
    playing = false;
  const state = (s, text) => {
    term.dataset.state = s;
    pill.textContent = text;
  };
  function finish() {
    timers.forEach(clearTimeout);
    timers = [];
    cancelAnimationFrame(raf);
    lines.forEach((l) => l.classList.add("on"));
    lines.forEach((l) => l.classList.toggle("cur", false));
    term.classList.remove("playing");
    state("done", "Recovered");
    clock.textContent = "47.9";
    label.textContent = "Replay run";
    playing = false;
  }
  function play() {
    finish();
    playing = true;
    label.textContent = "Skip to end";
    term.classList.add("playing");
    lines.forEach((l) => l.classList.remove("on"));
    state("healthy", "Healthy");
    clock.textContent = "0.0";
    const intro = 2600; // three story beats before the agent starts
    lines.forEach((l, i) => {
      const t = parseFloat(l.dataset.t);
      const ms = i < 3 ? 200 + i * 1000 : intro + (t * 1000) / SPEED + (i % 3) * 140;
      timers.push(
        setTimeout(() => {
          lines.forEach((x) => x.classList.toggle("cur", x === l));
          l.classList.add("on");
          if (i === 1) state("incident", "Incident");
          if (i === 2) state("investigating", "Investigating");
          if (i === lines.length - 1) finish();
        }, ms),
      );
    });
    const start = performance.now() + intro;
    const tick = (now) => {
      const t = Math.max(0, ((now - start) / 1000) * SPEED);
      clock.textContent = Math.min(t, 47.9).toFixed(1);
      if (playing) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  btn.hidden = false;
  btn.addEventListener("click", () => (playing ? finish() : play()));
  if (!reduced && "IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          play();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(term);
  }
  addEventListener("beforeprint", finish);
}
$$(".term").forEach(setupRun);

/* ---------- library race ---------- */
function setupRace(box) {
  const cells = $$(".cells li", box);
  const out = $(".race-out", box);
  const btn = $("[data-race]", box);
  let busy = false;
  btn.hidden = false;
  btn.addEventListener("click", () => {
    if (busy) return;
    busy = true;
    btn.disabled = true;
    cells.forEach((c) => c.classList.remove("won", "fly"));
    out.textContent = "20 requests in flight…";
    const order = cells.map((_, i) => i).sort(() => Math.random() - 0.5);
    const winner = order[Math.floor(Math.random() * order.length)];
    const step = reduced ? 0 : 35;
    order.forEach((i, k) => setTimeout(() => cells[i].classList.add("fly"), k * step));
    setTimeout(
      () => {
        cells.forEach((c, i) => {
          c.classList.remove("fly");
          if (i === winner) c.classList.add("won");
        });
        const b = document.createElement("b");
        b.textContent = "1 loan created";
        out.replaceChildren(b, " · 19 told “unavailable”");
        busy = false;
        btn.disabled = false;
      },
      reduced ? 0 : order.length * step + 600,
    );
  });
}
$$(".race").forEach(setupRace);

/* ---------- copy email ---------- */
async function copyEmail() {
  try {
    await navigator.clipboard.writeText(contact);
    toast("Email copied: " + contact);
  } catch {
    toast(contact);
  }
}
for (const b of $$("[data-copy]")) {
  b.hidden = false;
  b.addEventListener("click", copyEmail);
}

/* ---------- lightbox ---------- */
const lb = $("#lightbox");
if (lb && lb.showModal) {
  let opener = null;
  for (const a of $$("a.zoom")) {
    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      opener = a;
      const src = $("img", a);
      const img = new Image();
      img.src = a.href;
      img.alt = src ? src.alt : "";
      $(".lb-img", lb).replaceChildren(img);
      lb.showModal();
    });
  }
  lb.addEventListener("click", (e) => {
    if (e.target === lb || e.target.closest(".lb-img")) lb.close();
  });
  lb.addEventListener("close", () => opener?.focus());
}

/* ---------- command palette ---------- */
const pal = $("#palette");
if (pal && pal.showModal) {
  const input = $("input", pal);
  const list = $("#pal-list", pal);
  const p = home ? "" : "/";
  const go = (href) => () => (location.href = href);
  const items = [
    ["Experience", "Section", go(p + "#experience")],
    ["Projects", "Section", go(p + "#projects")],
    ["Education & skills", "Section", go(p + "#education")],
    ["Contact", "Section", go(p + "#contact")],
    ["AI SRE Agent", "Case study", go("/projects/sre/")],
    ["League Insights AI", "Case study", go("/projects/league/")],
    ["Library Platform", "Case study", go("/projects/library/")],
    ["Open résumé (PDF)", "Action", go("/Jihan_Chowdhury_Resume.pdf")],
    ["Copy email address", "Action", copyEmail],
    ["Write an email", "Action", () => mailLink?.click()],
    ["GitHub", "Link", go("https://github.com/JihanChowdhury334")],
    ["LinkedIn", "Link", go("https://www.linkedin.com/in/jihanchowdhury334/")],
    ["Toggle light or dark theme", "Action", toggleTheme],
  ];
  let shown = [],
    sel = 0,
    opener = null;
  function render() {
    const q = input.value.trim().toLowerCase();
    shown = items.filter(([t, k]) => (t + " " + k).toLowerCase().includes(q));
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    list.replaceChildren(
      ...(shown.length
        ? shown.map(([t, k], i) => {
            const li = document.createElement("li");
            const btn = document.createElement("button");
            btn.type = "button";
            btn.id = "pal-" + i;
            btn.append(t);
            const s = document.createElement("small");
            s.textContent = k;
            btn.append(s);
            btn.addEventListener("click", () => run(i));
            btn.addEventListener("pointermove", () => {
              if (sel !== i) {
                sel = i;
                mark();
              }
            });
            li.append(btn);
            return li;
          })
        : [Object.assign(document.createElement("li"), { className: "empty", textContent: "No matches" })]),
    );
    mark();
  }
  function mark() {
    $$("button", list).forEach((b, i) => b.classList.toggle("sel", i === sel));
    $("#pal-" + sel, list)?.scrollIntoView({ block: "nearest" });
  }
  function run(i) {
    const item = shown[i];
    if (!item) return;
    pal.close();
    item[2]();
  }
  function open() {
    if (pal.open) return;
    opener = document.activeElement;
    input.value = "";
    sel = 0;
    render();
    pal.showModal();
    input.focus();
  }
  input.addEventListener("input", () => {
    sel = 0;
    render();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = shown.length || 1;
      sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
      mark();
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(sel);
    }
  });
  pal.addEventListener("click", (e) => {
    if (e.target === pal) pal.close();
  });
  pal.addEventListener("close", () => {
    if (opener && document.contains(opener)) opener.focus();
  });
  addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      pal.open ? pal.close() : open();
    } else if (e.key === "/" && !typing && !pal.open) {
      e.preventDefault();
      open();
    }
  });
  for (const b of $$("[data-palette]")) {
    b.hidden = false;
    b.addEventListener("click", open);
  }
  if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent))
    $$("[data-kbd]").forEach((k) => (k.textContent = "⌘K"));
}
