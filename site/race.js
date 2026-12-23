const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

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
          else say("1 loan created.", " 19 people told “unavailable”.");
        },
        reduced ? 0 : 350 + i * 45,
      ),
    );
  });
}
$$(".race").forEach(setupRace);
