import { play, matrix } from "./runs.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const make = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

/* ---------- name appears in the bar once the big one is gone ---------- */
if (document.body.classList.contains("home"))
  new IntersectionObserver(([e]) => document.body.classList.toggle("past", !e.isIntersecting), {
    rootMargin: "-64px 0px 0px 0px",
  }).observe($("h1"));

/* ---------- on-call game (homepage) ---------- */
function setupGame() {
  const SVCS = ["orders", "users", "payments", "postgres"];
  // What each incident looks like as traffic, and what happened in plain words.
  const STORY = {
    "db_conn_leak-orders-a": {
      jam: { orders: 2.4 },
      fail: { orders: 1 },
      why: "It held on to all 5 of its database connections, so 635 requests were left waiting until they timed out.",
    },
    "cpu_hog-payments-b": {
      jam: { payments: 1.7, orders: 0.5 },
      fail: {},
      why: "The alert blamed orders, but orders was only waiting for payments, which was burning 0.66 CPU cores.",
    },
    "trap-down-users-deploy-payments": {
      jam: {},
      fail: { users: 1 },
      why: "The alert pointed at a payments deploy. Payments was fine. Users had crashed, and every call to it failed.",
    },
    "hard-slow_db": {
      jam: { postgres: 1.5, orders: 1, users: 0.45, payments: 0.45 },
      fail: {},
      why: "All three services slowed down together, so the problem was the database they share.",
    },
  };

  const sys = $("#system");
  const map = $(".sys-map", sys);
  const canvas = $("canvas", map);
  const ctx = canvas.getContext("2d");
  const nodes = Object.fromEntries(SVCS.map((s) => [s, $(`[data-svc="${s}"]`, sys)]));
  const title = $(".sys-t", sys);
  const detail = $(".sys-d", sys);
  const main = $("[data-break]", sys);
  const pauseBtn = $("[data-pause]", sys);
  const score = $(".score", sys);

  let W = 0,
    H = 0,
    box = {},
    dots = [],
    sim = { jam: {}, fail: {} },
    paused = false,
    onScreen = false,
    raf = 0,
    last = 0,
    debt = 0;

  function measure() {
    const r = map.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width;
    H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const s of SVCS) {
      const n = nodes[s];
      const w = n.offsetWidth,
        h = n.offsetHeight;
      box[s] = { x: n.offsetLeft, y: n.offsetTop, w, h, l: n.offsetLeft - w / 2, t: n.offsetTop - h / 2, b: n.offsetTop + h / 2 };
    }
    draw();
  }

  // Every hop is a curve that leaves one box downwards and enters the next from above.
  function curve(from, to, x = 0) {
    const b = box[to];
    const a = from ? box[from] : { x: b.x + x * W, b: -10 };
    return [a.x, a.b, b.x, b.t];
  }
  function at([x0, y0, x1, y1], t) {
    const u = 1 - t,
      m = (y0 + y1) / 2;
    return [
      u * u * u * x0 + 3 * u * u * t * x0 + 3 * u * t * t * x1 + t * t * t * x1,
      u * u * u * y0 + 3 * u * u * t * m + 3 * u * t * t * m + t * t * t * y1,
    ];
  }
  function next(svc) {
    if (svc === "postgres") return null;
    if (svc !== "orders") return "postgres";
    const r = Math.random();
    return r < 0.4 ? "users" : r < 0.8 ? "payments" : "postgres";
  }
  function spawn(t = 0, from = null, to = "orders") {
    const speed = 0.95 + Math.random() * 0.4;
    dots.push({ from, to, t, speed, off: (Math.random() - 0.5) * 26, x: (Math.random() - 0.5) * 0.94, bad: false, wait: 0, state: "move" });
  }
  function burst(d) {
    const b = box[d.to];
    d.state = "fall";
    d.bad = true;
    d.x = d.px ?? b.x;
    d.y = d.py ?? b.t;
    d.vx = (Math.random() - 0.5) * 320;
    d.vy = -70 - Math.random() * 130;
    d.life = 1.1;
  }
  function step(dt) {
    debt += dt * 70;
    while (debt > 1) {
      debt--;
      spawn();
    }
    const queue = { orders: 0, users: 0, payments: 0, postgres: 0 };
    for (const d of dots) {
      if (d.state === "move") {
        d.t += dt * d.speed;
        if (d.t < 1) continue;
        const jam = sim.jam[d.to];
        if (jam) {
          d.state = "wait";
          d.wait = jam * (0.6 + Math.random() * 0.8);
          d.bad = true;
        } else arrive(d);
      } else if (d.state === "wait") {
        d.wait -= dt;
        d.slot = queue[d.to]++;
        if (d.wait <= 0 || !sim.jam[d.to]) arrive(d);
      } else {
        d.life -= dt;
        d.vy += 520 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
      }
    }
    dots = dots.filter((d) => d.state !== "done" && !(d.state === "fall" && d.life <= 0));
  }
  function arrive(d) {
    if (Math.random() < (sim.fail[d.to] || 0)) return burst(d);
    const to = next(d.to);
    if (!to) return (d.state = "done");
    d.from = d.to;
    d.to = to;
    d.t = 0;
    d.state = "move";
    d.off = (Math.random() - 0.5) * 26;
    d.px = d.py = undefined;
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255,255,255,.28)";
    for (const [a, b] of [["orders", "users"], ["orders", "payments"], ["orders", "postgres"], ["users", "postgres"], ["payments", "postgres"]]) {
      const [x0, y0, x1, y1] = curve(a, b);
      const m = (y0 + y1) / 2;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(x0, m, x1, m, x1, y1);
      ctx.stroke();
    }
    for (const bad of [false, true]) {
      ctx.fillStyle = bad ? "#ff7a2f" : "#fff";
      ctx.beginPath();
      for (const d of dots) {
        if (d.bad !== bad) continue;
        let x, y;
        if (d.state === "move") {
          [x, y] = at(curve(d.from, d.to, d.x), d.t);
          x += d.off * Math.sin(Math.PI * Math.min(1, d.t * 1.15));
        } else if (d.state === "wait") {
          // Waiting requests pile up in rows on top of the box.
          const b = box[d.to];
          const per = Math.floor((b.w - 8) / 9);
          const row = Math.floor((d.slot || 0) / per);
          x = b.l + 8 + ((d.slot || 0) % per) * 9;
          y = b.t - 7 - Math.min(row, 6) * 9;
          d.px = x;
          d.py = y;
        } else {
          x = d.x;
          y = d.y;
        }
        const r = d.state === "fall" ? 3.2 * Math.min(1, d.life * 1.6) : 3.2;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, 7);
      }
      ctx.fill();
    }
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(dt);
    draw();
    raf = requestAnimationFrame(frame);
  }
  function sync() {
    const run = !paused && onScreen && !document.hidden;
    if (run && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  /* The game: find the service that caused the incident. */
  let round = -1;

  const tally = { you: 0, llm: 0, hybrid: 0, n: 0 };
  const num = (n) => n.toLocaleString("en-US");

  function setNode(svc, lines, hurt) {
    const n = nodes[svc];
    n.classList.toggle("hurt", !!hurt);
    n.replaceChildren(make("b", svc), ...lines.map((l) => make("span", l)));
  }
  function calm() {
    sim = { jam: {}, fail: {} };
    for (const s of SVCS) {
      nodes[s].classList.remove("picked", "cause");
      nodes[s].disabled = true;
      setNode(s, [s === "postgres" ? "shared database" : "healthy"]);
    }
  }
  function say(t, d) {
    title.textContent = t;
    detail.textContent = d;
  }
  function incident() {
    round = (round + 1) % play.length;
    if (round === 0) Object.assign(tally, { you: 0, llm: 0, hybrid: 0, n: 0 });
    const p = play[round];
    calm();
    sim = STORY[p.id];
    for (const [s, v] of Object.entries(p.seen)) {
      if (!v) {
        setNode(s, ["not answering"], true);
        continue;
      }
      const [p95, err, cpu, used, max, waiting] = v;
      const lines = [`${num(p95)} ms, ${Math.round(err * 100)}% errors`, `CPU ${cpu.toFixed(2)} cores`, `DB ${used}/${max}${waiting ? `, ${waiting} waiting` : ""}`];
      setNode(s, lines, p95 > 200 || err > 0.05);
    }
    setNode("postgres", ["no direct reading"]);
    for (const s of SVCS) nodes[s].disabled = false;
    sys.dataset.mode = "ask";
    say("Which one caused it? Pick a box.", `Alert ${round + 1} of ${play.length}: “${p.alert}”. The alert isn’t always right.`);
    main.hidden = true;
    score.hidden = true;
    measure();
  }
  function answer(svc) {
    if (sys.dataset.mode !== "ask") return;
    const p = play[round];
    const right = svc === p.truth;
    sys.dataset.mode = "done";
    for (const s of SVCS) nodes[s].disabled = true;
    nodes[svc].classList.add("picked");
    nodes[p.truth].classList.remove("hurt");
    nodes[p.truth].classList.add("cause");
    tally.n++;
    if (right) tally.you++;
    if (p.llm[0] === p.truth) tally.llm++;
    if (p.hybrid[0] === p.truth) tally.hybrid++;
    say(right ? `Yes, it was ${p.truth}.` : `Not ${svc}. It was ${p.truth}.`, STORY[p.id].why);
    const llm = p.llm[0] === p.truth ? `LLM alone: found it, ${p.llm[1].toFixed(1)} s` : `LLM alone: blamed ${p.llm[0]}, ${p.llm[1].toFixed(1)} s`;
    score.replaceChildren(make("span", `Hybrid agent: found it, ${p.hybrid[1].toFixed(1)} s`), make("span", llm));
    const end = round === play.length - 1;
    score.append(make("b", `${end ? "Final score" : "So far"}: you ${tally.you}, LLM ${tally.llm}, hybrid ${tally.hybrid} of ${tally.n}`));
    score.hidden = false;
    main.textContent = end ? "Play again" : "Next incident";
    main.hidden = false;
    main.focus({ preventScroll: true });
    sim = { jam: {}, fail: {} };
  }
  main.hidden = false;
  main.addEventListener("click", incident);
  for (const s of SVCS) nodes[s].addEventListener("click", () => answer(s));

  new ResizeObserver(measure).observe(map);
  document.fonts?.ready.then(measure);
  measure();
  // Start with traffic already flowing.
  for (let i = 0; i < 140; i++) {
    const [f, t] = [[null, "orders"], ["orders", "users"], ["orders", "payments"], ["orders", "postgres"], ["users", "postgres"], ["payments", "postgres"]][i % 6];
    spawn(Math.random(), f, t);
  }
  draw();

  if (reduced) paused = true;
  else {
    pauseBtn.hidden = false;
    pauseBtn.addEventListener("click", () => {
      paused = !paused;
        pauseBtn.textContent = paused ? "Play" : "Pause";
      sync();
    });
    document.addEventListener("visibilitychange", sync);
  }

  // Nothing runs until someone asks to play.
  const dialog = $("#game");
  if (dialog?.showModal) {
    $("[data-game]").hidden = false;
    $("[data-play]").addEventListener("click", () => {
      dialog.showModal();
      onScreen = true;
      round = -1;
      measure();
      incident();
      sync();
    });
    dialog.addEventListener("close", () => {
      onScreen = false;
      sync();
    });
  }
}
if ($("#system")) setupGame();

/* ---------- 37 incidents, one by one (case study) ---------- */
function setupMatrix() {
  const FAULT = {
    db_connection_leak: "connection leak",
    cpu_saturation: "CPU overload",
    bad_deploy: "bad deploy",
    memory_leak: "memory leak",
    db_slow: "slow database",
    service_down: "service down",
  };
  const ACT = { restart: "restart", rollback: "roll back", escalate: "page a human" };
  const cause = (svc, f) => (svc === "none" ? "nothing broken" : `${svc}, ${FAULT[f]}`);
  const rows = $$("#matrix .cells div").map((r) => [...r.children]);
  const read = $("#mx-read");
  const scrub = $("#scrub");

  function show(i) {
    const m = matrix[i];
    rows.forEach((r) => r.forEach((c, n) => c.classList.toggle("sel", n === i)));
    const q = make("div", null, "rd-q");
    const head = make("p");
    head.append(make("b", `Incident ${i + 1} of ${matrix.length}`));
    q.append(head, make("p", `Alert: “${m.alert}”`), make("p", `Real cause: ${cause(...m.truth)}${m.also ? `, and ${cause(...m.also)}` : ""}`));
    const list = make("ul", null, "rd-a");
    for (const [k, name] of [["rules", "Rules"], ["ml", "ML only"], ["llm", "LLM only"], ["hybrid", "My hybrid"]]) {
      const [ok, svc, fault, acts, secs] = m[k];
      const li = make("li", null, ok ? "ok" : "x");
      li.append(make("b", name), make("span", cause(svc, fault)), make("span", acts.map((a) => ACT[a]).join(" then ") || "no action"), make("span", `${secs.toFixed(1)} s`));
      list.append(li);
    }
    read.replaceChildren(q, list);
    scrub.value = i + 1;
    scrub.setAttribute("aria-valuetext", `Incident ${i + 1}, ${cause(...m.truth)}`);
  }
  $("#matrix tfoot").hidden = false;
  scrub.addEventListener("input", () => show(scrub.value - 1));
  for (const r of rows) {
    const strip = r[0].parentElement;
    const pick = (e) => {
      const b = strip.getBoundingClientRect();
      const i = Math.max(0, Math.min(r.length - 1, Math.floor(((e.clientX - b.left) / b.width) * r.length)));
      if (!r[i].classList.contains("sel")) show(i);
    };
    strip.addEventListener("pointermove", (e) => e.pointerType === "mouse" && pick(e));
    strip.addEventListener("click", pick);
  }
}
if ($("#scrub")) setupMatrix();
