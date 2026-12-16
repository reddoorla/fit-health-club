import { expect, test, type Page } from "@playwright/test";
import { frozenPath, HYDRATED, HYDRATION_TIMEOUT } from "./routes";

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
 *  slots of different sizes is two placements, as it is on live.) */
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
