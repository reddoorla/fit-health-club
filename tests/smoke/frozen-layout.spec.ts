import { expect, test, type Page } from "@playwright/test";
import { frozenPath, HYDRATED, HYDRATION_TIMEOUT, LOCATION_UIDS } from "./routes";

// The frozen pages' repairs to live's layout, checked as rendered
// (src/lib/frozen-page/enhance.ts, nav.ts, strip.ts; matching/LEDGER.md has
// each one's measurement against live). Each assertion is the visible outcome,
// not the rule's text, so a rule that is present but outranked still fails.

const UIDS = ["home", ...LOCATION_UIDS];

// Waits for hydration: the router restores the scroll as it starts, and the
// nav, strips and overlay are wired on mount.
async function open(page: Page, uid: string, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(frozenPath(uid));
  await page.locator(HYDRATED).waitFor({ state: "attached", timeout: HYDRATION_TIMEOUT });
}

const navBox = (page: Page) =>
  page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>("#navigation0")!;
    const band = document.querySelector("#page-block-0")!.getBoundingClientRect();
    const r = nav.getBoundingClientRect();
    return {
      position: getComputedStyle(nav).position,
      top: Math.round(r.top),
      gapUnderBand: Math.round(r.top - band.bottom),
    };
  });

test("the starter's base styles stay off the frozen page", { tag: "@smoke" }, async ({ page }) => {
  await open(page, "home", 1280);
  const got = await page.evaluate(() => {
    const html = getComputedStyle(document.documentElement);
    return { gutter: html.scrollbarGutter, lineHeight: html.lineHeight };
  });
  expect(got).toEqual({ gutter: "auto", lineHeight: "normal" });
});

for (const uid of ["home", LOCATION_UIDS[0]!]) {
  test(
    `${uid}: the header loads under the first band and is fixed once past it, as live's`,
    { tag: "@smoke" },
    async ({ page }) => {
      for (const width of [1280, 390]) {
        await open(page, uid, width);
        // Live at load: in the flow, 5px under the hero (12-15, 1280 and 390).
        expect(await navBox(page), `${width}px at load`).toEqual({
          position: "relative",
          top: width === 1280 ? 725 : 224,
          gapUnderBand: 5,
        });
        await page.evaluate(() => window.scrollTo(0, 2000));
        await expect
          .poll(() => navBox(page).then((b) => [b.position, b.top]))
          .toEqual(["fixed", 0]);
        await page.evaluate(() => window.scrollTo(0, 0));
        await expect.poll(() => navBox(page).then((b) => b.position)).toBe("relative");
      }
    },
  );
}

test(
  "the open mobile menu is laid out where live's is, at 320 and 390",
  { tag: "@smoke" },
  async ({ page }) => {
    for (const width of [320, 390]) {
      await open(page, "home", width);
      await page.locator(".navigation0-menuiconholder").click();
      // The menu button moves with a transition, so read it once it settles.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
            const logo = r(".navigation0h-d .navigation0center .camediaload");
            const first = r('.navigation0h-d a[href="/the-pointe"]');
            const main = r('.navigation0h-d a[href="/#page-block-8"]');
            return {
              navTop: Math.round(r("#navigation0").top),
              closeTop: Math.round(r("#navigation0-menu").top),
              logoAboveLocations: logo.bottom < first.top,
              locationsAboveMain: first.bottom < main.top,
              scrollLocked: getComputedStyle(document.body).overflow === "hidden",
              sideways: document.documentElement.scrollWidth > window.innerWidth,
            };
          }),
        )
        .toEqual({
          navTop: 0,
          closeTop: 27,
          logoAboveLocations: true,
          locationsAboveMain: true,
          scrollLocked: true,
          sideways: false,
        });
    }
  },
);

test(
  "keyboard focus shows on the menu toggle, and it is no Tab stop above 800px",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page, "home", 1280);
    expect(
      await page.locator("#navigation0-menuicon").evaluate((e) => getComputedStyle(e).display),
    ).toBe("none");
    await open(page, "home", 390);
    await page.locator("#navigation0-menuicon").focus();
    // The template's transition animates the outline in, so read it settled.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const cs = getComputedStyle(document.querySelector(".navigation0-menuiconholder")!);
          return `${cs.outlineStyle} ${cs.outlineWidth}`;
        }),
      )
      .toBe("solid 2px");
  },
);

for (const uid of UIDS) {
  test(
    `${uid}: text stays inside its column from 680 to 1010px`,
    { tag: "@smoke" },
    async ({ page }) => {
      // Column-relative: each visible text run against the nearest block,
      // grid item or inline box that holds it. Live is clean on the same probe
      // (12-15); a negative control (one line set nowrap) failed it by 1500px.
      await open(page, uid, 1010);
      for (let w = 680; w <= 1010; w += 10) {
        await page.setViewportSize({ width: w, height: 800 });
        const over = await page.evaluate(() => {
          const walker = document.createTreeWalker(
            document.querySelector("#page-content")!,
            NodeFilter.SHOW_TEXT,
          );
          const hits: string[] = [];
          let n: Node | null;
          while ((n = walker.nextNode())) {
            const el = n.parentElement!;
            if (!n.textContent!.trim() || !el.offsetParent) continue;
            const col = el.closest(".block-content, .cagriditem, .ib");
            if (!col) continue;
            const c = col.getBoundingClientRect();
            if (c.width < 5) continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            const q = range.getBoundingClientRect();
            if (q.width && Math.max(q.right - c.right, c.left - q.left) > 1)
              hits.push(n.textContent!.trim().slice(0, 30));
          }
          return hits;
        });
        expect(over, `text past its column at ${w}px`).toEqual([]);
      }
    },
  );
}

test("no page scrolls sideways from 320 to 1440px", { tag: "@smoke" }, async ({ page }) => {
  for (const uid of UIDS) {
    await open(page, uid, 1440);
    for (const width of [320, 360, 390, 600, 834, 900, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      // The logo's width animates over 0.25s when the width crosses 600px
      // (live's too), so read the page once it settles.
      await expect
        .poll(
          () =>
            page.evaluate(
              () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            ),
          { message: `${uid} at ${width}px` },
        )
        .toBeLessThanOrEqual(0);
    }
  }
});

test(
  "media-studios: the photo strip pages by five with its arrows, as live's",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page, "media-studios", 1280);
    const firstLeft = () =>
      page.evaluate(() =>
        Math.round(
          document.querySelector("#page-block-3 .cagriditem.grid-5-140")!.getBoundingClientRect()
            .left,
        ),
      );
    const start = await firstLeft();
    await page.locator("#page-block-3-right").click();
    // Five 20% items = one viewport-wide row moves off to the left.
    await expect.poll(firstLeft).toBeLessThan(start - 1000);
    await page.locator("#page-block-3-left").click();
    await expect.poll(firstLeft).toBe(start);
  },
);

test(
  "the location strip shows live's two thumbnails across a phone",
  { tag: "@smoke" },
  async ({ page }) => {
    for (const [width, across] of [
      [390, 2],
      [480, 3],
      [900, 5],
    ] as const) {
      await open(page, "the-pointe", width);
      const share = await page.evaluate(() => {
        const item = document.querySelector(".cagriditem.grid-5-140")!;
        return (
          item.getBoundingClientRect().width / item.parentElement!.getBoundingClientRect().width
        );
      });
      expect(Math.round(1 / share), `${width}px`).toBe(across);
    }
  },
);

test(
  "Join Now opens the location picker as a dialog, and Escape hands focus back",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page, "home", 1280);
    const join = page.locator('a[href="#rd-locations"]').first();
    await join.scrollIntoViewIfNeeded();
    await join.click();
    const dialog = page.getByRole("dialog", { name: /location/i });
    await expect(dialog).toBeVisible();
    await expect(page.locator(".rd-overlay-close")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(join).toBeFocused();
  },
);

test(
  "without scripts, Join Now still opens the location picker",
  { tag: "@smoke" },
  async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(frozenPath("home"));
    await page.locator('a[href="#rd-locations"]').first().click();
    await expect(page.locator("#rd-locations")).toBeVisible();
    await context.close();
  },
);
