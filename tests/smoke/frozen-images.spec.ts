import { expect, test, type Page } from "@playwright/test";
import { frozenPath, HYDRATED, HYDRATION_TIMEOUT } from "./routes";
import { DENSITY, DESKTOP_CAP, PHONE_CAP } from "../../src/lib/frozen-page/image-widths";
import { drawnWidth, fileOf, probe } from "../../scripts/frozen/painted.mjs";
import docs from "../../matching/spec/frozen-docs.json" with { type: "json" };

// Each frozen photograph is fetched once, at the rendition its screen paints
// (src/lib/frozen-page/image-widths.ts): the desktop one in the inline
// `background-image`, the phone one in `--rd-phone` for screens up to 800px,
// and below 600px the home slider's portrait photograph (`--rd-swap-600`)
// instead of its wide one. (The slider's other slides are fetched when their
// tab is chosen, tabs.ts; carousel.ts's warm-up never runs on this site:
// home's slider is the tabs, and the photo strips on /media-studios and
// /pinnacle, which have arrows, are taken by isStrip first.) Every Prismic image request is answered here with
// a 1px PNG, so the test sees what the page asks for without the download.

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

async function open(page: Page, uid: string, width: number) {
  const requested: string[] = [];
  await page.route("https://images.prismic.io/**", (route) => {
    requested.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
  });
  await page.setViewportSize({ width, height: 800 });
  await page.goto(frozenPath(uid));
  await page.locator(HYDRATED).waitFor({ state: "attached", timeout: HYDRATION_TIMEOUT });
  // Each element's renditions, read from the markup the server sent.
  const renditions = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[style*="images.prismic.io"]')].map((el) => {
      const style = el.getAttribute("style")!;
      const url = (name: string) =>
        new RegExp(`${name}:url\\('([^']+)'\\)`).exec(style)?.[1]?.replace(/&amp;/g, "&");
      return {
        desktop: url("background-image"),
        phone: url("--rd-phone"),
        portrait: url("--rd-swap-600"),
      };
    }),
  );
  return { requested, renditions };
}

type Renditions = { desktop?: string; phone?: string; portrait?: string };

/** No photograph is fetched at its original size. A `media_url` slot has no
 *  known width and is sent unsized on purpose (`sizeImage`); none is published
 *  today, so this holds until an editor fills one. */
function expectSized(requested: string[]) {
  expect(requested.filter((u) => !new URL(u).searchParams.has("w"))).toEqual([]);
}

/** No placement is fetched at two renditions. (The same photograph in two
 *  slots is two placements, which may differ: `shareWidths`.) */
function expectOneRenditionEach(requested: string[], renditions: Renditions[]) {
  const twice = renditions
    .map((r) => [r.desktop, r.phone, r.portrait].filter((u) => u && requested.includes(u)))
    .filter((got) => got.length > 1);
  expect(twice).toEqual([]);
}

for (const uid of ["home", "the-pointe"]) {
  test(
    `${uid}: a phone fetches each placement once, at its phone rendition`,
    { tag: "@smoke" },
    async ({ page }) => {
      const { requested, renditions } = await open(page, uid, 390);
      const phoned = renditions.filter((r) => r.phone);
      expect(phoned.length).toBeGreaterThan(0);
      // The hero has a phone rendition and paints at load; wait for it.
      await expect
        .poll(() => requested.filter((u) => phoned.some((r) => r.phone === u)).length)
        .toBeGreaterThan(0);
      // Home's location slider shows one slide's portrait photograph on a phone.
      const portraits = renditions.flatMap((r) => (r.portrait ? [r.portrait] : []));
      if (portraits.length)
        await expect.poll(() => portraits.filter((p) => requested.includes(p)).length).toBe(1);
      // Nothing a phone does not paint: no desktop rendition of an image that
      // has a phone one, and no wide slide photograph where a portrait replaces it.
      const unseen = renditions.flatMap((r) => (r.phone || r.portrait ? [r.desktop!] : []));
      expect(requested.filter((u) => unseen.includes(u))).toEqual([]);
      expectOneRenditionEach(requested, renditions);
      expectSized(requested);
    },
  );

  test(
    `${uid}: a desktop fetches each placement once, never a phone rendition`,
    { tag: "@smoke" },
    async ({ page }) => {
      const { requested, renditions } = await open(page, uid, 1280);
      const phones = renditions.flatMap((r) => (r.phone ? [r.phone] : []));
      expect(phones.length).toBeGreaterThan(0);
      const desktops = renditions.flatMap((r) => (r.phone ? [r.desktop!] : []));
      await expect
        .poll(() => requested.filter((u) => desktops.includes(u)).length)
        .toBeGreaterThan(0);
      expect(requested.filter((u) => phones.includes(u))).toEqual([]);
      expectOneRenditionEach(requested, renditions);
      expectSized(requested);
    },
  );
}

// Where the phone tier ends. The widths are written out, not taken from
// PHONE_MAX_VIEWPORT: a test that read the constant would move with it.
for (const [width, tier, other] of [
  [800, "phone", "desktop"],
  [801, "desktop", "phone"],
] as const) {
  test(
    `the-pointe at ${width}: fetches the ${tier} renditions, no ${other} one`,
    { tag: "@smoke" },
    async ({ page }) => {
      const { requested, renditions } = await open(page, "the-pointe", width);
      const both = renditions.filter((r) => r.phone);
      const of = (name: "phone" | "desktop") => both.map((r) => r[name]!);
      await expect
        .poll(() => requested.filter((u) => of(tier).includes(u)).length)
        .toBeGreaterThan(0);
      expect(requested.filter((u) => of(other).includes(u))).toEqual([]);
    },
  );
}

// Photographs well below the fold wait for the page's script and load as they
// near the viewport (src/lib/frozen-page/defer.ts), as live's loader does. The
// server marks them `data-rd-defer`; a rule under `@media screen and
// (scripting:enabled) and (max-height:1799.98px)` holds them back, before the
// script runs only while the URL names no element. So with scripting off, in
// print, or on a screen 1,800px tall, every one loads from the markup.

/** The rendition a screen `width` wide fetches for an element: the slider's
 *  portrait below 600px, the phone one to 800px, else the desktop one. */
const applicable = (r: Renditions, width: number) =>
  width < 600 && r.portrait ? r.portrait : width <= 800 && r.phone ? r.phone : r.desktop!;

/** Every photograph's renditions, whether it is still held back, and where it
 *  sits on the page (its nearest rendered box's, for one not rendered). */
const placements = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[style*="images.prismic.io"]')].map((el) => {
      const style = el.getAttribute("style")!;
      const url = (name: string) =>
        new RegExp(`${name}:url\\('([^']+)'\\)`).exec(style)?.[1]?.replace(/&amp;/g, "&");
      let box: Element | null = el;
      while (box && !box.getClientRects().length) box = box.parentElement;
      const r = box!.getBoundingClientRect();
      return {
        desktop: url("background-image"),
        phone: url("--rd-phone"),
        portrait: url("--rd-swap-600"),
        deferred: el.hasAttribute("data-rd-defer"),
        top: r.top + scrollY,
        bottom: r.bottom + scrollY,
        shown: el.getClientRects().length > 0,
      };
    }),
  );

async function routeImages(page: Page) {
  const requested: string[] = [];
  await page.route("https://images.prismic.io/**", (route) => {
    requested.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
  });
  return requested;
}

const FROZEN_UIDS = ["home", "the-pointe", "the-tower", "media-studios", "pinnacle"];

type ImageSlot = { image?: { url?: string; dimensions?: { width: number; height: number } } };

for (const uid of FROZEN_UIDS) {
  test(
    `${uid}: no photograph is asked for smaller than it paints`,
    { tag: "@smoke" },
    async ({ page }) => {
      // The committed documents, whose photographs' own sizes are known here
      // (a `cover` background is drawn by its aspect).
      const { slots } = (docs as unknown as Record<string, { slots: ImageSlot[] }>)[uid]!;
      const own = new Map(
        slots.flatMap((s) => (s.image?.url ? [[fileOf(s.image.url), s.image.dimensions!]] : [])),
      );
      await routeImages(page);
      await page.goto(`/dev/frozen/${uid}`);
      await page.locator(HYDRATED).waitFor({ state: "attached", timeout: HYDRATION_TIMEOUT });
      // 900 is where the location cards, two to a row, paint widest on a desktop.
      for (const width of [390, 800, 900, 1280, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        // Both read every element whose style names a Prismic image, in order.
        const boxes = await page.evaluate(probe);
        const urls = (await placements(page)).map((p) => applicable(p, width));
        expect(boxes).toHaveLength(urls.length);
        const painted = boxes.flatMap((box, i) => (box.W ? [{ box, url: urls[i]! }] : []));
        expect(painted.length).toBeGreaterThan(0);
        const small = painted.flatMap(({ box, url }) => {
          const size = own.get(fileOf(url))!;
          const cap = width <= 800 ? PHONE_CAP : DESKTOP_CAP;
          const need = Math.min(drawnWidth(box, size) * DENSITY, cap, size.width);
          const asked = Number(new URL(url).searchParams.get("w"));
          return asked < need ? [`${fileOf(url)}: w=${asked}, needs ${Math.ceil(need)}`] : [];
        });
        expect(small, `${uid} at ${width}: re-run scripts/frozen/measure-image-widths.mjs`).toEqual(
          [],
        );
      }
    },
  );
}

for (const width of [390, 1280]) {
  for (const uid of FROZEN_UIDS) {
    test(
      `${uid} at ${width}: with scripting off, every photograph loads from the markup`,
      { tag: "@smoke" },
      async ({ browser }) => {
        const context = await browser.newContext({
          javaScriptEnabled: false,
          viewport: { width, height: 800 },
        });
        const page = await context.newPage();
        const requested = await routeImages(page);
        await page.goto(frozenPath(uid));
        const all = await placements(page);
        const held = all.filter((p) => p.deferred && p.shown);
        expect(held.length, "the server marks photographs below the fold").toBeGreaterThan(0);
        // Nothing is held back without a script to let it go.
        await expect
          .poll(() => held.filter((p) => !requested.includes(applicable(p, width))).length)
          .toBe(0);
        await context.close();
      },
    );

    test(
      `${uid} at ${width}: nothing in the first screen waits`,
      { tag: "@smoke" },
      async ({ browser }) => {
        // The marks as the server sent them, before any script removes one.
        const context = await browser.newContext({
          javaScriptEnabled: false,
          viewport: { width, height: 800 },
        });
        const page = await context.newPage();
        await routeImages(page);
        await page.goto(frozenPath(uid));
        const firstScreen = (await placements(page)).filter((p) => p.top < 800);
        expect(firstScreen.length).toBeGreaterThan(0);
        expect(firstScreen.filter((p) => p.deferred)).toEqual([]);
        await context.close();
      },
    );
  }

  test(
    `the-pointe at ${width}: a photograph below the fold waits, then loads once as it nears`,
    { tag: "@smoke" },
    async ({ page }) => {
      const requested = await routeImages(page);
      await page.setViewportSize({ width, height: 800 });
      await page.goto(frozenPath("the-pointe"));
      await page.locator(HYDRATED).waitFor({ state: "attached", timeout: HYDRATION_TIMEOUT });
      // Some photographs far down the page are still held, and not fetched
      // (a URL a released placement shares, the same photograph at the same
      // rendition, is fetched once for both).
      const before = await placements(page);
      const free = new Set(before.filter((p) => !p.deferred).map((p) => applicable(p, width)));
      const waiting = before
        .filter((p) => p.deferred)
        .map((p) => applicable(p, width))
        .filter((u) => !free.has(u));
      expect(waiting.length).toBeGreaterThan(0);
      expect(requested.filter((u) => waiting.includes(u))).toEqual([]);
      // Scroll down half a screen at a time. No photograph in view, or within
      // half a screen of it, is ever held back: the release looks a screen
      // ahead, so a band is fetched before it shows (review round 1: a
      // release only once on screen passed the viewport-only check).
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y <= height; y += 400) {
        await page.evaluate((top) => window.scrollTo(0, top), y);
        await expect
          .poll(async () => {
            const view = await page.evaluate(() => [scrollY, innerHeight]);
            return (await placements(page)).filter(
              (p) =>
                p.deferred &&
                p.bottom > view[0]! - view[1]! / 2 &&
                p.top < view[0]! + (view[1]! * 3) / 2,
            ).length;
          })
          .toBe(0);
      }
      // Every photograph has loaded once, at the one rendition this screen
      // paints: never also the other, and no URL twice.
      const after = await placements(page);
      expect(after.filter((p) => p.deferred)).toEqual([]);
      const shown = after.filter((p) => p.shown);
      await expect
        .poll(() => shown.filter((p) => !requested.includes(applicable(p, width))).length)
        .toBe(0);
      const other = after.flatMap((p) =>
        width <= 800 ? (p.phone ? [p.desktop!] : []) : p.phone ? [p.phone] : [],
      );
      expect(requested.filter((u) => other.includes(u))).toEqual([]);
      expect(requested.filter((u, i) => requested.indexOf(u) !== i)).toEqual([]);
      expectOneRenditionEach(requested, after);
    },
  );
}

test(
  "the-tower at 390: arriving by a link from a scrolled page holds what a fresh load holds",
  { tag: "@smoke" },
  async ({ page, browser }) => {
    // A fresh load: how many photographs wait at the top of the page.
    const fresh = await browser.newPage({ viewport: { width: 390, height: 800 } });
    await routeImages(fresh);
    await fresh.goto(frozenPath("the-tower"));
    await fresh.locator(HYDRATED).waitFor({ state: "attached", timeout: HYDRATION_TIMEOUT });
    await expect.poll(() => fresh.evaluate(() => scrollY)).toBe(0);
    const held = (await placements(fresh)).filter((p) => p.deferred).length;
    expect(held).toBeGreaterThan(0);
    await fresh.close();

    // From home, 30% down, by its header link: SvelteKit mounts the new page
    // before it scrolls to the top (review round 1: 15 photographs fetched
    // where a fresh load fetches 7).
    await routeImages(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(frozenPath("home"));
    await page.locator(HYDRATED).waitFor({ state: "attached", timeout: HYDRATION_TIMEOUT });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight * 0.3));
    // A marker on `window` survives only a client-side navigation: if the
    // link ever loaded a fresh document, this would compare two fresh loads.
    await page.evaluate(() => {
      (window as unknown as { rdSameDocument: boolean }).rdSameDocument = true;
      document.querySelector<HTMLAnchorElement>(`a[href="/the-tower"]`)!.click();
    });
    await page.waitForURL(/\/the-tower$/);
    expect(
      await page.evaluate(() => (window as unknown as { rdSameDocument?: boolean }).rdSameDocument),
    ).toBe(true);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await expect
      .poll(async () => (await placements(page)).filter((p) => p.deferred).length)
      .toBe(held);
  },
);

/** Aborts every script the page asks for, and returns the list of those
 *  asked for: a test that relies on the block asserts it is not empty, so a
 *  route that stops matching the page's scripts fails rather than passes
 *  (review round 2, records R1; a page that has not hydrated yet proves
 *  nothing). It cannot see a script that arrives inline. */
async function blockScripts(page: Page) {
  const blocked: string[] = [];
  await page.route("**/*", (route) => {
    if (route.request().resourceType() !== "script") return route.fallback();
    blocked.push(route.request().url());
    return route.abort();
  });
  return blocked;
}

for (const hash of ["#page-block-8", ""]) {
  test(
    `the-pointe at 390, its script blocked: ${hash ? "a deep link's band loads all the same" : "with no deep link, a held band stays held"}`,
    { tag: "@smoke" },
    async ({ page }) => {
      // Scripting on but no script ever runs: what a deep link shows before
      // the script can release anything (review round 1: the linked band
      // stayed blank about half a second longer than on live).
      const blocked = await blockScripts(page);
      const requested = await routeImages(page);
      await page.setViewportSize({ width: 390, height: 800 });
      await page.goto(frozenPath("the-pointe") + hash);
      // The block took (review round 2, records R1).
      expect(blocked.length).toBeGreaterThan(0);
      const band = await page.evaluate(() =>
        [
          ...document.querySelectorAll<HTMLElement>(
            "#page-block-8 [data-rd-defer], #page-block-8[data-rd-defer]",
          ),
        ]
          .filter((el) => el.getClientRects().length)
          .map((el) => {
            const style = el.getAttribute("style")!;
            const url = (name: string) =>
              new RegExp(`${name}:url\\('([^']+)'\\)`).exec(style)?.[1]?.replace(/&amp;/g, "&");
            return { desktop: url("background-image"), phone: url("--rd-phone") };
          }),
      );
      expect(band.length, "#page-block-8 holds marked photographs").toBeGreaterThan(0);
      const urls = band.map((r) => applicable(r, 390));
      if (hash) {
        await expect.poll(() => urls.filter((u) => !requested.includes(u)).length).toBe(0);
      } else {
        // `goto` has waited for the page's load, by which time a background
        // the CSS lets through is already asked for.
        expect(requested.filter((u) => urls.includes(u))).toEqual([]);
      }
    },
  );
}

/** Marked photographs a page shows, with the rendition a `width` screen
 *  paints, read before any script runs. */
const heldShown = (page: Page, width: number) =>
  placements(page).then((all) =>
    all.filter((p) => p.deferred && p.shown).map((p) => applicable(p, width)),
  );

test(
  "the-pointe on a screen 1,800px tall, its script blocked: nothing is held",
  { tag: "@smoke" },
  async ({ page }) => {
    // Every marked photograph sits at least 1,800px down, so on a screen that
    // tall one can be in the first view; the rule stands aside rather than
    // leave it blank until the script runs (review round 2, records R2).
    const blocked = await blockScripts(page);
    const requested = await routeImages(page);
    await page.setViewportSize({ width: 390, height: 1800 });
    await page.goto(frozenPath("the-pointe"));
    expect(blocked.length).toBeGreaterThan(0);
    const urls = await heldShown(page, 390);
    expect(urls.length, "the server marks photographs below the fold").toBeGreaterThan(0);
    await expect.poll(() => urls.filter((u) => !requested.includes(u)).length).toBe(0);
  },
);

test(
  "the-pointe in print, its script blocked: a marked photograph prints",
  { tag: "@smoke" },
  async ({ page }) => {
    // Printing never scrolls, so a held photograph would print blank.
    const blocked = await blockScripts(page);
    await routeImages(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.emulateMedia({ media: "print" });
    await page.goto(frozenPath("the-pointe"));
    expect(blocked.length).toBeGreaterThan(0);
    const images = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-rd-defer]")]
        .filter((el) => el.getClientRects().length)
        .map((el) => getComputedStyle(el).backgroundImage),
    );
    expect(images.length).toBeGreaterThan(0);
    expect(images.filter((b) => b === "none")).toEqual([]);
  },
);

test(
  "the-pointe at 390: a deep link, once the script runs, leaves nothing held",
  { tag: "@smoke" },
  async ({ page }) => {
    // The CSS let every photograph load for the deep link; the script takes
    // over without holding any of them back again (review round 2).
    await routeImages(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(frozenPath("the-pointe") + "#page-block-8");
    await page.locator(HYDRATED).waitFor({ state: "attached", timeout: HYDRATION_TIMEOUT });
    await expect
      .poll(async () => (await placements(page)).filter((p) => p.deferred).length)
      .toBe(0);
  },
);

test(
  "390: Back to a home band from the-tower fetches none of the-tower's held photographs",
  { tag: "@smoke" },
  async ({ page }) => {
    // Chromium sets `:target` at popstate while the page being left is still
    // in place, and every frozen page has the same `page-block-N` ids (review
    // round 2: Back fetched the-tower's 13 held photographs).
    const requested = await routeImages(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(frozenPath("home") + "#page-block-8");
    await page.locator(HYDRATED).waitFor({ state: "attached", timeout: HYDRATION_TIMEOUT });
    const home = new Set((await placements(page)).map((p) => applicable(p, 390)));
    await page.evaluate(() => {
      (window as unknown as { rdSameDocument: boolean }).rdSameDocument = true;
      document.querySelector<HTMLAnchorElement>(`a[href="/the-tower"]`)!.click();
    });
    await page.waitForURL(/\/the-tower$/);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    const before = await placements(page);
    const free = new Set(before.filter((p) => !p.deferred).map((p) => applicable(p, 390)));
    // Held, not yet fetched, and not a photograph home shows too.
    const held = before
      .filter((p) => p.deferred && p.shown)
      .map((p) => applicable(p, 390))
      .filter((u) => !free.has(u) && !home.has(u) && !requested.includes(u));
    expect(held.length, "the-tower holds photographs at its top").toBeGreaterThan(0);

    const from = requested.length;
    await page.goBack();
    await page.waitForURL(/#page-block-8$/);
    // The-tower is gone and home is back, in the same document.
    await expect
      .poll(() =>
        page.evaluate(
          (urls) =>
            [...document.querySelectorAll<HTMLElement>('[style*="images.prismic.io"]')].filter(
              (el) =>
                urls.some((u) => el.getAttribute("style")!.replace(/&amp;/g, "&").includes(u)),
            ).length,
          held,
        ),
      )
      .toBe(0);
    expect(
      await page.evaluate(() => (window as unknown as { rdSameDocument?: boolean }).rdSameDocument),
    ).toBe(true);
    expect(requested.slice(from).filter((u) => held.includes(u))).toEqual([]);
  },
);
