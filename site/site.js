const one = (s, root = document) => root.querySelector(s);

function theme(select) {
  const html = document.documentElement;
  const system = matchMedia("(prefers-color-scheme:dark)");
  function sync() {
    const choice = html.dataset.theme;
    select.value = choice || "auto";
    const dark = choice ? choice === "dark" : system.matches;
    for (const meta of document.querySelectorAll('meta[name="theme-color"]'))
      meta.content = dark ? "#0b0e14" : "#f8fafc";
  }
  select.onchange = () => {
    if (select.value === "auto") delete html.dataset.theme;
    else html.dataset.theme = select.value;
    try {
      localStorage.setItem("theme", select.value);
    } catch {}
    sync();
  };
  system.addEventListener("change", sync);
  sync();
  select.hidden = false;
}
function menu(details) {
  document.addEventListener("keydown", (e) => {
    if (details.open && e.key === "Escape") {
      details.open = false;
      one("summary", details).focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (!details.contains(e.target) || e.target.closest("a"))
      details.open = false;
  });
  document.addEventListener("focusin", (e) => {
    if (!details.contains(e.target)) details.open = false;
  });
}
function share(btn) {
  const url = one("link[rel=canonical]").href;
  const status = btn.nextElementSibling,
    field = status.nextElementSibling;
  btn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = "Link copied";
      field.hidden = true;
    } catch {
      field.value = url;
      field.hidden = false;
      field.select();
      status.textContent = "Select and copy this link";
    }
  };
  btn.hidden = false;
}
function replay(player) {
  const steps = [...document.querySelectorAll("#replay li")];
  const [play, pause, previous, next, restart] =
    player.querySelectorAll("button");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let current = 0,
    timer;
  function stop() {
    clearTimeout(timer);
    timer = null;
    pause.textContent = "Resume";
  }
  function show(index, playing = false) {
    stop();
    current = index;
    steps.forEach((el, i) => el.classList.toggle("current", i === index));
    previous.disabled = index === 0;
    next.disabled = index === steps.length - 1;
    pause.disabled = next.disabled || reduced.matches;
    one("[role=status]", player).textContent =
      steps[index].querySelector(".time").textContent +
      " · " +
      one("b", steps[index]).textContent;
    if (playing && !pause.disabled && !document.hidden && player.isConnected) {
      pause.textContent = "Pause";
      timer = setTimeout(() => {
        if (player.isConnected && !document.hidden) show(index + 1, true);
        else stop();
      }, 2400);
    }
  }
  function reset() {
    show(0, !reduced.matches);
  }
  play.onclick = reset;
  restart.onclick = () => show(0);
  pause.onclick = () => (timer ? stop() : show(current, true));
  previous.onclick = () => show(current - 1);
  next.onclick = () => show(current + 1);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  reduced.onchange = () => show(0);
  show(0);
  player.hidden = false;
}
function zoom() {
  const box = document.createElement("dialog");
  if (!box.showModal) return;
  box.setAttribute("aria-label", "Enlarged evidence");
  box.innerHTML =
    '<div class="row"><button type="button">Close</button><button type="button">−</button><button type="button">+</button><button type="button">Reset</button></div><div class="canvas" tabindex="0"><img alt=""></div>';
  const [close, minus, plus, reset] = box.querySelectorAll("button"),
    canvas = one(".canvas", box),
    img = one("img", box);
  minus.setAttribute("aria-label", "Zoom out");
  plus.setAttribute("aria-label", "Zoom in");
  let scale, origin;
  function resize(size) {
    scale = Math.min(5, Math.max(1, size));
    canvas.style.setProperty("--size", scale * 100 + "%");
  }
  close.onclick = () => box.close();
  plus.onclick = () => resize(scale + 0.5);
  minus.onclick = () => resize(scale - 0.5);
  reset.onclick = () => resize(1);
  box.onkeydown = (e) => {
    if (["+", "=", "-", "0"].includes(e.key)) {
      e.preventDefault();
      resize(e.key === "0" ? 1 : scale + (e.key === "-" ? -0.5 : 0.5));
    }
  };
  box.onclose = () => origin.focus({ preventScroll: true });
  canvas.onwheel = (e) => {
    if (e.ctrlKey || e.metaKey) return;
    if (scale === 1 || e.shiftKey) {
      e.preventDefault();
      resize(scale - Math.sign(e.deltaY) * 0.5);
    }
  };
  document.body.append(box);
  for (const link of document.querySelectorAll("a.zoom"))
    link.onclick = (e) => {
      if (e.ctrlKey || e.shiftKey || e.metaKey || e.altKey || e.button) return;
      e.preventDefault();
      origin = link;
      img.src = link.href;
      img.alt = one("img", link).alt;
      resize(1);
      box.showModal();
      canvas.scrollTo(0, 0);
    };
}
for (const [selector, init] of [
  ["header select", theme],
  ["header details", menu],
  ["[data-copy]", share],
  ["#player", replay],
  ["a.zoom", zoom],
]) {
  const node = one(selector);
  if (node)
    try {
      init(node);
    } catch (error) {
      console.error(selector, error);
    }
}
