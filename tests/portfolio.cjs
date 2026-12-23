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
            ["h1", ".role", ".gpa", ".hero .btn.primary"].filter((s) => document.querySelector(s).getBoundingClientRect().bottom > innerHeight),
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

  // The first screen is the whole pitch: every proof row fits on common laptops, and nothing moves.
  async function firstScreen() {
    const ctx = await context();
    const p = await ctx.newPage();
    for (const [width, height, rows] of [[1366, 650, 4], [1440, 780, 4], [1920, 950, 4], [390, 664, 2]]) {
      await p.setViewportSize({ width, height });
      await p.goto(url);
      await p.evaluate(() => document.fonts.ready);
      const seen = await p.$$eval(".glance .g-d", (els) => els.filter((e) => e.getBoundingClientRect().bottom <= innerHeight).length);
      if (seen < rows) failures.push(["first screen", width, height, `${seen} of ${rows} rows`]);
      assert.equal(await p.evaluate(() => document.getAnimations().length), 0, "nothing moves on arrival");
    }
    await ctx.close();
    log("first screen complete");
  }

  // The on-call game: four recorded incidents, scored against the agents.
  async function game() {
    const ctx = await context({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    await p.goto(url);
    await p.click("[data-play]");
    for (const [i, svc] of ["orders", "payments", "users", "orders"].entries()) {
      if (i) await p.click("[data-break]");
      assert.match(await p.textContent(".sys-d"), new RegExp(`Alert ${i + 1} of 4`));
      await p.click(`[data-svc="${svc}"]`);
      assert.equal(await p.locator(".node.cause").count(), 1);
    }
    // The last incident is the shared database, which the LLM alone also got wrong.
    assert.match(await p.textContent(".sys-t"), /Not orders\. It was postgres/);
    assert.match(await p.textContent(".score"), /LLM alone: blamed orders/);
    assert.match(await p.textContent(".score"), /you 3, LLM 3, hybrid 4 of 4/);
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
    // Theme toggle persists
    const dark = () => p.evaluate(() => document.documentElement.classList.contains("is-dark"));
    const before = await dark();
    await p.click("[data-theme-toggle]");
    assert.notEqual(await dark(), before, "theme toggles");
    await p.reload();
    assert.notEqual(await dark(), before, "theme persists");
    // Benchmark: the squares add up to the published scores
    const wrong = await p.$$eval("#matrix tbody tr", (rows) => rows.map((r) => [r.querySelectorAll("i").length, r.querySelectorAll("i:not(.x)").length + "/37", r.cells[2].textContent]));
    for (const [n, counted, stated] of wrong) assert.deepEqual([n, counted], [37, stated]);
    // Regression figure: about a quarter of 150 go wrong
    assert.equal(await p.locator(".units i").count(), 150);
    assert.equal(await p.locator(".units i.x").count(), 35);
    await p.click('#regress button[data-view="before"]');
    assert.match(await p.textContent(".rg-out"), /^All of the 150 tracking IDs read correctly before the model update\.$/);
    await p.click('#regress button[data-view="after"]');
    assert.match(await p.textContent(".rg-out"), /^About three-quarters of the 150 .* after a model update, down from all of them\.$/);
    // Command palette
    await p.keyboard.press("Control+k");
    await p.waitForSelector("#palette[open]");
    await p.keyboard.type("educ");
    assert.equal(await p.locator("#pal-list button").count(), 1);
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => location.hash === "#education");
    // Lightbox opens and returns focus
    await p.locator("a.zoom").first().focus();
    await p.keyboard.press("Enter");
    await p.waitForSelector("#lightbox[open]");
    await p.keyboard.press("Escape");
    assert(await p.locator("a.zoom").first().evaluate((n) => n === document.activeElement));
    await p.click("#sre h3 a");
    await p.waitForURL(/projects\/sre\/$/);
    // Case study: step through the benchmark
    await p.focus("#scrub");
    await p.keyboard.press("End");
    assert.match(await p.textContent("#mx-read"), /Incident 37 of 37/);
    assert.equal(await p.locator("#matrix i.sel").count(), 4);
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

  // The recorded transcript on the case study plays, skips and replays.
  async function transcript() {
    const ctx = await context({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    await p.goto(url + "projects/sre/");
    await p.locator("#run2").scrollIntoViewIfNeeded();
    await p.waitForFunction(() => document.querySelector("#run2").dataset.state !== "done");
    await p.click("#run2 [data-replay]");
    assert.equal(await p.getAttribute("#run2", "data-state"), "done");
    assert.equal(await p.locator("#run2 .run li:not(.on)").count(), 0);
    await ctx.close();
    log("transcript complete");
  }

  // Without JavaScript everything is readable and nothing dead is shown.
  async function noScript(mode) {
    const p = await b.newPage({ javaScriptEnabled: mode !== "disabled", viewport: { width: 320, height: 568 } });
    if (mode === "blocked") await p.route(/\.js$/, (r) => r.abort());
    await p.goto(url);
    for (const s of ["#sre h3 a", ".gpa", ".glance li:last-child", "#matrix", ".readers .won"]) assert(await p.isVisible(s), s);
    for (const s of ["[data-palette]", "[data-play]", "#game", "#regress .seg"]) assert(!(await p.isVisible(s)), s);
    await p.close();
    log("no script,", mode, "complete");
  }

  try {
    log(b.version());
    await Promise.all([...pages.map(matrix), firstScreen(), game(), interactions(), transcript(), noScript("disabled"), noScript("blocked")]);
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
