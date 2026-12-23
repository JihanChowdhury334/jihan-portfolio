// Regression test for the portfolio.
// Needs Playwright and axe-core. Serve site/ first, for example:
//   cd site && python3 -m http.server 8001
// Then: node tests/portfolio.cjs [chromium|firefox|webkit ...]
const pw = require("playwright");
const assert = require("node:assert/strict");
const url = process.env.BASE_URL || "http://127.0.0.1:8001/";
const screens = [
  [320, 568],
  [375, 812],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
];
const pages = ["", "projects/sre/", "projects/handoff/", "projects/spincheck/", "projects/league/", "projects/library/"];
const failures = [];

async function test(engine) {
  const b = await pw[engine].launch();
  const log = (...v) => console.log(engine, ...v);
  const context = async (options) => {
    const ctx = await b.newContext(options);
    ctx.on("page", (page) => {
      page.on("pageerror", (e) => failures.push([engine, e.message]));
      page.on("console", (e) => {
        if (["warning", "error"].includes(e.type())) failures.push([engine, e.text().slice(0, 180)]);
      });
    });
    return ctx;
  };

  // Every page at every size in both themes: no sideways scroll, no accessibility violations.
  async function matrix(slug) {
    const ctx = await context({ reducedMotion: "reduce" });
    const p = await ctx.newPage();
    const og = await ctx.request.get(url + slug + "og.png");
    assert(og.ok(), slug + " og.png");
    const bytes = await og.body();
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1200, 630], slug + " og.png size");
    for (const colorScheme of ["light", "dark"]) {
      await p.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await p.goto(url + slug);
      await p.evaluate(() => document.fonts.ready);
      assert.equal(await p.locator("h1").count(), 1, slug + " has one h1");
      for (const [width, height] of screens) {
        await p.setViewportSize({ width, height });
        await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (over > 0) failures.push(["overflow", slug, colorScheme, width, over]);
        if (!slug) {
          // The facts a recruiter needs are visible without scrolling.
          const low = await p.evaluate(() =>
            ["h1", ".pitch", ".gpa", ".hero .btn.solid"].filter((s) => document.querySelector(s).getBoundingClientRect().bottom > innerHeight),
          );
          if (low.length && height >= 768) failures.push(["below fold", width, height, low]);
        }
      }
      if (engine === "chromium") {
        await p.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
        for (const width of [390, 1280]) {
          await p.setViewportSize({ width, height: 844 });
          const issues = await p.evaluate(async () => (await axe.run()).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]));
          if (issues.length) failures.push(["axe", slug, colorScheme, width, JSON.stringify(issues)]);
        }
      }
    }
    await ctx.close();
    log(slug || "home", "matrix complete");
  }

  // The on-call game: four recorded incidents, scored against the agents.
  async function game() {
    const ctx = await context({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    await p.goto(url + "projects/sre/");
    await p.click("[data-play]");
    for (const [i, svc] of ["orders", "payments", "users", "orders"].entries()) {
      if (i) await p.click("[data-break]");
      assert.match(await p.textContent(".sys-d"), new RegExp(`Alert ${i + 1} of 4`));
      await p.click(`[data-svc="${svc}"]`);
      assert.equal(await p.locator(".node.cause").count(), 1);
    }
    // The last incident is the shared database, which the plain AI also got wrong.
    assert.match(await p.textContent(".sys-t"), /Not orders\. It was postgres/);
    assert.match(await p.textContent(".score"), /Plain AI: blamed orders/);
    assert.match(await p.textContent(".score"), /you 3, plain AI 3, my agent 4 of 4/);
    assert.equal(await p.textContent("[data-break]"), "Play again");
    await p.click("[data-pause]");
    assert.equal(await p.textContent("[data-pause]"), "Play");
    await p.keyboard.press("Escape");
    assert(!(await p.isVisible("#game")), "game closes");
    await p.click("[data-play]");
    assert.match(await p.textContent(".sys-d"), /Alert 1 of 4/, "reopening starts over");
    await ctx.close();
    log("game complete");
  }

  async function interactions() {
    const ctx = await context({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    await p.goto(url);
    // Every link and image on the site that points at the site works.
    const seen = new Set();
    for (const slug of pages) {
      await p.goto(url + slug);
      const own = await p.$$eval("a[href], img[src]", (els) => els.map((e) => e.href || e.src).filter((u) => u.startsWith(location.origin)));
      own.forEach((u) => seen.add(u));
    }
    for (const u of seen) {
      assert((await ctx.request.get(u)).ok(), u);
      const { pathname, hash } = new URL(u);
      if (pathname === "/" && hash) {
        await p.goto(u);
        assert.equal(await p.locator(hash).count(), 1, hash);
      }
    }
    // Library race: one loan with the fix, twenty without
    await p.goto(url + "projects/library/");
    const race = async (code) => {
      await p.click(`#race button[data-code="${code}"]`);
      await p.click("[data-race]");
      await p.waitForFunction(() => !document.querySelector("[data-race]").disabled);
      return [await p.locator(".readers .won").count(), await p.locator(".readers .x").count()];
    };
    assert.deepEqual(await race("old"), [0, 20]);
    assert.deepEqual(await race("new"), [1, 0]);
    await ctx.close();
    log("interactions complete");
  }

  // Without JavaScript everything is readable and nothing dead is shown.
  async function noScript(mode) {
    const p = await b.newPage({ javaScriptEnabled: mode !== "disabled", viewport: { width: 320, height: 568 } });
    if (mode === "blocked") await p.route(/\.js$/, (r) => r.abort());
    await p.goto(url);
    for (const s of [".gpa", "#handoff h3 a", "#league h3 a", "#sre h3 a", ".mail a"]) assert(await p.isVisible(s), s);
    await p.goto(url + "projects/sre/");
    for (const s of ["[data-play]", "#game"]) assert(!(await p.isVisible(s)), s);
    await p.goto(url + "projects/library/");
    assert(await p.isVisible(".readers .won"));
    for (const s of ["[data-race]", "#race .seg"]) assert(!(await p.isVisible(s)), s);
    await p.close();
    log("no script,", mode, "complete");
  }

  try {
    log(b.version());
    await Promise.all([...pages.map(matrix), game(), interactions(), noScript("disabled"), noScript("blocked")]);
    log("complete", JSON.stringify(failures));
  } finally {
    await b.close();
  }
}

(async () => {
  const engines = process.argv.slice(2).length ? process.argv.slice(2) : ["chromium", "firefox", "webkit"];
  for (const e of engines) await test(e);
  assert.deepEqual(failures, []);
})();
