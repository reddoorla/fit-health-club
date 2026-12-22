import { expect, test, type Page } from "@playwright/test";
import {
  frozenPath,
  HYDRATED,
  HYDRATION_TIMEOUT,
  isPlaceholderRepo,
  LOCATION_UIDS,
} from "./routes";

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
    return {
      gutter: html.scrollbarGutter,
      lineHeight: html.lineHeight,
      // Tailwind's preflight sets `*{box-sizing:border-box}`; live's boxes are
      // the browser's content-box (measured 12-15), and every width the
      // builder set inline assumes it.
      boxSizing: getComputedStyle(document.querySelector("#page-content div")!).boxSizing,
    };
  });
  expect(got).toEqual({ gutter: "auto", lineHeight: "normal", boxSizing: "content-box" });
});

// Live's serif lines are FreightText (kit family "lstb"). The mirror serves
// FreightText Pro from Reddoor's Adobe Fonts kit as "freight-text-pro" (12-17).
// The heights of every serif text box, in document order, measured on live
// 12-15; each is a whole number of lines, so a rewrap changes one.
const LIVE_SERIF_BOXES: Record<string, Record<number, number[]>> = {
  home: {
    1280: [110, 50, 150, 55, 55, 55, 55, 55, 100, 55, 110],
    900: [110, 50, 250, 55, 55, 55, 55, 55, 100, 55, 110],
    390: [200, 28, 112, 80, 40, 40, 40, 40, 56, 40, 160],
  },
  "the-pointe": {
    1280: [110, 55, 55, 55, 55, 55, 55],
    900: [110, 55, 55, 55, 55, 55, 55],
    390: [160, 40, 40, 40, 40, 40, 80],
  },
};
test(
  "the serif loads from the kit and wraps as live's FreightText",
  { tag: "@smoke" },
  async ({ page }) => {
    for (const [uid, byWidth] of Object.entries(LIVE_SERIF_BOXES)) {
      for (const [width, boxes] of Object.entries(byWidth)) {
        await page.setViewportSize({ width: Number(width), height: 900 });
        await page.goto(`/dev/frozen/${uid}`, { waitUntil: "networkidle" });
        const got = await page.evaluate(async () => {
          await document.fonts.load('400 40px "freight-text-pro"');
          await document.fonts.ready;
          const serif = [...document.querySelectorAll<HTMLElement>("#page-content *")].filter(
            (e) =>
              /freight-text-pro/.test(getComputedStyle(e).fontFamily) &&
              [...e.childNodes].some(
                (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim(),
              ) &&
              e.getClientRects().length > 0,
          );
          return {
            loaded: [...document.fonts].some(
              (f) => f.family.includes("freight-text-pro") && f.status === "loaded",
            ),
            boxes: serif.map((e) => Math.round(e.getBoundingClientRect().height)),
          };
        });
        expect(got, `${uid} at ${width}`).toEqual({ loaded: true, boxes });
      }
    }
  },
);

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
            const main = r('.navigation0h-d a[href="/#memberships"]');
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
      // (12-15); a negative control (one line set nowrap) failed it by 1554px.
      await open(page, uid, 1010);
      for (let w = 680; w <= 1010; w += 10) {
        await page.setViewportSize({ width: w, height: 800 });
        // Polled: in the frame of a resize a line can sit past its column
        // before it rewraps (seen at 920px, review round 2); a visitor sees
        // the settled page. A line that stays past it still fails.
        const measure = () =>
          page.evaluate(() => {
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
        await expect
          .poll(measure, { message: `text past its column at ${w}px`, timeout: 2000 })
          .toEqual([]);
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
    // aria-modal: Tab and Shift+Tab stay inside the dialog.
    for (const key of ["Tab", "Tab", "Tab", "Shift+Tab", "Shift+Tab"]) {
      await page.keyboard.press(key);
      expect(
        await page.evaluate(() => !!document.activeElement?.closest("#rd-locations")),
        key,
      ).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(join).toBeFocused();
  },
);

test("a link reached by Tab is on screen, as live's", { tag: "@smoke" }, async ({ page }) => {
  // Live scrolls instantly; a smooth focus scroll was cut short when the
  // header became fixed, leaving the focused link below the fold.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const width of [1280, 900]) {
    await open(page, "home", width);
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const text = await page.evaluate(() => document.activeElement?.textContent?.trim());
      if (text === "Sign Up") break;
    }
    expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe("Sign Up");
    await expect
      .poll(() =>
        page.evaluate(() => {
          const r = document.activeElement!.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight;
        }),
      )
      .toBe(true);
  }
});

test(
  "the location picker opened by its URL traps Tab and closes on Escape",
  { tag: "@smoke" },
  async ({ page }) => {
    // A shared link, the back button, or a click before hydration sets the hash.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${frozenPath("home")}#rd-locations`);
    await page.locator(HYDRATED).waitFor({ state: "attached", timeout: HYDRATION_TIMEOUT });
    const dialog = page.getByRole("dialog", { name: /location/i });
    await expect(dialog).toBeVisible();
    await expect(page.locator(".rd-overlay-close")).toBeFocused();
    for (const key of ["Tab", "Tab", "Tab", "Tab", "Tab", "Tab", "Shift+Tab"]) {
      await page.keyboard.press(key);
      expect(
        await page.evaluate(() => !!document.activeElement?.closest("#rd-locations")),
        key,
      ).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    expect(new URL(page.url()).hash).toBe("");
    // Focus lands where the visitor is, so the next Tab stays on screen
    // rather than starting from the hidden dialog above the footer.
    await expect(page.locator(":focus")).toBeInViewport();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(800);
    // A hash set after hydration (a pasted link, history) is taken over too,
    // and closing hands focus back without moving the page.
    await page.locator('a[href="#rd-locations"]').last().scrollIntoViewIfNeeded();
    const y = await page.evaluate(() => window.scrollY);
    await page.evaluate(() => (location.hash = "#rd-locations"));
    await expect(dialog).toBeVisible();
    await expect(page.locator(".rd-overlay-close")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    expect(await page.evaluate(() => window.scrollY)).toBe(y);
    await expect(page.locator(":focus")).toBeInViewport();
    // Opened by a hash navigation, Back closes it, as it does without JS.
    await page.evaluate(() => (location.hash = "#rd-locations"));
    await expect(dialog).toBeVisible();
    await page.goBack();
    await expect(dialog).toBeHidden();
  },
);

for (const uid of LOCATION_UIDS) {
  test(
    `${uid}: the footer's and body's section links go to home's bands, as live's /#N do`,
    { tag: "@smoke" },
    async ({ page }) => {
      await open(page, uid, 1280);
      const hrefs = await page.evaluate(() =>
        [...document.querySelectorAll("a[href]")]
          .map((a) => a.getAttribute("href")!)
          .filter((h) => /^\/?#(page-block-\d+|locations|memberships|classes|contact)$/.test(h)),
      );
      // Named since MarkUp 12-17 (enhance.ts nameSectionAnchors).
      expect(hrefs.length).toBeGreaterThan(0);
      expect(hrefs.filter((h) => !h.startsWith("/#"))).toEqual([]);
    },
  );
}

test("home's own section links stay on home", { tag: "@smoke" }, async ({ page }) => {
  await open(page, "home", 1280);
  const footer = await page.evaluate(() =>
    [...document.querySelectorAll("a[href]")]
      .map((a) => a.getAttribute("href")!)
      .filter((h) => /^#(locations|memberships|classes|contact)$/.test(h)),
  );
  expect(footer.length).toBeGreaterThan(0);
  // Each named link lands on a target on this page (MarkUp 12-17).
  for (const h of new Set(footer)) await expect(page.locator(h)).toBeAttached();
});

test("a malformed fragment does not break the page", { tag: "@smoke" }, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${frozenPath("home")}#%`);
  await page.locator(HYDRATED).waitFor({ state: "attached", timeout: HYDRATION_TIMEOUT });
  await expect(page.locator("#navigation0")).toBeVisible();
  expect(errors).toEqual([]);
});

test(
  "home's slider shows its portrait photographs below 600px, as live's does",
  { tag: "@smoke" },
  async ({ page }) => {
    const shown = async () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[style*="--rd-swap-600:"]')].map((el) => ({
          bg: getComputedStyle(el).backgroundImage,
          swap: el.style.getPropertyValue("--rd-swap-600").trim(),
        })),
      );
    await open(page, "home", 390);
    const narrow = await shown();
    expect(narrow.length).toBeGreaterThan(0);
    const src = (v: string) => /url\(["']?([^"')]+)/.exec(v)?.[1];
    for (const { bg, swap } of narrow) expect(src(bg)).toBe(src(swap));
    // At 600 itself live keeps the landscape photograph.
    await open(page, "home", 600);
    for (const { bg, swap } of await shown()) expect(src(bg)).not.toBe(src(swap));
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

// The form's browser half (form-client.ts). The action is intercepted, so
// nothing reaches a form ingest: the response is what SvelteKit's `enhance`
// would get from the `/` action.
for (const outcome of ["success", "failure"] as const) {
  test(
    `with scripts, the contact form sends in place and shows its ${outcome}`,
    { tag: "@smoke" },
    async ({ page }) => {
      let release!: () => void;
      const held = new Promise<void>((r) => (release = r));
      let posted: string | null = null;
      await page.route(
        (url) =>
          new URL(url).pathname === new URL(frozenPath("home"), "http://x").pathname ||
          new URL(url).pathname === "/",
        async (route) => {
          if (route.request().method() !== "POST") return route.fallback();
          posted = route.request().postData();
          await held;
          await route.fulfill({
            contentType: "application/json",
            body: JSON.stringify(
              outcome === "success"
                ? { type: "success", status: 200, data: '[{"success":1},true]' }
                : {
                    type: "failure",
                    status: 400,
                    data: '[{"error":1},"Please check your email address."]',
                  },
            ),
          });
        },
      );
      await open(page, "home", 1280);
      const form = page.locator("form.forms0-form");
      await form.locator('[name="name"]').fill("Test");
      await form.locator('[name="email"]').fill("test@example.com");
      await form.locator('[name="message"]').fill("Hello");
      const url = page.url();
      await form.locator('button[type="submit"]').click();
      await expect(form).toHaveAttribute("aria-busy", "true");
      await expect(form.locator('button[type="submit"]')).toBeDisabled();
      release();
      await expect(form).not.toHaveAttribute("aria-busy", "true");
      expect(page.url()).toBe(url);
      const sent = new URLSearchParams(posted ?? "");
      expect(sent.get("email")).toBe("test@example.com");
      // The fixture route marks its sends as tests (src/routes/dev/frozen).
      if (isPlaceholderRepo) expect(sent.get("testMode")).toBe("true");
      if (outcome === "success") {
        await expect(form).toHaveAttribute("data-rd-sent", "1");
        await expect(form.locator("[data-form-submit-message]")).toBeFocused();
      } else {
        await expect(form.getByRole("alert")).toContainText("Please check your email address.");
        await expect(form.locator('button[type="submit"]')).toBeEnabled();
      }
    },
  );
}

test("home's location tabs choose the slide, as live's do", { tag: "@smoke" }, async ({ page }) => {
  // The harness reduces motion, which skips the slide; a visitor gets it.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const width of [1280, 390]) {
    await open(page, "home", width);
    const tabs = page.locator("#page-block-2 a.buttons2, #page-block-2 a.buttons3");
    await expect(tabs).toHaveCount(4);
    const visible = () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("#page-block-3 .caslider > .cagriditem")]
          .map(
            (el, i) => [i, getComputedStyle(el).display, el.getBoundingClientRect().left] as const,
          )
          .filter(([, d, left]) => d !== "none" && Math.abs(left) < 2)
          .map(([i]) => i),
      );
    for (const i of [2, 1, 3, 0]) {
      await tabs.nth(i).click();
      await expect(tabs.nth(i)).toHaveClass(/buttons2/);
      await expect.poll(visible, `${width}px, tab ${i}`).toEqual([i]);
    }
    // The band holds its height while it slides (no layout shift).
    const h = await page
      .locator("#page-block-3")
      .evaluate((el) => (el as HTMLElement).offsetHeight);
    const band = () =>
      page.locator("#page-block-3").evaluate((el) => (el as HTMLElement).offsetHeight);
    // The band holds as the slide starts: click and read in one task, with
    // both slides placed for the move.
    expect(
      await page.evaluate(() => {
        document
          .querySelectorAll<HTMLElement>("#page-block-2 a.buttons2, #page-block-2 a.buttons3")[2]!
          .click();
        return document.querySelector<HTMLElement>("#page-block-3")!.offsetHeight;
      }),
    ).toBe(h);
    // A second click while a slide is still moving, then back to the slide it
    // interrupted: the track kept that slide absolute and fell to 1px (review
    // round 2).
    await expect.poll(visible, `${width}px, settled on 2`).toEqual([2]);
    // Both in one task, so the second always lands inside the first's 500ms.
    await page.evaluate(() => {
      const t = document.querySelectorAll<HTMLElement>(
        "#page-block-2 a.buttons2, #page-block-2 a.buttons3",
      );
      t[1]!.click();
      t[3]!.click();
    });
    await expect.poll(visible, `${width}px, interrupted`).toEqual([3]);
    await tabs.nth(2).click();
    await expect.poll(visible, `${width}px, back to the interrupted one`).toEqual([2]);
    await expect.poll(band, `${width}px, band after the interrupted slide`).toBe(h);
    await tabs.nth(1).click();
    await expect.poll(visible, `${width}px, back to the one cut short`).toEqual([1]);
    await expect.poll(band, `${width}px, band after the slide cut short`).toBe(h);
  }
});

test("a coach's Read More opens the bio in place", { tag: "@smoke" }, async ({ page }) => {
  await open(page, LOCATION_UIDS[0]!, 1280);
  const link = page.locator("a.feed-read-more").first();
  const more = (await link.textContent())!.trim();
  const body = link.locator("xpath=ancestor::*[@data-exec][1]").locator(".feed-container");
  const closed = await body.evaluate((el) => el.getBoundingClientRect().height);
  const y = await page.evaluate(() => window.scrollY);
  await link.scrollIntoViewIfNeeded();
  // Let the header settle (it becomes fixed on the way down).
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => window.scrollY);
  await link.click();
  await expect(link).toHaveText("Read Less");
  await expect(link).toHaveAttribute("aria-expanded", "true");
  await expect
    .poll(() => body.evaluate((el) => el.getBoundingClientRect().height))
    .toBeGreaterThan(closed);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  expect(page.url()).not.toContain("#");
  await link.click();
  await expect(link).toHaveText(more);
  void y;
});

for (const uid of LOCATION_UIDS) {
  test(
    `${uid}: a coach's photo is not cut off by the closed bio, at every width`,
    // Untagged: it measures boxes, which the @smoke rules keep out of the gate
    // (CLAUDE.md "Tests build; they don't freeze"). Scaffold tier.
    async ({ page }) => {
      for (const width of [1280, 900, 390]) {
        await open(page, uid, width);
        // What a visitor sees: the part of the photo inside the closed bio
        // box (the clipping feed) is the whole photo, not a crop of it.
        const boxes = await page.evaluate(() => {
          const feed = document.querySelector<HTMLElement>(".feed-container");
          const frame = feed?.querySelector<HTMLElement>(":scope > div > .ib.imgfit > .mediaRatio");
          if (!feed || !frame) return null;
          const f = frame.getBoundingClientRect();
          const c = feed.getBoundingClientRect();
          const w = Math.min(f.right, c.right) - Math.max(f.left, c.left);
          const h = Math.min(f.bottom, c.bottom) - Math.max(f.top, c.top);
          return { frame: [f.width, f.height], visible: [w, h] };
        });
        expect(boxes, `${uid} ${width}px: a coach photo`).not.toBeNull();
        const [fw, fh] = boxes!.frame;
        const [vw, vh] = boxes!.visible;
        expect(vh, `${uid} ${width}px: visible height of the photo`).toBeGreaterThanOrEqual(fh - 1);
        expect(vw, `${uid} ${width}px: visible width of the photo`).toBeGreaterThanOrEqual(fw - 1);
      }
    },
  );
}

for (const uid of LOCATION_UIDS) {
  test(
    `${uid}: a coach's Read More row lines up with the bio text beside the photo`,
    // Untagged: it measures boxes, so it is scaffold tier (CLAUDE.md "Tests build").
    async ({ page }) => {
      for (const width of [1280, 900, 390]) {
        await open(page, uid, width);
        // The bio title is beside the floated photo, so its text starts where
        // the photo and its margin end; the Read More row sits under the feed.
        // Every visible coach on the page, not only the first.
        const lefts = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".feed-container")]
            .filter((feed) => feed.getBoundingClientRect().width > 0)
            .map((feed) => {
              const title = feed.querySelector<HTMLElement>(".feed-title");
              const link = feed.nextElementSibling?.querySelector<HTMLElement>(".feed-read-more");
              if (!title || !link) return null;
              const range = document.createRange();
              range.selectNodeContents(title);
              const origin = feed.getBoundingClientRect().left;
              return {
                text: Math.round(range.getBoundingClientRect().left - origin),
                readMore: Math.round(link.getBoundingClientRect().left - origin),
              };
            }),
        );
        expect(lefts.length, `${uid} ${width}px: visible coach bios`).toBeGreaterThan(0);
        for (const [i, left] of lefts.entries()) {
          expect(
            left,
            `${uid} ${width}px: coach ${i + 1}'s bio title and Read More`,
          ).not.toBeNull();
          expect(
            Math.abs(left!.readMore - left!.text),
            `${uid} ${width}px: coach ${i + 1}'s Read More at ${left!.readMore}px, bio text at ${left!.text}px`,
          ).toBeLessThanOrEqual(2);
        }
      }
    },
  );
}

for (const uid of LOCATION_UIDS) {
  test(
    `${uid}: each coach's Contact link mails a real address, not live's raw {{email}}`,
    { tag: "@smoke" },
    async ({ page }) => {
      await open(page, uid, 1280);
      const hrefs = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLAnchorElement>("a.feed-contact")]
          .filter((a) => a.getClientRects().length)
          .map((a) => a.getAttribute("href")!),
      );
      expect(hrefs.length).toBeGreaterThan(0);
      for (const href of hrefs) expect(href).toMatch(/^mailto:[^\s@{}]+@[^\s@{}]+\.\w+$/);
    },
  );
}

test(
  "a center feature's details show on hover, as live's do",
  { tag: "@smoke" },
  async ({ page }) => {
    for (const width of [1280, 390]) {
      await open(page, LOCATION_UIDS[0]!, width);
      const tile = page
        .locator('.cagriditem[data-prototype^="custom_fd73f5f7"] .camediaload')
        .first();
      const wash = tile.locator('> div[style*="opacity: 0"]');
      await tile.scrollIntoViewIfNeeded();
      expect(await wash.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
      await tile.hover();
      await expect.poll(() => wash.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
      // The wash covers the photo, not the tile's caption under it.
      const covered = await tile.evaluate((media) => {
        const item = media.closest(".cagriditem")!;
        const wash = media.querySelector(':scope > div[style*="opacity: 0"]')!;
        return [...item.querySelectorAll<HTMLElement>("*")]
          .filter(
            (el) =>
              !media.contains(el) &&
              !el.childElementCount &&
              el.textContent!.trim() &&
              el.offsetParent,
          )
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return wash.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          })
          .map((el) => el.textContent!.trim());
      });
      expect(covered, `${width}px`).toEqual([]);
    }
  },
);

test(
  "the slate bands' links are white, as live's, except Class Schedule",
  { tag: "@smoke" },
  async ({ page }) => {
    for (const uid of ["home", LOCATION_UIDS[0]!]) {
      await open(page, uid, 1280);
      const colours = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".blocks1 a")]
          .filter((a) => a.offsetParent)
          .map(
            (a) =>
              `${a.classList.contains("buttons0") ? "buttons0" : "other"} ${getComputedStyle(a).color}`,
          ),
      );
      expect(colours.length).toBeGreaterThan(0);
      for (const c of colours) {
        // Live: every slate link is white but "Class Schedule" (`.buttons0`),
        // which is orange; here it takes the AA light orange.
        expect(c, uid).toBe(
          c.startsWith("buttons0") ? "buttons0 rgb(254, 179, 129)" : "other rgb(255, 255, 255)",
        );
      }
    }
  },
);

test("the page holds still when the header becomes fixed", { tag: "@smoke" }, async ({ page }) => {
  for (const width of [1280, 900, 390]) {
    await open(page, "home", width);
    const band = await page
      .locator("#page-block-0")
      .evaluate((el) => (el as HTMLElement).offsetHeight);
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), band + 80 - 200);
    await page.waitForTimeout(300);
    let last = await page.locator("#page-block-2").evaluate((el) => el.getBoundingClientRect().top);
    let flipped = false;
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, 40);
      await page.waitForTimeout(120);
      const top = await page
        .locator("#page-block-2")
        .evaluate((el) => el.getBoundingClientRect().top);
      const fixed = await page
        .locator("#navigation0")
        .evaluate((el) => getComputedStyle(el).position === "fixed");
      // One wheel step moves the content one step, flip or not.
      expect(Math.abs(last - top - 40), `${width}px, step ${i}`).toBeLessThanOrEqual(2);
      last = top;
      flipped ||= fixed;
    }
    expect(flipped, `${width}px flipped`).toBe(true);
  }
});

test(
  "the location picker stops the page scrolling under it",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page, "home", 1280);
    await page.locator('a[href="#rd-locations"]').first().click();
    await expect(page.getByRole("dialog", { name: /location/i })).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe("hidden");
  },
);

// Chromium holds a section in place as the page above it changes; WebKit and
// Firefox do not always. The growth comes with the load event here, with
// Chromium's own hold switched off.
test(
  "a link opened straight to a section lands on it when the page above grows as it finishes loading",
  { tag: "@smoke" },
  async ({ page }) => {
    // It measures a box and is still @smoke: it compares the page with its own
    // scroll margin, so no change of size can turn it red, and a link that
    // misses is a client's bug.
    await page.route("**/held-until-started.png", async (route) => {
      // Landed, and the page's own script running: it is what pins the bar.
      await page.waitForFunction(() => !!document.querySelector("nav.rd-stuck"));
      await route.abort();
    });
    await page.addInitScript(() => {
      window.addEventListener("load", () => {
        document.documentElement.style.overflowAnchor = "none";
        const before = document.documentElement.scrollHeight;
        const late = document.createElement("div");
        late.style.height = "300px";
        document.getElementById("page-block-1")!.before(late);
        document.documentElement.dataset.grew = String(
          document.documentElement.scrollHeight - before,
        );
      });
      // A picture on its way holds the load event back.
      new Image().src = "/held-until-started.png";
    });
    await page.goto(`${frozenPath("home")}#classes`);
    await expect
      .poll(() => page.evaluate(() => Number(document.documentElement.dataset.grew ?? 0)))
      .toBeGreaterThan(100);
    // How far the page rests from where the section's own scroll margin puts
    // it, or from the page's end where that comes first.
    const off = () =>
      page.evaluate(() => {
        const target = document.getElementById("classes")!;
        const wanted =
          target.getBoundingClientRect().top +
          window.scrollY -
          parseFloat(getComputedStyle(target).scrollMarginTop);
        const end = document.documentElement.scrollHeight - window.innerHeight;
        return Math.abs(window.scrollY - Math.min(wanted, end));
      });
    await expect.poll(off).toBeLessThanOrEqual(8);
  },
);
