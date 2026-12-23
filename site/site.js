const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const html = document.documentElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const home = !!$("#system");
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

/* ---------- two-way switches ---------- */
function setupSeg(root, key, onPick) {
  const seg = $(".seg", root);
  if (!seg) return () => {};
  const pick = (v) => {
    root.dataset[key] = v;
    for (const b of $$("button", seg)) b.setAttribute("aria-pressed", String(b.dataset[key] === v));
    onPick(v);
  };
  seg.hidden = false;
  for (const b of $$("button", seg)) b.addEventListener("click", () => pick(b.dataset[key]));
  return pick;
}

/* ---------- model update ---------- */
const regress = $("#regress");
if (regress) {
  const pick = setupSeg(regress, "view", (v) => {
    const before = v === "before";
    $("[data-rg]", regress).textContent = before ? "150 of 150" : "115 of 150";
    $("[data-rg-when]", regress).nextSibling.data = before ? "." : ", down from 150 of 150.";
    $("[data-rg-when]", regress).textContent = before ? "before the model update" : "after a model update";
  });
  if (!reduced && "IntersectionObserver" in window) {
    // Show the healthy state for a moment, then the update.
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        pick("before");
        const t = setTimeout(() => pick("after"), 1300);
        $(".seg", regress).addEventListener("click", () => clearTimeout(t));
      },
      { threshold: 0.6 },
    );
    io.observe(regress);
  }
}

/* ---------- library race ---------- */
function setupRace(race) {
  const cells = $$(".readers i", race);
  const out = $(".race-out", race);
  const btn = $("[data-race]", race);
  const say = (strong, rest) => {
    const b = document.createElement("b");
    b.textContent = strong;
    out.replaceChildren(b, rest);
  };
  let run = 0;
  const clear = (cls) => cells.forEach((c) => (c.className = cls));
  setupSeg(race, "code", (code) => {
    run++;
    btn.disabled = false;
    clear("");
    say("Ready.", code === "old" ? " It reads the count, checks it, then writes it back." : " It checks and writes in one database step.");
  });
  btn.hidden = false;
  btn.addEventListener("click", () => {
    const id = ++run;
    const old = race.dataset.code === "old";
    const order = cells.map((_, i) => i).sort(() => Math.random() - 0.5);
    btn.disabled = true;
    clear("wait");
    say("Sending 20 requests at once…", "");
    order.forEach((n, i) =>
      setTimeout(
        () => {
          if (id !== run) return;
          cells[n].className = old ? "x" : i === 0 ? "won" : "";
          if (i < order.length - 1) return;
          btn.disabled = false;
          if (old) say("Every request succeeded.", " Each one read “1 copy left” before any of them wrote.");
          else say("1 loan created.", " 19 readers told “unavailable”.");
        },
        reduced ? 0 : 350 + i * 45,
      ),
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
      img.alt = src ? src.alt : a.dataset.alt || "";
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
    ["Education and skills", "Section", go(p + "#education")],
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
        : [Object.assign(document.createElement("li"), { className: "none", textContent: "No matches" })]),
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
    // On touch screens this is the site menu, so don't raise the keyboard.
    if (matchMedia("(pointer: coarse)").matches) $("button", list)?.focus();
    else input.focus();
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
}
